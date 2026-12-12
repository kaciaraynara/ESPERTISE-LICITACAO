const mockCompanyFindFirst = jest.fn();
const mockDeadlineFindMany = jest.fn();
const mockDeadlineFindFirst = jest.fn();
const mockDeadlineFindUnique = jest.fn();
const mockDeadlineCreate = jest.fn();
const mockDeadlineUpdate = jest.fn();
const mockMonitoredFindMany = jest.fn();
const mockPipelineFindMany = jest.fn();

jest.mock('../database/prisma', () => ({
  prisma: {
    company: {
      findFirst: mockCompanyFindFirst,
    },
    deadline: {
      findMany: mockDeadlineFindMany,
      findFirst: mockDeadlineFindFirst,
      findUnique: mockDeadlineFindUnique,
      create: mockDeadlineCreate,
      update: mockDeadlineUpdate,
    },
    companyMonitoredNotice: {
      findMany: mockMonitoredFindMany,
    },
    biddingPipeline: {
      findMany: mockPipelineFindMany,
    },
  },
}));

import { PrazosController } from './prazos.controller';
import { ApiError } from '../shared/errors/ApiError';

function mockResponse() {
  const res: any = {
    statusCode: 200,
    payload: undefined,
    setHeader: jest.fn(),
  };
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((body: unknown) => {
    res.payload = body;
    return res;
  });
  return res;
}

describe('PrazosController — ACH-02: Validação de Datas e Regras de Negócio', () => {
  const userId = '11111111-1111-1111-1111-111111111111';
  const companyId = '22222222-2222-2222-2222-222222222222';
  let controller: PrazosController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new PrazosController();
  });

  describe('criar (Validação rigorosa de campos e formato de data)', () => {
    test('lança ApiError 401 se usuário não autenticado', async () => {
      const req: any = { body: {} };
      const res = mockResponse();

      await expect(controller.criar(req, res)).rejects.toMatchObject({
        statusCode: 401,
        message: 'Não autenticado',
      });
      expect(mockDeadlineCreate).not.toHaveBeenCalled();
    });

    test('rejeita campo title ausente ou vazio com 400', async () => {
      const req: any = {
        user: { id: userId },
        body: { type: 'ESCLARECIMENTO', dueAt: '2026-10-30T10:00:00Z' },
      };
      const res = mockResponse();

      await expect(controller.criar(req, res)).rejects.toMatchObject({
        statusCode: 400,
        code: 'MISSING_FIELD',
        message: expect.stringContaining('title'),
      });
      expect(mockDeadlineCreate).not.toHaveBeenCalled();
    });

    test('rejeita campo type ausente ou vazio com 400', async () => {
      const req: any = {
        user: { id: userId },
        body: { title: 'Impugnação Edital 12', dueAt: '2026-10-30T10:00:00Z' },
      };
      const res = mockResponse();

      await expect(controller.criar(req, res)).rejects.toMatchObject({
        statusCode: 400,
        code: 'MISSING_FIELD',
        message: expect.stringContaining('type'),
      });
      expect(mockDeadlineCreate).not.toHaveBeenCalled();
    });

    test('rejeita tipo de prazo não suportado com 400 e INVALID_DEADLINE_TYPE', async () => {
      const req: any = {
        user: { id: userId },
        body: { title: 'Prazo', type: 'TIPO_INVENTADO', dueAt: '2026-10-30T10:00:00Z' },
      };
      const res = mockResponse();

      await expect(controller.criar(req, res)).rejects.toMatchObject({
        statusCode: 400,
        code: 'INVALID_DEADLINE_TYPE',
        message: expect.stringContaining('Tipo de prazo ("type") inválido'),
      });
      expect(mockDeadlineCreate).not.toHaveBeenCalled();
    });

    test('rejeita campo dueAt ausente com 400', async () => {
      const req: any = {
        user: { id: userId },
        body: { title: 'Impugnação Edital 12', type: 'IMPUGNACAO' },
      };
      const res = mockResponse();

      await expect(controller.criar(req, res)).rejects.toMatchObject({
        statusCode: 400,
        code: 'MISSING_FIELD',
        message: expect.stringContaining('dueAt'),
      });
      expect(mockDeadlineCreate).not.toHaveBeenCalled();
    });

    test('rejeita string de data inválida com 400 e INVALID_DATE_FORMAT antes de tocar no Prisma', async () => {
      const invalidDates = [
        'data-invalida',
        '2026-99-99',
        'amanha de manha',
        'undefined',
        '0000-00-00',
      ];

      for (const invalidDate of invalidDates) {
        const req: any = {
          user: { id: userId },
          body: {
            title: 'Prazo Recursal',
            type: 'RECURSO',
            dueAt: invalidDate,
          },
        };
        const res = mockResponse();

        await expect(controller.criar(req, res)).rejects.toMatchObject({
          statusCode: 400,
          code: 'INVALID_DATE_FORMAT',
          message: expect.stringContaining('Formato de data inválido'),
        });
      }

      // Garante que o Prisma jamais foi executado com timestamp corrompido
      expect(mockDeadlineCreate).not.toHaveBeenCalled();
    });

    test('persiste com sucesso quando data ISO 8601 válida é fornecida e resolve empresa do usuário', async () => {
      const isoDate = '2026-11-20T14:30:00.000Z';
      const req: any = {
        user: { id: userId },
        body: {
          title: 'Envio de Proposta Ajustada',
          description: 'Inserir proposta comercial final conforme lance vencedor',
          type: 'PROPOSTA',
          dueAt: isoDate,
          procurementNoticeId: 'notice-uuid-123',
        },
      };
      const res = mockResponse();

      mockCompanyFindFirst.mockResolvedValueOnce({ id: companyId, userId });
      const createdPrazo = {
        id: 'prazo-uuid-999',
        companyId,
        title: 'Envio de Proposta Ajustada',
        description: 'Inserir proposta comercial final conforme lance vencedor',
        type: 'PROPOSTA',
        dueAt: new Date(isoDate),
        source: 'manual',
        procurementNoticeId: 'notice-uuid-123',
        responsibleUserId: userId,
      };
      mockDeadlineCreate.mockResolvedValueOnce(createdPrazo);

      await controller.criar(req, res);

      expect(res.statusCode).toBe(201);
      expect(res.payload).toMatchObject({
        success: true,
        data: createdPrazo,
      });

      expect(mockDeadlineCreate).toHaveBeenCalledWith({
        data: {
          companyId,
          title: 'Envio de Proposta Ajustada',
          description: 'Inserir proposta comercial final conforme lance vencedor',
          type: 'PROPOSAL_SUBMISSION',
          dueAt: new Date(isoDate),
          source: 'manual',
          procurementNoticeId: 'notice-uuid-123',
          responsibleUserId: userId,
          userId,
        },
      });
    });

    test('rejeita com 404 se companyId for fornecido mas pertencer a outro usuário', async () => {
      const req: any = {
        user: { id: userId },
        body: {
          companyId: 'outra-empresa-alheia',
          title: 'Prazo',
          type: 'RECURSO',
          dueAt: '2026-11-20T14:30:00.000Z',
        },
      };
      const res = mockResponse();

      mockCompanyFindFirst.mockResolvedValueOnce(null);

      await expect(controller.criar(req, res)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Empresa não encontrada ou acesso negado',
      });
      expect(mockDeadlineCreate).not.toHaveBeenCalled();
    });

    test('persiste com sucesso prazo do tipo SESSAO_PUBLICA com campo date e status PENDENTE', async () => {
      const isoDate = '2026-11-15T09:00:00.000Z';
      const req: any = {
        user: { id: userId },
        body: {
          title: 'Abertura de Sessão Pública — Pregão 45/2026',
          type: 'SESSAO_PUBLICA',
          date: isoDate,
          status: 'PENDENTE',
          procurementNoticeId: 'notice-abc-999',
        },
      };
      const res = mockResponse();

      mockCompanyFindFirst.mockResolvedValueOnce({ id: companyId, userId });
      const createdPrazo = {
        id: 'prazo-sessao-1',
        companyId,
        title: 'Abertura de Sessão Pública — Pregão 45/2026',
        type: 'SESSAO_PUBLICA',
        status: 'PENDENTE',
        date: new Date(isoDate),
        dueAt: new Date(isoDate),
        source: 'manual',
        procurementNoticeId: 'notice-abc-999',
        responsibleUserId: userId,
      };
      mockDeadlineCreate.mockResolvedValueOnce(createdPrazo);

      await controller.criar(req, res);

      expect(res.statusCode).toBe(201);
      expect(res.payload.success).toBe(true);
      expect(res.payload.data).toMatchObject({
        type: 'SESSAO_PUBLICA',
        status: 'PENDENTE',
      });
    });
  });

  describe('listar (Listagem ordenada de prazos da data mais próxima para a mais distante)', () => {
    test('retorna lista ordenada e formatada com date e dueAt', async () => {
      const req: any = { user: { id: userId } };
      const res = mockResponse();

      mockCompanyFindFirst.mockResolvedValueOnce({ id: companyId, userId });
      const rawPrazos = [
        {
          id: 'p1',
          companyId,
          title: 'Sessão Pública',
          type: 'SESSAO_PUBLICA',
          status: 'PENDENTE',
          dueAt: new Date('2026-10-25T10:00:00Z'),
          date: new Date('2026-10-25T10:00:00Z'),
        },
        {
          id: 'p2',
          companyId,
          title: 'Assinatura do Contrato',
          type: 'ASSINATURA_CONTRATO',
          status: 'PENDENTE',
          dueAt: new Date('2026-11-05T10:00:00Z'),
          date: new Date('2026-11-05T10:00:00Z'),
        },
      ];
      mockDeadlineFindMany.mockResolvedValueOnce(rawPrazos);

      await controller.listar(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.success).toBe(true);
      expect(res.payload.data).toHaveLength(2);
      expect(res.payload.data[0].title).toBe('Sessão Pública');
      expect(mockDeadlineFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ dueAt: 'asc' }, { date: 'asc' }],
        }),
      );
    });
  });

  describe('sincronizarMonitorados (Importação automática de editais e impugnações)', () => {
    test('cria prazos de SESSAO_PUBLICA e IMPUGNACAO sem duplicar existentes', async () => {
      const req: any = { user: { id: userId } };
      const res = mockResponse();

      mockCompanyFindFirst.mockResolvedValueOnce({ id: companyId, userId });
      const dataFutura = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();
      mockMonitoredFindMany.mockResolvedValueOnce([
        {
          procurementNotice: {
            id: 'notice-100',
            noticeNumber: 'PE 99/2026',
            buyerName: 'Prefeitura Modelo',
            object: 'Aquisição de Equipamentos',
            openingAt: dataFutura,
          },
        },
      ]);
      mockPipelineFindMany.mockResolvedValueOnce([]);
      mockDeadlineFindFirst.mockResolvedValue(null);
      mockDeadlineCreate.mockResolvedValue({ id: 'created-id' });

      await controller.sincronizarMonitorados(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.payload).toMatchObject({
        success: true,
        data: {
          criados: 2,
          ignorados: 0,
          totalAnalisados: 1,
        },
      });
      expect(mockDeadlineCreate).toHaveBeenCalledTimes(2);
    });
  });

  describe('Alertas do PCA (ativação, reativação idempotente, desativação e erro sem empresa)', () => {
    const tenantId = '33333333-3333-3333-3333-333333333333';

    test('criar (POST /prazos) aceita tipo PCA_FUTURA_CONTRATACAO sem retornar INVALID_DEADLINE_TYPE', async () => {
      const isoDate = '2027-02-15T12:00:00.000Z';
      const req: any = {
        user: { id: userId, tenantId },
        companyId,
        body: {
          title: 'PCA 2027 — Prefeitura Teste',
          type: 'PCA_FUTURA_CONTRATACAO',
          date: isoDate,
          description: 'Aquisição de uniformes profissionais',
        },
      };
      const res = mockResponse();

      mockCompanyFindFirst.mockResolvedValueOnce({ id: companyId, userId, tenantId });
      mockDeadlineCreate.mockResolvedValueOnce({
        id: 'pca-deadline-1',
        companyId,
        title: 'PCA 2027 — Prefeitura Teste',
        type: 'PCA_FUTURA_CONTRATACAO',
        status: 'OPEN',
        dueAt: new Date(isoDate),
        date: new Date(isoDate),
      });

      await controller.criar(req, res);

      expect(res.statusCode).toBe(201);
      expect(res.payload.success).toBe(true);
      expect(res.payload.data.type).toBe('PCA_FUTURA_CONTRATACAO');
    });

    test('ativarAlertaPca retorna 400 COMPANY_REQUIRED quando usuário não possui empresa ativa', async () => {
      const req: any = {
        user: { id: userId, tenantId },
        headers: {},
        body: {
          pcaKey: 'pca:item-uuid-1',
          idPcaPncp: '12345678000199-0-000001/2027',
          title: 'PCA 2027 — Órgão Sem Empresa',
          date: '2027-03-01T12:00:00.000Z',
        },
      };
      const res = mockResponse();

      mockCompanyFindFirst.mockResolvedValueOnce(null);

      await expect(controller.ativarAlertaPca(req, res)).rejects.toMatchObject({
        statusCode: 400,
        code: 'COMPANY_REQUIRED',
      });
      expect(mockDeadlineCreate).not.toHaveBeenCalled();
    });

    test('ativarAlertaPca cria alerta com sucesso e reativa de forma idempotente se já existir (inclusive se CANCELLED)', async () => {
      const isoDate = '2027-04-10T12:00:00.000Z';
      const baseReq: any = {
        user: { id: userId, tenantId },
        companyId,
        headers: { 'x-company-id': companyId },
        body: {
          pcaKey: 'pca:item-uuid-42',
          idPcaPncp: '12345678000199-0-000042/2027',
          itemNumber: 1,
          title: 'PCA 2027 — Secretaria de Educação',
          description: 'Previsão de compra de mobiliário escolar',
          date: isoDate,
          anoPca: 2027,
          orgaoNome: 'Secretaria de Educação',
        },
      };

      // 1ª chamada: criação
      const resCreate = mockResponse();
      mockCompanyFindFirst.mockResolvedValueOnce({ id: companyId, userId, tenantId });
      mockDeadlineFindFirst.mockResolvedValueOnce(null);
      mockDeadlineCreate.mockResolvedValueOnce({
        id: 'pca-alert-42',
        companyId,
        title: 'PCA 2027 — Secretaria de Educação',
        type: 'PCA_FUTURA_CONTRATACAO',
        status: 'OPEN',
        dueAt: new Date(isoDate),
        date: new Date(isoDate),
        source: 'pca_monitor',
        sourceReference: 'pca:item-uuid-42',
        metadata: { pcaKey: 'pca:item-uuid-42', idPcaPncp: '12345678000199-0-000042/2027' },
      });

      await controller.ativarAlertaPca(baseReq, resCreate);
      expect(resCreate.statusCode).toBe(201);
      expect(resCreate.payload.success).toBe(true);
      expect(resCreate.payload.data).toMatchObject({
        id: 'pca-alert-42',
        pcaKey: 'pca:item-uuid-42',
        active: true,
        status: 'OPEN',
      });

      // 2ª chamada: reativação idempotente após cancelamento anterior
      const resReactivate = mockResponse();
      mockCompanyFindFirst.mockResolvedValueOnce({ id: companyId, userId, tenantId });
      mockDeadlineFindFirst.mockResolvedValueOnce({
        id: 'pca-alert-42',
        companyId,
        status: 'CANCELLED',
        source: 'pca_monitor',
        sourceReference: 'pca:item-uuid-42',
      });
      mockDeadlineUpdate.mockResolvedValueOnce({
        id: 'pca-alert-42',
        companyId,
        title: 'PCA 2027 — Secretaria de Educação',
        type: 'PCA_FUTURA_CONTRATACAO',
        status: 'OPEN',
        dueAt: new Date(isoDate),
        date: new Date(isoDate),
        source: 'pca_monitor',
        sourceReference: 'pca:item-uuid-42',
        metadata: { pcaKey: 'pca:item-uuid-42', idPcaPncp: '12345678000199-0-000042/2027' },
      });

      await controller.ativarAlertaPca(baseReq, resReactivate);
      expect(resReactivate.statusCode).toBe(200);
      expect(resReactivate.payload.data).toMatchObject({
        id: 'pca-alert-42',
        pcaKey: 'pca:item-uuid-42',
        active: true,
        status: 'OPEN',
      });
      expect(mockDeadlineCreate).toHaveBeenCalledTimes(1);
      expect(mockDeadlineUpdate).toHaveBeenCalledTimes(1);
    });

    test('desativarAlertaPca atualiza status para CANCELLED e listarAlertasPca retorna apenas ativos', async () => {
      const reqDeactivate: any = {
        user: { id: userId, tenantId },
        companyId,
        headers: { 'x-company-id': companyId },
        body: {
          pcaKey: 'pca:item-uuid-42',
        },
      };
      const resDeactivate = mockResponse();

      mockCompanyFindFirst.mockResolvedValueOnce({ id: companyId, userId, tenantId });
      mockDeadlineFindFirst.mockResolvedValueOnce({
        id: 'pca-alert-42',
        companyId,
        source: 'pca_monitor',
        sourceReference: 'pca:item-uuid-42',
        status: 'OPEN',
      });
      mockDeadlineUpdate.mockResolvedValueOnce({
        id: 'pca-alert-42',
        companyId,
        title: 'PCA 2027 — Secretaria de Educação',
        type: 'PCA_FUTURA_CONTRATACAO',
        status: 'CANCELLED',
        source: 'pca_monitor',
        sourceReference: 'pca:item-uuid-42',
        metadata: { pcaKey: 'pca:item-uuid-42' },
      });

      await controller.desativarAlertaPca(reqDeactivate, resDeactivate);
      expect(resDeactivate.statusCode).toBe(200);
      expect(resDeactivate.payload).toMatchObject({
        success: true,
        data: {
          id: 'pca-alert-42',
          pcaKey: 'pca:item-uuid-42',
          status: 'CANCELLED',
          active: false,
        },
      });

      const reqList: any = {
        user: { id: userId, tenantId },
        companyId,
        headers: { 'x-company-id': companyId },
        query: {},
      };
      const resList = mockResponse();
      mockCompanyFindFirst.mockResolvedValueOnce({ id: companyId, userId, tenantId });
      mockDeadlineFindMany.mockResolvedValueOnce([
        {
          id: 'pca-alert-99',
          companyId,
          title: 'PCA 2027 — Ativo',
          type: 'PCA_FUTURA_CONTRATACAO',
          status: 'OPEN',
          source: 'pca_monitor',
          sourceReference: 'pca:item-uuid-99',
          metadata: { pcaKey: 'pca:item-uuid-99' },
        },
      ]);

      await controller.listarAlertasPca(reqList, resList);
      expect(resList.statusCode).toBe(200);
      expect(resList.payload.data).toHaveLength(1);
      expect(resList.payload.data[0]).toMatchObject({
        pcaKey: 'pca:item-uuid-99',
        active: true,
      });
    });
  });

  it('ativarAlertaPca aceita anoPca e valorEstimado nulos sem falhar na coercao Zod', async () => {
    const controller = new PrazosController();
    const { prisma } = require('../database/prisma');
    (prisma.company.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'comp-1', userId: 'user-1' });
    (prisma.deadline.findFirst as jest.Mock).mockResolvedValueOnce(null);
    (prisma.deadline.create as jest.Mock).mockResolvedValueOnce({
      id: 'dl-pca-null',
      companyId: 'comp-1',
      title: 'PCA — Órgão Público',
      description: 'Teste PCA com campos nulos',
      dueAt: new Date('2027-02-01T12:00:00.000Z'),
      date: new Date('2027-02-01T12:00:00.000Z'),
      status: 'OPEN',
      type: 'PCA_FUTURA_CONTRATACAO',
      source: 'pca_monitor',
      sourceReference: 'pca-null-1',
      metadata: { subtype: 'PCA_FUTURA_CONTRATACAO', pcaKey: 'pca-null-1', idPcaPncp: 'pca-null-1' },
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const req: any = {
      user: { id: 'user-1' },
      body: {
        pcaKey: 'pca-null-1',
        idPcaPncp: 'pca-null-1',
        itemNumber: null,
        title: 'PCA — Órgão Público',
        description: 'Teste PCA com campos nulos',
        date: '2027-02-01T12:00:00.000Z',
        dueAt: '2027-02-01T12:00:00.000Z',
        companyId: 'comp-1',
        anoPca: null,
        orgaoNome: null,
        uf: null,
        categoria: null,
        valorEstimado: null,
      },
    };
    const res: any = { statusCode: 200, status(code: number) { this.statusCode = code; return this; }, json(data: any) { this.body = data; return this; } };
    await controller.ativarAlertaPca(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body?.success).toBe(true);
  });
});

