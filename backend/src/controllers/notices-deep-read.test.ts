jest.mock('../database/prisma', () => ({
  prisma: {
    procurementNotice: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    documentChunk: {
      findMany: jest.fn(),
    },
    company: {
      findFirst: jest.fn(),
    },
    document: {
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../services/pncp-parser.service', () => ({
  preencherTextoEditalAutomaticamente: jest.fn(),
  obterBufferArquivoOficial: jest.fn(),
  obterTextoEAnexosOficiais: jest.fn(),
}));

import { prisma } from '../database/prisma';
import { preencherTextoEditalAutomaticamente } from '../services/pncp-parser.service';
import { EditalDeepAnalyzerService } from '../services/edital-deep-analyzer.service';
import { NoticesController } from './notices.controller';

const TERMOS_PROIBIDOS_USUARIO = /\b(chunks|ocr|timeout|api|fallback|payload|token|regex|stack|json)\b/i;

function createMockRes() {
  const res: any = {};
  res.statusCode = 200;
  res.body = null;
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((data: any) => {
    res.body = data;
    return res;
  });
  return res;
}

describe('NoticesController.deepRead e Auditoria Investigativa de Anexos', () => {
  const controller = new NoticesController();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('retorna imediatamente do banco quando deepReadStatus === DONE e fichaVersion >= 6', async () => {
    const fichaSalva = {
      explicacaoProfessor: { resumoExecutivo: 'Resumo pronto' },
      auditoria: { status: 'CONFORME', mensagem: 'Edital auditado por completo.', totalVicios: 0, apontamentos: [] },
    };

    (prisma.procurementNotice.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'notice-done-1',
      metadata: {
        deepReadStatus: 'DONE',
        fichaVersion: 7,
        parserVersion: 6,
        extractedSpecsJson: fichaSalva,
      },
    });

    const req: any = { params: { id: 'notice-done-1' }, query: {}, body: {} };
    const res = createMockRes();

    await controller.deepRead(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('COMPLETO');
    expect(res.body.data.statusAprofundamento).toBe('CONCLUIDO');
    expect(res.body.data.specs).toEqual(fichaSalva);
    expect(preencherTextoEditalAutomaticamente).not.toHaveBeenCalled();
    expect(res.body.data.mensagemUsuario).not.toMatch(TERMOS_PROIBIDOS_USUARIO);
  });

  test('responde rapidamente com statusAprofundamento = EM_ANDAMENTO e dispara leitura profunda em segundo plano', async () => {
    (prisma.procurementNotice.findFirst as jest.Mock)
      .mockResolvedValueOnce({
        id: 'notice-fast-1',
        object: 'Aquisição de equipamentos',
        metadata: {},
      })
      .mockResolvedValue({
        id: 'notice-fast-1',
        object: 'Aquisição de equipamentos',
        items: [],
        metadata: {},
      });

    (preencherTextoEditalAutomaticamente as jest.Mock).mockResolvedValue('Texto inicial extraído');
    (prisma.procurementNotice.findUnique as jest.Mock).mockResolvedValue({
      id: 'notice-fast-1',
      object: 'Aquisição de equipamentos',
      items: [],
      metadata: {},
    });
    (prisma.documentChunk.findMany as jest.Mock).mockResolvedValue([
      {
        content:
          '=== ANEXO: Edital.pdf ===\n[Página 1 de Edital.pdf]\nPregão Eletrônico para fornecimento de equipamentos conforme especificações do Termo de Referência e anexos oficiais.',
      },
    ]);
    (prisma.procurementNotice.update as jest.Mock).mockResolvedValue({});

    const req: any = { params: { id: 'notice-fast-1' }, query: {}, body: {} };
    const res = createMockRes();

    await controller.deepRead(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.statusAprofundamento).toBe('EM_ANDAMENTO');
    expect(res.body.data.mensagemUsuario).not.toMatch(TERMOS_PROIBIDOS_USUARIO);
    expect(res.body.data.specs.auditoria.status).not.toBe('CONFORME');
    expect(res.body.data.specs.auditoria.mensagem).not.toMatch(/seguro para disputar/i);
    expect(res.body.data.specs.auditoria.mensagem).not.toMatch(TERMOS_PROIBIDOS_USUARIO);
    expect(preencherTextoEditalAutomaticamente).toHaveBeenCalledWith(
      'notice-fast-1',
      expect.objectContaining({ fastOnly: true, skipVisualOcr: true }),
    );
  });

  test('auditoria investigativa detecta vícios reais no Termo de Referência e na Minuta de Contrato', () => {
    const textoEditalCapa =
      '=== ANEXO: Edital.pdf ===\n[Página 1 de Edital.pdf]\nEDITAL DE PREGÃO ELETRÔNICO Nº 010/2026. Objeto: Aquisição de computadores.';
    const textoTermoReferencia =
      '=== ANEXO: Termo_de_Referencia.pdf ===\n[Página 4 de Termo_de_Referencia.pdf]\n5.2. Para habilitação técnica, exige-se comprovação de vínculo empregatício prévio do responsável técnico mediante CTPS assinada há no mínimo 12 meses antes da publicação do edital.';
    const textoMinuta =
      '=== ANEXO: Minuta_Contrato.pdf ===\n[Página 9 de Minuta_Contrato.pdf]\n8.1. A adjudicação será por lote único e preço global indivisível, englobando equipamentos, mobiliário e licenças de software.';

    const ficha = EditalDeepAnalyzerService.analisarTextoIntegral(
      { object: 'Aquisição de computadores', buyerName: 'Prefeitura Teste' },
      [textoEditalCapa, textoTermoReferencia, textoMinuta],
      [],
      { emAndamento: false },
    );

    expect(ficha.auditoria.status).toBe('IRREGULARIDADE_DETECTADA');
    expect(ficha.auditoria.totalVicios).toBeGreaterThanOrEqual(2);
    expect(ficha.auditoria.apontamentos.some((a) => /vínculo empregatício/i.test(a.titulo))).toBe(true);
    expect(ficha.auditoria.apontamentos.some((a) => /lote único|indivis/i.test(a.titulo))).toBe(true);
    for (const item of ficha.auditoria.apontamentos) {
      expect(item.fundamentoLegal.length).toBeGreaterThan(5);
      expect(item.trechoLiteral.length).toBeGreaterThan(10);
      expect(item.acaoRecomendada.length).toBeGreaterThan(5);
    }
  });
});
