import { isProduction } from '../config/env';

const DEFAULT_LOCAL_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:4173',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
];

export function getAllowedOrigins() {
  const configuredOrigins = [
    ...splitOrigins(process.env.CORS_ORIGIN),
    ...splitOrigins(process.env.FRONTEND_URL),
  ];

  const standardOrigins = [
    'https://expertiselicitatoria.com.br',
    'https://www.expertiselicitatoria.com.br',
    ...DEFAULT_LOCAL_ORIGINS,
  ];

  return [...new Set([...configuredOrigins, ...standardOrigins])];
}

export function isOriginAllowed(origin?: string): boolean {
  if (!origin) {
    return true;
  }

  const normalizedOrigin = origin.trim().replace(/\/$/, '');
  const inProd = isProduction();

  // Permitir conexões locais (localhost e 127.0.0.1) apenas fora de produção
  if (!inProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin)) {
    return true;
  }

  // Permitir o domínio oficial (exigindo HTTPS em produção)
  const domainPattern = inProd
    ? /^https:\/\/([a-z0-9-]+\.)*expertiselicitatoria\.com\.br$/i
    : /^https?:\/\/([a-z0-9-]+\.)*expertiselicitatoria\.com\.br$/i;
  if (domainPattern.test(normalizedOrigin)) {
    return true;
  }

  // Permitir apenas o projeto oficial específico na Vercel (sem curinga *.vercel.app)
  if (/^https:\/\/espertise-licitacao-53xf\.vercel\.app$/i.test(normalizedOrigin)) {
    return true;
  }

  const allowed = getAllowedOrigins().map((o) => o.replace(/\/$/, ''));
  return allowed.includes(normalizedOrigin);
}

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim();

  if (
    !secret ||
    secret.length < 32 ||
    secret === 'secret-expertise-key-default' ||
    secret.includes('sua_chave_jwt_super_secreta')
  ) {
    throw new Error('JWT_SECRET ausente ou insegura. Configure uma chave com pelo menos 32 caracteres.');
  }

  return secret;
}

function splitOrigins(raw?: string) {
  return String(raw ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
