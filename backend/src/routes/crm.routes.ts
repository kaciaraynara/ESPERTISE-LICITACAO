import { Router, RequestHandler } from 'express';
import { PipelineController } from '../controllers/pipeline.controller';
import { authMiddleware } from '../shared/middlewares/auth.middleware';
import { requireRole } from '../shared/middlewares/role.middleware';
import { validate } from '../shared/middlewares/validate.middleware';
import { addToPipelineSchema, updatePipelineStageSchema } from '../schemas/crm.schema';

/**
 * CRM Routes — usa PipelineController com Prisma real (BiddingPipeline).
 * Suporta regras de negócio inegociáveis:
 * - Listagem de editais reais da persistência;
 * - Prevenção de duplicidade (409 Conflict);
 * - Isolamento multi-tenant por usuário e organização;
 * - Auditoria em tabela audit_events.
 */
const router = Router();
const pipeline = new PipelineController();

const handle = (handler: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

router.use(authMiddleware as RequestHandler);
router.use(requireRole('fornecedor') as RequestHandler);

// Lista todas as oportunidades do usuário no funil (BiddingPipeline)
router.get('/oportunidades', handle(pipeline.listStages as RequestHandler));

// Avança automaticamente etapas com base em datas e status reais do edital
router.post('/sincronizar-automatico', handle(pipeline.syncAutomaticStages as RequestHandler));

// Leitor Inteligente de Mensagem / Chat do Pregoeiro
router.post('/oportunidades/:id/analisar-mensagem', handle(pipeline.analisarMensagemPregoeiro as RequestHandler));

// Cria nova oportunidade no funil com validação Zod
router.post(
  '/oportunidades',
  validate(addToPipelineSchema),
  handle(pipeline.addToPipeline as RequestHandler),
);

// Move oportunidade de stage (drag-and-drop do Kanban)
router.patch(
  '/oportunidades/:id',
  validate(updatePipelineStageSchema),
  handle(pipeline.moveOpportunity as RequestHandler),
);

// Alias compatível com frontend: PATCH /crm/oportunidades/:id/etapa
router.patch('/oportunidades/:id/etapa', (req, res, next) => {
  // Normaliza body: frontend pode enviar { etapa } mas PipelineController espera { stage }
  if (req.body?.etapa && !req.body?.stage) {
    req.body.stage = String(req.body.etapa).trim().toUpperCase();
  }
  next();
}, validate(updatePipelineStageSchema), handle(pipeline.moveOpportunity as RequestHandler));

// Remove oportunidade do funil
router.delete('/oportunidades/:id', handle(pipeline.removeFromPipeline as RequestHandler));

// Métricas agregadas do pipeline (calculadas em tempo real com isolamento de tenant)
router.get('/metricas', async (req, res, next) => {
  try {
    const user = (req as any).user;
    const userId = user?.id;
    const tenantId = user?.tenantId;

    if (!userId) {
      res.status(401).json({ success: false, message: 'Não autenticado' });
      return;
    }

    const { prisma } = await import('../database/prisma');

    const pipelines = await prisma.biddingPipeline.findMany({
      where: {
        userId,
        ...(tenantId ? { user: { tenantId } } : {}),
      },
      include: {
        notice: true,
      },
      orderBy: { updatedAt: 'desc' },
    });

    const totalPipeline = pipelines.length;

    // Etapas ativas em disputa (antes do encerramento)
    const emDisputa = pipelines.filter(
      (p) => !['GANHO', 'PERDIDO', 'ARQUIVADO'].includes(p.stage),
    );

    const valorTotalEmDisputa = emDisputa.reduce((acc, p) => {
      const valor = p.notice?.estimatedValue ? Number(p.notice.estimatedValue) : 0;
      return acc + valor;
    }, 0);

    const ganhos = pipelines.filter((p) => p.stage === 'GANHO');
    const perdidos = pipelines.filter((p) => p.stage === 'PERDIDO');
    const arquivados = pipelines.filter((p) => p.stage === 'ARQUIVADO');

    const vitorias = ganhos.length;
    const derrotas = perdidos.length;

    const faturamentoAdjudicado = ganhos.reduce((acc, p) => {
      const valor = p.notice?.estimatedValue ? Number(p.notice.estimatedValue) : 0;
      return acc + valor;
    }, 0);

    const ticketMedio = vitorias > 0 ? Math.round(faturamentoAdjudicado / vitorias) : 0;

    // Taxa de conversão: Vitórias sobre total de processos finalizados ou total no funil
    const totalFinalizados = vitorias + derrotas;
    const taxaConversao =
      totalFinalizados > 0
        ? Math.round((vitorias / totalFinalizados) * 100 * 10) / 10
        : totalPipeline > 0
        ? Math.round((vitorias / totalPipeline) * 100 * 10) / 10
        : 0;

    // Sessões de disputa hoje (DISPUTA stage atualizado hoje)
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const sessoesHoje = pipelines.filter(
      (p) => p.stage === 'DISPUTA' && new Date(p.updatedAt) >= hoje,
    ).length;

    // Agrupamento por etapa
    const STAGE_LABELS: Record<string, string> = {
      OPORTUNIDADE: 'Oportunidades Mapeadas',
      DOCUMENTACAO: 'Triagem Documental',
      PROPOSTA: 'Elaboração de Proposta',
      DISPUTA: 'Sessão de Disputa / Pregão',
      HABILITACAO: 'Fase de Habilitação',
      GANHO: 'Adjudicados / Vitórias',
      PERDIDO: 'Perdidos / Desclassificados',
      ARQUIVADO: 'Arquivados',
    };

    const etapasChaves = [
      'OPORTUNIDADE',
      'DOCUMENTACAO',
      'PROPOSTA',
      'DISPUTA',
      'HABILITACAO',
      'GANHO',
      'PERDIDO',
      'ARQUIVADO',
    ];

    const normalizarStageFunil = (rawStage: string): string => {
      const s = String(rawStage || '').toUpperCase().trim();
      if (s === 'ANALISE' || s === 'TRIAGEM' || s === 'NOVO') return 'OPORTUNIDADE';
      if (s === 'SESSAO' || s === 'EM_DISPUTA' || s === 'LANCES') return 'DISPUTA';
      if (s === 'RECURSAL' || s === 'RECURSO') return 'HABILITACAO';
      if (s === 'ADJUDICACAO' || s === 'HOMOLOGACAO' || s === 'VENCIDO') return 'GANHO';
      return s;
    };

    const porEtapa = etapasChaves.map((stageKey) => {
      const itensEtapa = pipelines.filter((p) => normalizarStageFunil(p.stage) === stageKey);
      const valorTotalEtapa = itensEtapa.reduce((acc, p) => {
        return acc + (p.notice?.estimatedValue ? Number(p.notice.estimatedValue) : 0);
      }, 0);
      return {
        stage: stageKey,
        label: STAGE_LABELS[stageKey] || stageKey,
        count: itensEtapa.length,
        valorTotal: valorTotalEtapa,
      };
    });

    const resolverPortalDisputaCrm = (notice: any): string => {
      if (!notice) return 'Portal não informado';
      const raw = (notice.rawPayload || {}) as any;
      const meta = (notice.metadata || {}) as any;
      const texto = [
        notice.url,
        raw.linkSistemaOrigem,
        meta.linkSistemaOrigem,
        raw.uri,
        notice.source,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (texto.includes('bnc.org.br') || texto.includes('bolsa nacional de compras')) return 'BNC';
      if (texto.includes('comprasnet') || texto.includes('compras.gov.br') || texto.includes('cnetmobile')) return 'Compras.gov.br';
      if (texto.includes('portaldecompraspublicas')) return 'Portal de Compras Públicas';
      if (texto.includes('bll.org.br') || texto.includes('bllcompras')) return 'BLL Compras';
      if (texto.includes('licitanet')) return 'Licitanet';
      if (texto.includes('licitardigital')) return 'Licitar Digital';
      if (texto.includes('bbmnet')) return 'BBMNET';
      if (texto.includes('licitacoes-e')) return 'Licitações-e';
      if (texto.includes('bec.sp.gov.br')) return 'BEC/SP';
      const src = String(notice.source || '').trim();
      return src && src.toUpperCase() !== 'PNCP' ? src : 'PNCP';
    };

    // Desempenho por portal (baseado nos editais do usuário)
    const portaisMap = new Map<string, { total: number; vitorias: number; derrotas: number; valorTotal: number }>();
    for (const item of pipelines) {
      const portal = resolverPortalDisputaCrm(item.notice);
      const atual = portaisMap.get(portal) || { total: 0, vitorias: 0, derrotas: 0, valorTotal: 0 };
      const stageNorm = normalizarStageFunil(item.stage);
      atual.total += 1;
      if (stageNorm === 'GANHO') {
        atual.vitorias += 1;
      } else if (stageNorm === 'PERDIDO') {
        atual.derrotas += 1;
      }
      atual.valorTotal += item.notice?.estimatedValue ? Number(item.notice.estimatedValue) : 0;
      portaisMap.set(portal, atual);
    }

    const desempenhoPorPortal = Array.from(portaisMap.entries()).map(([portal, stats]) => {
      const encerrados = stats.vitorias + stats.derrotas;
      return {
        portal,
        total: stats.total,
        vitorias: stats.vitorias,
        encerrados,
        valorTotal: stats.valorTotal,
        winRate: encerrados > 0 ? Math.round((stats.vitorias / encerrados) * 100 * 10) / 10 : 0,
      };
    });

    // Últimas movimentações
    const ultimasOportunidades = pipelines.slice(0, 10).map((p) => {
      const stageNorm = normalizarStageFunil(p.stage);
      return {
        id: p.id,
        stage: stageNorm,
        stageLabel: STAGE_LABELS[stageNorm] || 'Em Análise',
        updatedAt: p.updatedAt,
        notice: p.notice
          ? {
              id: p.notice.id,
              noticeNumber: p.notice.noticeNumber,
              buyerName: p.notice.buyerName,
              object: p.notice.object,
              estimatedValue: p.notice.estimatedValue ? Number(p.notice.estimatedValue) : 0,
            portalName: resolverPortalDisputaCrm(p.notice),
            uf: p.notice.uf,
          }
        : null,
      };
    });

    res.json({
      success: true,
      data: {
        totalPipeline,
        valorTotalEmDisputa,
        taxaConversao,
        sessoesHoje,
        vitorias,
        derrotas,
        arquivados: arquivados.length,
        faturamentoAdjudicado,
        ticketMedio,
        porEtapa,
        desempenhoPorPortal,
        ultimasOportunidades,
      },
    });
  } catch (error) {
    next(error);
  }
});


export default router;