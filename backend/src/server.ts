import { setupCronJobs } from './jobs/radar.cron';
import { setupDeadlineAlertsCron } from './jobs/deadline-alerts.cron';
import { setupPncpWatcherCron } from './jobs/pncp-watcher.cron';
import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import http from 'http';
import swaggerUi from 'swagger-ui-express';
import { openApiSpec } from './config/openapi';
import { assertProductionConfig, getBooleanEnv } from './config/env';
import { disconnectPrisma, prisma } from './database/prisma';
import routes from './routes/index';
import authRoutes from './routes/auth.routes';
import adminRoutes from './routes/admin.routes';
import { errorHandler } from './shared/middlewares/error-handler.middleware';
import { isOriginAllowed } from './shared/runtime-config';
import setupSockets from './websocket';
import { correlationIdMiddleware } from './shared/middlewares/correlation-id.middleware';
import { closeSecurityRedisClient, securityHeadersMiddleware } from './middlewares/security';

const app = express();

app.use(correlationIdMiddleware);
app.set('trust proxy', 1);
app.disable('x-powered-by');
assertProductionConfig();

const bidRobotEnabled = getBooleanEnv('ENABLE_BID_ROBOT', false);

// 1. Segurança e CORS (Remoção de Fingerprinting + MIME NoSniff + Filtros XSS Globais)
app.use(securityHeadersMiddleware);

app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      callback(null, true);
      return;
    }

    const error = new Error('Origem não permitida pelo CORS.') as Error & {
      statusCode?: number;
      code?: string;
    };
    error.statusCode = 403;
    error.code = 'CORS_ORIGIN_DENIED';
    callback(error);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'x-company-id',
    'X-Company-Id',
    'x-request-id',
    'x-correlation-id',
    'Accept',
    'Origin',
    'X-Requested-With',
  ],
  exposedHeaders: ['x-request-id', 'x-correlation-id', 'Content-Disposition'],
  credentials: true,
  optionsSuccessStatus: 204,
  maxAge: 86400,
}));

// 2. Health Checks
// Identifica a versao publicada para auditoria de deploy.
const deployedCommit = (process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || '').slice(0, 7);

const healthHandler = (_req: express.Request, res: express.Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'expertise-api',
    version: deployedCommit || 'dev',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
};

const readinessHandler = async (_req: express.Request, res: express.Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({ status: 'ready', timestamp: new Date().toISOString() });
  } catch {
    return res.status(503).json({
      status: 'not_ready',
      code: 'DATABASE_UNAVAILABLE',
    });
  }
};

// As rotas versionadas (/api/v1/health e /api/v1/health/readiness) sao
// registradas pelo router em routes/index.ts. Manter duplicatas aqui
// sombreava o handler do router e escondia o campo `service`.
app.get('/health', healthHandler);
app.get('/health/readiness', readinessHandler);

// 3. Documentação Swagger (restrita fora de produção, salvo flag explícita)
if (process.env.NODE_ENV !== 'production' || getBooleanEnv('ENABLE_SWAGGER_DOCS', false)) {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec, {
    customSiteTitle: 'EXPERTISE API',
  }));
}

// 4. Parser de Body (DEVE vir antes do registro das rotas)
app.use(express.json({
  limit: '10mb',
  verify: (req: any, _res, buffer) => {
    if (req.originalUrl.includes('/webhook')) {
      req.rawBody = buffer;
    }
  },
}));

// 6. Roteador Principal da API, Rotas Administrativas Ofuscadas e Aliases de Compatibilidade
app.use(adminRoutes);
app.use('/api/v1', routes);
app.use('/api', routes);
app.use('/auth', authRoutes);

// 7. TRATAMENTO CENTRALIZADO DE ERROS (Sempre o último middleware antes do servidor)
app.use(errorHandler);

// 8. Inicialização do Servidor HTTP / WebSockets
const port = Number(process.env.PORT) || 3001;
const server = http.createServer(app);
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

if (bidRobotEnabled) {
  setupSockets(server);
}

server.listen(port, () => {
  // Crons ativos por padrão (e-mail diário 08h, reset de cotas, alertas). Em cluster multi-réplica com worker dedicado, defina ENABLE_BACKGROUND_CRONS=false.
  if (getBooleanEnv('ENABLE_BACKGROUND_CRONS', true)) {
    try { setupCronJobs(); } catch (e) { console.warn('[Cron] Aviso:', e); }
    try { setupDeadlineAlertsCron(); } catch (e) { console.warn('[DeadlineAlertsCron] Aviso:', e); }
try { setupPncpWatcherCron(); } catch (e) { console.warn('[PncpWatcherCron] Aviso:', e); }
  }
  void ensureDatabaseIndexes();
  console.info(JSON.stringify({
    event: 'EXPERTISE_API_STARTED',
    port,
    environment: process.env.NODE_ENV || 'development',
    bidRobotEnabled,
  }));
});

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') {
    console.error('[EXPERTISE_API_START_FAILED]', error);
    process.exit(1);
  }

  const probe = http.get(
    { hostname: '127.0.0.1', port, path: '/health', timeout: 2000 },
    (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => {
        body += chunk;
      });
      response.on('end', () => {
        if (response.statusCode === 200 && body.trim() === '{"status":"ok"}') {
          console.info(JSON.stringify({
            event: 'EXPERTISE_API_ALREADY_RUNNING',
            port,
            message: `A API já está ativa na porta ${port}. Use npm run dev:status para verificar ou npm run dev:restart para reiniciar.`,
          }));
          process.exit(0);
        }

        console.error(`[EXPERTISE_API_START_FAILED] A porta ${port} está ocupada por outro serviço.`);
        process.exit(1);
      });
    },
  );

  probe.on('timeout', () => {
    probe.destroy(new Error('Health check timed out.'));
  });
  probe.on('error', () => {
    console.error(`[EXPERTISE_API_START_FAILED] A porta ${port} está ocupada e o serviço existente não respondeu ao health check.`);
    process.exit(1);
  });
});

let shuttingDown = false;
const gracefulShutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(JSON.stringify({ event: 'EXPERTISE_SHUTDOWN_STARTED', signal }));
  server.close(async () => {
    await Promise.allSettled([closeSecurityRedisClient(), disconnectPrisma()]);
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error(JSON.stringify({
    event: 'UNHANDLED_REJECTION',
    error: reason instanceof Error ? reason.message : String(reason),
  }));
});
process.on('uncaughtException', (error) => {
  console.error(JSON.stringify({
    event: 'UNCAUGHT_EXCEPTION',
    error: error.message,
    stack: error.stack,
  }));
});

export default app;

async function ensureDatabaseIndexes() {
  try {
    const { prisma } = await import('./database/prisma');
    await prisma.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pg_trgm;').catch(() => null);
    await prisma.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS idx_procurement_object_trgm ON "procurement_notices" USING gin ("object" gin_trgm_ops);').catch(() => null);
  } catch {
    // segue sem travar caso o banco gerenciado restrinja extensoes
  }
}
