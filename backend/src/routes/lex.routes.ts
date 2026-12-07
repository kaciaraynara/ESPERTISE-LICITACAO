import { Router, RequestHandler } from 'express';
import { LexController } from '../controllers/lex.controller';
import { lexRivalController, uploadRecursoPdfMiddleware } from '../controllers/lex-rival.controller';
import { authMiddleware, type AuthRequest } from '../shared/middlewares/auth.middleware';
import { lexAIRateLimit } from '../shared/middlewares/lex-ai-rate-limit.middleware';
import { requirePlanFeature } from '../shared/middlewares/plan-feature.middleware';
import { requirePlanLimit } from '../shared/middlewares/plan-limits.middleware';
import { planGuardService, PlanLimitError } from '../services/plans/plan-guard.service';

const router = Router();
const controller = new LexController();

const handle = (handler: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const requireLegalPieceQuota = (pieceType: string): RequestHandler => async (req, res, next) => {
  try {
    const authReq = req as AuthRequest;
    const userId = authReq.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: 'Não autenticado.' });
    const role = String((authReq.user as any)?.role || '').toLowerCase();
    const email = String((authReq.user as any)?.email || '').toLowerCase();
    const isSuperAdmin = role === 'super_admin' || email === 'kaciaraynara@gmail.com';
    await planGuardService.assertAndRecordLegalPiece(userId, { isSuperAdmin, pieceType });
    return next();
  } catch (err) {
    if (err instanceof PlanLimitError) {
      return res.status(err.statusCode).json({
        success: false,
        code: err.code,
        message: err.message,
        details: err.details,
      });
    }
    return next(err);
  }
};

// Todas as rotas do LEX exigem autenticação obrigatória
router.use(authMiddleware as RequestHandler);

// Rate limit para proteção contra abusos e custos de IA
router.use(lexAIRateLimit);

router.post('/chat', handle(controller.chat.bind(controller) as RequestHandler));
router.post('/auditar', requirePlanLimit('analyses'), handle(controller.auditar.bind(controller) as RequestHandler));
router.post('/resumo', handle(controller.resumo.bind(controller) as RequestHandler));
router.post('/proposta', requirePlanLimit('proposals'), handle(controller.proposta.bind(controller) as RequestHandler));
router.post('/extrair-proposta', requirePlanLimit('proposals'), handle(controller.extrairParaProposta.bind(controller) as RequestHandler));
router.post('/preencher-proposta', requirePlanLimit('proposals'), handle(controller.preencherProposta.bind(controller) as RequestHandler));
router.post('/analise', requirePlanLimit('analyses'), handle(controller.analise.bind(controller) as RequestHandler));
router.post('/impugnacao', requirePlanFeature('impugnation.simple'), requireLegalPieceQuota('impugnacao'), handle(controller.impugnacao.bind(controller) as RequestHandler));
router.post('/recurso', requirePlanFeature('impugnation.simple'), requireLegalPieceQuota('recurso'), handle(controller.gerarRecurso.bind(controller) as RequestHandler));
router.post('/parecer-pdf', handle(controller.exportarParecerPdf.bind(controller) as RequestHandler));
router.post('/analyze-rival', uploadRecursoPdfMiddleware, handle(lexRivalController.analyzeRival as RequestHandler));

export default router;
