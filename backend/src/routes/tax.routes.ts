import { Router, type Response, type NextFunction } from 'express';
import { taxController, fiscalUploadParser } from '../controllers/tax.controller';
import { authMiddleware, companyContextMiddleware, type AuthRequest } from '../shared/middlewares/auth.middleware';
import { planGuardService, PlanLimitError } from '../services/plans/plan-guard.service';

const router = Router();

const requireExpertiseFiscalAccess = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: 'Não autenticado.' });
    const role = String((req.user as any)?.role || '').toLowerCase();
    const email = String((req.user as any)?.email || '').toLowerCase();
    const isSuperAdmin = role === 'super_admin' || email === 'kaciaraynara@gmail.com';
    await planGuardService.assertExpertiseFiscalAccess(userId, { isSuperAdmin });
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

// Rota legado de simulação BDI & Split Payment
router.post('/simulate-bdi', taxController.simulateBdi);

// Blindagem global: todas as rotas /fiscal/* exigem Plano Master/Trial ou Add-on Expertise Fiscal ativo
router.use('/fiscal', authMiddleware, requireExpertiseFiscalAccess);

// =============================================================================
// EXPERTISE FISCAL ENGINE (ROTAS MULTI-TENANT & ISOLAMENTO POR EMPRESA)
// =============================================================================

// Módulo 01: Importação de XML NF-e / SPED Fiscal
router.post(
  '/fiscal/import-xml',
  authMiddleware,
  companyContextMiddleware,
  fiscalUploadParser,
  taxController.importFiscalXml,
);

// Módulo 02: Listagem de Oportunidades de Créditos Fiscais Identificados
router.get(
  '/fiscal/credits',
  authMiddleware,
  companyContextMiddleware,
  taxController.listTaxCredits,
);

// Listagem de Documentos Fiscais Importados
router.get(
  '/fiscal/documents',
  authMiddleware,
  companyContextMiddleware,
  taxController.listImportedDocuments,
);

// Validação Técnica Formal do Crédito por Profissional (CRC/OAB)
router.post(
  '/fiscal/validate-credit/:id',
  authMiddleware,
  companyContextMiddleware,
  taxController.validateCredit,
);

// Módulo 03: Simulação de Transição para Reforma Tributária (IVA Dual CBS + IBS)
router.post(
  '/fiscal/simulate-reform',
  authMiddleware,
  companyContextMiddleware,
  taxController.simulateTaxReform,
);

// Módulo 04: Simulação de Proposta com Inteligência Tributária (Trava de 5 Etapas)
router.post(
  '/fiscal/simulate-proposal-bdi',
  authMiddleware,
  companyContextMiddleware,
  taxController.simulateProposalBdi,
);

// Módulo 05: Auditoria Fiscal Inteligente (NCM, CATMAT, CFOP e Retenções)
router.post(
  '/fiscal/audit',
  authMiddleware,
  companyContextMiddleware,
  taxController.runSmartFiscalAudit,
);

// Geração da Declaração de Não Retenção (Anexo IV da IN RFB nº 1.234/2012)
router.post(
  '/fiscal/anexo-iv',
  authMiddleware,
  companyContextMiddleware,
  taxController.generateAnexoIv,
);

// Módulo 07: Preparação PER/DCOMP Web e Compensação Cruzada DCTFWeb
router.post(
  '/fiscal/perdcomp-cross-offset',
  authMiddleware,
  companyContextMiddleware,
  taxController.preparePerdcompAndCrossOffset,
);

// Módulo 06: Reequilíbrio Econômico-Financeiro Tributário (Fato do Príncipe - Gestão Pós-Vitória)
router.post(
  '/fiscal/contract-equilibrium',
  authMiddleware,
  companyContextMiddleware,
  taxController.analyzeContractTaxEquilibrium,
);

// Módulo 08: Assistente Tributário Grounded com IA e Governança LGPD
router.post(
  '/fiscal/assistant',
  authMiddleware,
  companyContextMiddleware,
  taxController.askGroundedTaxAssistant,
);

export default router;
