jest.mock('../database/prisma', () => ({
  prisma: {
    company: { findFirst: jest.fn() },
    document: { findMany: jest.fn() },
    companyCertificate: { findMany: jest.fn().mockResolvedValue([]) },
  },
}));

import { prisma } from '../database/prisma';
import { cruzarEditalComEmpresa } from './edital-company-matcher.service';

describe('edital-company-matcher.service — Estratégia Prática por Empresa Ativa', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('ME/EPP recebe benefícios LC 123/2006 e alertas reais de caução, atestado e planilha de custos', async () => {
    (prisma.company.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'comp-me',
      razaoSocial: 'Tech Soluções ME',
      porte: 'ME',
      cnaePrincipal: '4751-2/01 - Comércio especializado de equipamentos de informática',
      palavrasChave: ['informática', 'computadores'],
      nicho: ['tecnologia'],
      uf: 'SP',
    });

    (prisma.document.findMany as jest.Mock).mockResolvedValueOnce([
      { nome: 'Contrato Social', tipo: 'contrato social', status: 'valido', validade: null },
      { nome: 'CND Federal', tipo: 'federal', status: 'valido', validade: '2027-12-31' },
    ]);

    const fichaMock: any = {
      possuiArquivosReaisLidos: true,
      secoes: {
        objetoContratacao: { oQueOrgaoQuer: 'Aquisição de computadores', itensDetalhados: [] },
        beneficioMeEpp: { exclusivoOuCotaMeEpp: true, detalhes: 'Cota reservada 25%' },
        documentosExigidosHabilitacao: {
          balancoPatrimonial: 'Exigido balanço patrimonial do último exercício.',
          atestadoTecnico: 'Exigido atestado de capacidade técnica com quantitativo mínimo de 50%.',
        },
        financeiroEContrato: {
          garantiaContratual: 'Exige garantia de proposta (caução) de 1% na forma do Art. 58.',
          condicoesPagamento: '30 dias após atesto.',
          vigenciaContrato: '12 meses.',
        },
      },
      explicacaoProfessor: {
        bloco4GarantiasECustosOcultos: {
          resumoDidatico: 'Exige apresentação de planilha de custos e formação de BDI.',
        },
      },
      auditoria: {
        status: 'IRREGULARIDADE_DETECTADA',
        totalVicios: 1,
        apontamentos: [
          {
            titulo: 'Exigência de vínculo empregatício prévio',
            fundamentoLegal: 'Art. 67, § 1º da Lei 14.133/2021 e Súmula 272 TCU',
            acaoRecomendada: 'Impugnação',
          },
        ],
      },
    };

    const res = await cruzarEditalComEmpresa(
      {
        id: 'notice-1',
        object: 'Aquisição de computadores e equipamentos de informática',
        modality: 'Pregão Eletrônico',
        estimatedValue: 75000,
      },
      fichaMock,
      'comp-me',
    );

    expect(res).not.toBeNull();
    expect(res?.estrategiaPratica.beneficiosLc123.some((b) => /80\.000|exclusividade/i.test(b))).toBe(true);
    expect(res?.estrategiaPratica.beneficiosLc123.some((b) => /empate ficto/i.test(b))).toBe(true);
    expect(res?.estrategiaPratica.impactosCaixaEHabilitacao.some((i) => /cau[çc][ãa]o|garantia/i.test(i))).toBe(true);
    expect(res?.estrategiaPratica.impactosCaixaEHabilitacao.some((i) => /atestado/i.test(i))).toBe(true);
    expect(res?.estrategiaPratica.impactosCaixaEHabilitacao.some((i) => /planilha|bdi/i.test(i))).toBe(true);
    expect(res?.estrategiaPratica.oportunidadesImpugnacao).toHaveLength(1);
  });

  test('Empresa de porte Demais recebe alerta sobre lotes exclusivos/cota ME/EPP', async () => {
    (prisma.company.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'comp-demais',
      razaoSocial: 'Corporação Brasil S.A.',
      porte: 'Demais',
      cnaePrincipal: '4751-2/01 - Informática',
      palavrasChave: ['informática'],
      nicho: ['tecnologia'],
      uf: 'RJ',
    });
    (prisma.document.findMany as jest.Mock).mockResolvedValueOnce([]);

    const fichaMock: any = {
      possuiArquivosReaisLidos: true,
      secoes: {
        beneficioMeEpp: { exclusivoOuCotaMeEpp: true },
        documentosExigidosHabilitacao: { balancoPatrimonial: 'Dispensado', atestadoTecnico: 'Não exigido' },
      },
      auditoria: { status: 'CONFORME', totalVicios: 0, apontamentos: [] },
    };

    const res = await cruzarEditalComEmpresa(
      { id: 'notice-2', object: 'Aquisição de equipamentos de informática', estimatedValue: 200000 },
      fichaMock,
      'comp-demais',
    );

    expect(res?.beneficioMeEppAplicavel).toBe(false);
    expect(res?.estrategiaPratica.beneficiosLc123[0]).toMatch(/cota reservada|ampla concorrência/i);
  });
});
