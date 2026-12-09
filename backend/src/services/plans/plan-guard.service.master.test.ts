import { PlanGuardService } from './plan-guard.service';
import { normalizePlanId, pickHighestPlan } from './plan.constants';
import { prisma } from '../../database/prisma';

jest.mock('../../database/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    subscription: { findFirst: jest.fn() },
  },
}));

describe('PlanGuardService - Resolução Unificada de Planos (Master / Avançado / Trial)', () => {
  const service = new PlanGuardService(false);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('normaliza variações com acento, prefixo e ciclo de cobrança', () => {
    expect(normalizePlanId('Plano Master')).toBe('master');
    expect(normalizePlanId('master_anual')).toBe('master');
    expect(normalizePlanId('MASTER_MENSAL')).toBe('master');
    expect(normalizePlanId('Avançado Anual')).toBe('pro');
    expect(normalizePlanId('Plano Básico')).toBe('basic');
    expect(pickHighestPlan('basic', 'master_anual')).toBe('master');
  });

  it('libera relatorios_estrategicos e gestao_garantias para usuário com planType MASTER mesmo sem linha em subscriptions', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      plano: null,
      planType: 'MASTER',
      role: 'fornecedor',
      trialEndsAt: new Date('2025-01-01T00:00:00Z'),
      createdAt: new Date('2024-12-20T00:00:00Z'),
    });
    (prisma.subscription.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(service.resolveUserPlan('user-master-1')).resolves.toBe('master');
    await expect(service.assertFeature('user-master-1', 'relatorios_estrategicos')).resolves.toBeUndefined();
    await expect(service.assertFeature('user-master-1', 'gestao_garantias')).resolves.toBeUndefined();
    await expect(service.assertFeature('user-master-1', 'expertise_fiscal')).resolves.toBeUndefined();
  });

  it('mantém bloqueio para usuário expirado com planType BASIC default e plano free sem assinatura', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      plano: 'free',
      planType: 'BASIC',
      role: 'fornecedor',
      trialEndsAt: new Date('2025-01-01T00:00:00Z'),
      createdAt: new Date('2024-12-20T00:00:00Z'),
    });
    (prisma.subscription.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(service.resolveUserPlan('user-free-1')).resolves.toBe('free');
    await expect(service.assertFeature('user-free-1', 'relatorios_estrategicos')).rejects.toThrow(
      'Este recurso está disponível a partir do Plano Avançado.',
    );
  });

  it('prioriza trial ativo de 5 dias como master mesmo se existir assinatura basic', async () => {
    const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      plano: 'basic',
      planType: 'BASIC',
      role: 'fornecedor',
      trialEndsAt: future,
      createdAt: new Date(),
    });
    (prisma.subscription.findFirst as jest.Mock).mockResolvedValue({
      plano: 'basic',
      status: 'active',
      periodoFim: future,
    });

    await expect(service.resolveUserPlan('user-trial-1')).resolves.toBe('master');
  });
});