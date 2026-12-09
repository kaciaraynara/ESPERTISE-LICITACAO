import { prisma } from '../../database/prisma';
import { AppError } from '../../shared/errors/app-error';
import {
  getMinimumPlanForFeature,
  getPlanDefinition,
  getPlanLimits,
  normalizePlanId,
  pickHighestPlan,
  planHasFeature,
  type PlanFeature,
  type PlanId,
} from './plan.constants';
import {
  getCommercialPlanConfig,
  getMinimumCommercialPlanForFeature,
  hasCommercialPlanFeature,
  resolveCommercialPlanKey,
} from '../../config/plan-features';

interface UserPlanSource {
  plano?: string | null;
  plan?: string | null;
  planType?: string | null;
  role?: string | null;
  trialEndsAt?: Date | string | null;
  createdAt?: Date | string | null;
}

const USER_PLAN_CACHE_TTL_MS = 30_000;
const USER_PLAN_CACHE_MAX = 5000;
const userPlanCache = new Map<string, { planId: PlanId; expiresAt: number }>();

export function invalidateUserPlanCache(userId?: string) {
  if (!userId) {
    userPlanCache.clear();
    return;
  }
  userPlanCache.delete(userId);
}

interface SubscriptionPlanSource {
  plano?: string | null;
  plan?: string | null;
  status?: string | null;
  periodoFim?: Date | string | null;
  currentPeriodEnd?: Date | string | null;
}

export const FEATURE_MODULE_MAPPING: Partial<Record<PlanFeature, string>> = {
  'bid.robot': 'bid_robot',
  'investigation.cartel_signals': 'cartel_signals',
  'investigation.competitor_intelligence': 'competitor_intelligence',
};

export class PlanLimitError extends AppError {
  constructor(code: string, message: string, statusCode = 403, details?: Record<string, unknown>) {
    super(message, statusCode, code, details);
    this.name = 'PlanLimitError';
  }
}

export class PlanGuardService {
  constructor(private readonly enableCache = process.env.NODE_ENV !== 'test') {}

  async resolveUserPlan(userId: string): Promise<PlanId> {
    if (this.enableCache) {
      const cached = userPlanCache.get(userId);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.planId;
      }
      if (cached) {
        userPlanCache.delete(userId);
      }
    }

    const now = new Date();
    const user = await this.loadUserPlanSource(userId);

    if (!user) {
      throw new PlanLimitError(
        'user_not_found',
        'Usuário não encontrado para validação do plano.',
        404,
      );
    }

    const normalizedRole = String(user.role || '').trim().toUpperCase();
    const isAdminRole = normalizedRole === 'ADMIN' || normalizedRole === 'SUPER_ADMIN';

    const activeSubscription = await this.loadActiveSubscription(userId, now);
    const subscriptionPlan = this.getPlanValue(activeSubscription);

    const effectiveTrialEndsAt =
      user.trialEndsAt ??
      (user.createdAt
        ? new Date(new Date(user.createdAt).getTime() + 5 * 24 * 60 * 60 * 1000)
        : null);
    const isTrialActive = Boolean(effectiveTrialEndsAt && new Date(effectiveTrialEndsAt) > now);

    // Respeita planos explicitamente atribuídos no cadastro do usuário (ex: Master/Avançado via Admin ou cortesia)
    // sem liberar 'basic' indevidamente quando o campo planType estiver apenas no default BASIC após trial expirado.
    const explicitUserPlanType =
      user.planType && normalizePlanId(user.planType) !== 'basic' ? user.planType : null;
    const explicitUserPlano =
      user.plano && normalizePlanId(user.plano) !== 'free' ? user.plano : null;
    const directUserPlan = pickHighestPlan(explicitUserPlanType, explicitUserPlano);

    let resolvedPlan: PlanId = 'free';
    if (isAdminRole || isTrialActive) {
      resolvedPlan = 'master';
    } else {
      resolvedPlan = pickHighestPlan(subscriptionPlan, directUserPlan);
    }

    if (this.enableCache) {
      if (userPlanCache.size >= USER_PLAN_CACHE_MAX) {
        const oldestKey = userPlanCache.keys().next().value;
        if (oldestKey) userPlanCache.delete(oldestKey);
      }
      userPlanCache.set(userId, {
        planId: resolvedPlan,
        expiresAt: Date.now() + USER_PLAN_CACHE_TTL_MS,
      });
    }

    return resolvedPlan;
  }

  async assertFeature(userId: string, feature: PlanFeature | string): Promise<void> {
    const planId = await this.resolveUserPlan(userId);

    // Verifica o acesso somente com base na assinatura ativa validada pelo servidor.
    const isAllowed =
      planHasFeature(planId, feature as PlanFeature) ||
      hasCommercialPlanFeature(planId, feature);

    if (!isAllowed) {
      const minimumPlan =
        getMinimumPlanForFeature(feature as PlanFeature) ??
        getMinimumCommercialPlanForFeature(feature)?.slug ??
        'master';

      throw new PlanLimitError(
        'plan_feature_not_available',
        this.buildFeatureMessage(minimumPlan),
        403,
        {
          currentPlan: planId,
          requiredPlan: minimumPlan,
          feature,
        },
      );
    }

    await this.assertModuleReadiness(feature as PlanFeature);
  }

  private async assertModuleReadiness(feature: PlanFeature): Promise<void> {
    const moduleKey = FEATURE_MODULE_MAPPING[feature];
    if (!moduleKey) {
      return;
    }

    try {
      const systemModule = await (prisma as any).systemModule?.findUnique({
        where: { key: moduleKey },
        select: { key: true, name: true, status: true },
      });

      if (systemModule && systemModule.status !== 'AVAILABLE') {
        throw new PlanLimitError(
          'module_not_ready',
          `O módulo "${systemModule.name || moduleKey}" está em fase técnica (${systemModule.status}) e ainda não está liberado para produção.`,
          403,
          {
            feature,
            moduleKey,
            moduleStatus: systemModule.status,
          },
        );
      }
    } catch (error) {
      if (error instanceof PlanLimitError) {
        throw error;
      }
      // Se a tabela system_modules não existir no banco de testes, prossegue normalmente
    }
  }

  private async loadUserPlanSource(userId: string): Promise<UserPlanSource | null> {
    return prisma.user.findUnique({
      where: { id: userId },
      select: { plano: true, planType: true, role: true, trialEndsAt: true, createdAt: true },
    }) as Promise<UserPlanSource | null>;
  }

  private async loadActiveSubscription(userId: string, now: Date): Promise<SubscriptionPlanSource | null> {
    const subscription = await prisma.subscription.findFirst({
      where: {
        userId,
        categoria: 'plataforma',
        status: {
          in: ['active', 'trialing'],
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
      select: {
        plano: true,
        status: true,
        periodoFim: true,
      },
    }) as SubscriptionPlanSource | null;

    if (!subscription) {
      return null;
    }

    const endDate = (subscription as SubscriptionPlanSource & { currentPeriodEnd?: Date | string | null }).currentPeriodEnd ?? subscription.periodoFim;
    if (endDate && new Date(endDate) < now) {
      return null;
    }

    return subscription;
  }

  private getPlanValue(source?: { plano?: string | null; plan?: string | null } | null): string | null {
    return source?.plano ?? source?.plan ?? null;
  }

  async assertCanCreateCompany(userId: string, currentCompanyCount: number): Promise<void> {
    const planId = await this.resolveUserPlan(userId);
    const limits = getPlanLimits(planId);

    if (currentCompanyCount < limits.maxCompanies) {
      return;
    }

    throw new PlanLimitError(
      'company_limit_reached',
      `Você atingiu o limite de ${limits.maxCompanies} empresas do seu plano. Faça upgrade para cadastrar novos CNPJs.`,
      403,
      {
        currentPlan: planId,
        currentCompanyCount,
        maxCompanies: limits.maxCompanies,
      },
    );
  }

  async assertCanCreateUser(userId: string, currentUserCount: number): Promise<void> {
    const planId = await this.resolveUserPlan(userId);
    const limits = getPlanLimits(planId);

    if (currentUserCount < limits.maxUsers) {
      return;
    }

    throw new PlanLimitError(
      'user_limit_reached',
      `Seu plano atual permite até ${limits.maxUsers} usuário(s). Faça upgrade para adicionar mais usuários.`,
      403,
      {
        currentPlan: planId,
        currentUserCount,
        maxUsers: limits.maxUsers,
      },
    );
  }

  async getMonthlyNoticeReadUsage(userId: string, overridePlanId?: PlanId) {
    const planId = overridePlanId ?? (await this.resolveUserPlan(userId));
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
    const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0));

    const limitRaw =
      planId === 'free'
        ? 0
        : getCommercialPlanConfig(planId).limits.maxMonthlyNoticeReads;
    const unlimited = !Number.isFinite(limitRaw);

    let readNoticeIds: string[] = [];
    try {
      const events = await prisma.auditEvent.findMany({
        where: {
          userId,
          scope: 'leitor_editais',
          action: 'LEITOR_DEEP_READ',
          outcome: 'SUCCESS',
          createdAt: { gte: monthStart },
        },
        select: { entityId: true },
      });
      readNoticeIds = Array.from(
        new Set(
          events
            .map((e) => String(e.entityId || '').trim())
            .filter(Boolean),
        ),
      );
    } catch {
      readNoticeIds = [];
    }

    const used = readNoticeIds.length;
    const limit = unlimited ? null : limitRaw;
    const remaining = unlimited ? null : Math.max(0, limitRaw - used);

    return {
      planId,
      used,
      limit,
      remaining,
      unlimited,
      readNoticeIds,
      resetsAt: nextMonthStart.toISOString(),
    };
  }

  async assertAndRecordNoticeRead(
    userId: string,
    noticeId: string,
    options?: { isSuperAdmin?: boolean; overridePlanId?: PlanId },
  ) {
    const usage = await this.getMonthlyNoticeReadUsage(userId, options?.overridePlanId);

    if (options?.isSuperAdmin || usage.unlimited) {
      return usage;
    }

    if (usage.limit !== null && usage.limit <= 0) {
      throw new PlanLimitError(
        'PLAN_UPGRADE_REQUIRED',
        'O Leitor Profundo de Editais está disponível a partir do Plano Avançado (4 editais/mês) e ilimitado no Plano Master.',
        403,
        {
          feature: 'leitor_editais',
          requiredPlan: 'pro',
          usage,
        },
      );
    }

    // Releitura do mesmo edital já analisado no mês não consome nova cota
    if (usage.readNoticeIds.includes(noticeId)) {
      return usage;
    }

    if (usage.limit !== null && usage.used >= usage.limit) {
      throw new PlanLimitError(
        'MONTHLY_QUOTA_EXCEEDED',
        `Você atingiu o limite de ${usage.limit} leituras profundas de editais neste mês no Plano Avançado. Faça upgrade para o Plano Master para leituras ilimitadas + Expertise Fiscal incluso.`,
        403,
        {
          feature: 'leitor_editais',
          requiredPlan: 'master',
          usage,
        },
      );
    }

    // Registra leitura distinta no mês corrente
    try {
      await prisma.auditEvent.create({
        data: {
          userId,
          scope: 'leitor_editais',
          action: 'LEITOR_DEEP_READ',
          outcome: 'SUCCESS',
          entityType: 'ProcurementNotice',
          entityId: noticeId,
          metadata: { planId: usage.planId },
        },
      });
    } catch {
      // Não derruba a leitura se o log falhar
    }

    const nextUsed = usage.used + 1;
    const nextReadNoticeIds = [...usage.readNoticeIds, noticeId];
    return {
      ...usage,
      used: nextUsed,
      remaining: usage.limit !== null ? Math.max(0, usage.limit - nextUsed) : null,
      readNoticeIds: nextReadNoticeIds,
    };
  }

  async assertExpertiseFiscalAccess(userId: string, options?: { isSuperAdmin?: boolean }): Promise<void> {
    if (options?.isSuperAdmin) return;
    const planId = await this.resolveUserPlan(userId);
    if (planId === 'master') return;

    const now = new Date();
    const activeAddon = await prisma.companyAddonSubscription.findFirst({
      where: {
        company: { userId },
        addonSlug: 'expertise_fiscal',
        status: { in: ['ACTIVE', 'TRIAL'] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true },
    });

    if (activeAddon) return;

    throw new PlanLimitError(
      'PLAN_UPGRADE_REQUIRED',
      'O módulo Expertise Fiscal é incluso no Plano Master ou pode ser contratado como add-on (+R$ 99,99/mês) nos planos Básico e Avançado.',
      403,
      { feature: 'expertise_fiscal', requiredPlan: 'master', addonAvailable: true },
    );
  }

  async assertAndRecordLegalPiece(userId: string, options?: { isSuperAdmin?: boolean; pieceType?: string }): Promise<void> {
    if (options?.isSuperAdmin) return;
    const planId = await this.resolveUserPlan(userId);
    if (planId === 'master') return;

    const limitRaw = planId === 'free' ? 0 : getCommercialPlanConfig(planId).limits.maxMonthlyLegalPieces;
    if (!Number.isFinite(limitRaw)) return;

    if (limitRaw <= 0) {
      throw new PlanLimitError(
        'PLAN_UPGRADE_REQUIRED',
        'A geração de peças jurídicas (Impugnações e Recursos) está disponível a partir do Plano Avançado (5 peças/mês) e ilimitada no Master.',
        403,
        { feature: 'impugnation.simple', requiredPlan: 'pro' },
      );
    }

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
    const used = await prisma.auditEvent.count({
      where: {
        userId,
        scope: 'legal_pieces',
        action: 'GENERATE_LEGAL_PIECE',
        outcome: 'SUCCESS',
        createdAt: { gte: monthStart },
      },
    }).catch(() => 0);

    if (used >= limitRaw) {
      throw new PlanLimitError(
        'MONTHLY_QUOTA_EXCEEDED',
        `Você atingiu o limite de ${limitRaw} peças jurídicas deste mês no Plano Avançado. Migre para o Plano Master para geração ilimitada + Expertise Fiscal incluso.`,
        403,
        { feature: 'impugnation.simple', requiredPlan: 'master', used, limit: limitRaw },
      );
    }

    await prisma.auditEvent.create({
      data: {
        userId,
        scope: 'legal_pieces',
        action: 'GENERATE_LEGAL_PIECE',
        outcome: 'SUCCESS',
        entityType: 'LegalPiece',
        metadata: { planId, pieceType: options?.pieceType || 'peca' },
      },
    }).catch(() => {});
  }

  async getUserPlanContext(userId: string) {
    const planId = await this.resolveUserPlan(userId);
    const definition = getPlanDefinition(planId);

    return {
      plan: definition,
      limits: getPlanLimits(planId),
    };
  }

  private buildFeatureMessage(minimumPlan: PlanId | null): string {
    if (minimumPlan === 'master') {
      return 'Este recurso está disponível no plano Master. Faça upgrade para acessar.';
    }

    if (minimumPlan === 'pro') {
      return 'Este recurso está disponível a partir do Plano Avançado. Faça upgrade para continuar.';
    }

    if (minimumPlan === 'basic') {
      return 'Este recurso está disponível a partir do plano Básico. Escolha um plano para continuar.';
    }

    return 'Seu plano atual não permite acessar esta funcionalidade.';
  }
}

export const planGuardService = new PlanGuardService();