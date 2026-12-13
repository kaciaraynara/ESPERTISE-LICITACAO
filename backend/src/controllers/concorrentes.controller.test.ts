jest.mock('../services/concorrentes.service', () => ({
  ConcorrentesService: jest.fn().mockImplementation(() => ({
    gerarDossie: jest.fn().mockResolvedValue({
      cnpj: '11222333000181',
      periodo: { dataInicial: '20250101', dataFinal: '20260101' },
      valorTotalVencido: 120000,
      estatisticas: { totalContratos: 1, valorTotalContratado: 120000, ticketMedio: 120000 },
      historico: [{
        id: 'pncp-1', fonte: 'pncp', numeroContrato: '01/2026', numeroControlePncp: '00000000000100-1-000001/2026',
        objeto: 'Fornecimento de materiais', orgao: 'Prefeitura Teste', cnpjOrgao: '00000000000100',
        modalidade: 'Pregão Eletrônico', categoria: null, valor: 120000,
        dataAssinatura: '2026-01-10', dataPublicacao: '2026-01-10', vigenciaInicio: null, vigenciaFim: null,
      }],
      contratos: [], fontes: [], geradoEm: new Date().toISOString(),
    }),
  })),
  extrairCnpjsDeTextoAta: jest.fn().mockReturnValue([]),
  validarCnpjDigitos: jest.fn().mockReturnValue(true),
}));

jest.mock('../services/intelligence.service', () => ({
  consultarComprasGovPrecoCatmat: jest.fn().mockResolvedValue({
    consultado: false,
    amostras: 0,
    precoMedio: null,
    menorPreco: null,
    maiorPreco: null,
  }),
  descobrirConcorrentesPorCnae: jest.fn().mockResolvedValue([]),
  descobrirVencedoresPorOrgao: jest.fn().mockResolvedValue([]),
  investigarMercadoPorOrgaoOuObjeto: jest.fn().mockResolvedValue({}),
}));

jest.mock('../database/prisma', () => ({
  prisma: {
    company: { findMany: jest.fn().mockResolvedValue([]) },
    biddingPipeline: { findFirst: jest.fn().mockResolvedValue(null) },
    biddingHistory: { groupBy: jest.fn().mockResolvedValue([]) },
  },
}));

import { ConcorrentesController } from './concorrentes.controller';

function makeRes() {
  const res: any = { statusCode: 200, body: null };
  res.status = (code: number) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data: any) => {
    res.body = data;
    return res;
  };
  return res;
}

describe('ConcorrentesController.integridade', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  test('nao gera falso positivo quando TCU retorna NADA_CONSTA e usa fallback MinhaReceita', async () => {
    global.fetch = jest.fn(async (url: any) => {
      const u = String(url);
      if (u.includes('brasilapi.com.br')) {
        return { ok: false, status: 429, json: async () => ({}) } as any;
      }
      if (u.includes('minhareceita.org/11222333000181')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            razao_social: 'EMPRESA ALFA LTDA',
            descricao_situacao_cadastral: 'ATIVA',
            logradouro: 'RUA DAS FLORES',
            numero: '100',
            municipio: 'FORTALEZA',
            uf: 'CE',
            cep: '60000000',
            qsa: [{ nome_socio: 'JOAO SILVA', qualificacao_socio: 'Sócio-Administrador' }],
          }),
        } as any;
      }
      if (u.includes('minhareceita.org/22333444000155')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            razao_social: 'EMPRESA BETA LTDA',
            descricao_situacao_cadastral: 'ATIVA',
            logradouro: 'AV CENTRAL',
            numero: '200',
            municipio: 'SOBRAL',
            uf: 'CE',
            cep: '62000000',
            qsa: [{ nome_socio: 'MARIA OLIVEIRA', qualificacao_socio: 'Sócia' }],
          }),
        } as any;
      }
      if (u.includes('certidoes-apf.apps.tcu.gov.br')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            certidoes: [
              { emissor: 'TCU', tipo: 'Inidôneos', situacao: 'NADA_CONSTA' },
              { emissor: 'CNJ', tipo: 'CNIA', situacao: 'NADA_CONSTA' },
              { emissor: 'Portal da Transparência', tipo: 'CEIS', situacao: 'NADA_CONSTA' },
              { emissor: 'Portal da Transparência', tipo: 'CNEP', situacao: 'NADA_CONSTA' },
            ],
          }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as any;

    const controller = new ConcorrentesController();
    const res = makeRes();
    await controller.integridade({ body: { cnpjs: ['11222333000181', '22333444000155'] } }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.empresas[0].tcuAlerta).toBe(false);
    expect(res.body.data.empresas[0].tcuStatus).toContain('Nada consta');
    expect(res.body.data.empresas[0].razaoSocial).toBe('EMPRESA ALFA LTDA');
    expect(res.body.data.indicios).toHaveLength(0);
    expect(res.body.data.indiceRisco).toBe(0);
    expect(res.body.data.nivelRisco).toBe('Baixo');
  });

  test('detecta ocorrencia real no TCU e parentesco sem erro de runtime', async () => {
    global.fetch = jest.fn(async (url: any) => {
      const u = String(url);
      if (u.includes('brasilapi.com.br/api/cnpj/v1/11222333000181')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            razao_social: 'ALFA CONSTRUCOES LTDA',
            descricao_situacao_cadastral: 'ATIVA',
            qsa: [{ nome_socio: 'CARLOS PEREIRA', qualificacao_socio: 'Sócio' }],
          }),
        } as any;
      }
      if (u.includes('brasilapi.com.br/api/cnpj/v1/22333444000155')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            razao_social: 'BETA CONSTRUCOES LTDA',
            descricao_situacao_cadastral: 'ATIVA',
            qsa: [{ nome_socio: 'ANA PEREIRA', qualificacao_socio: 'Sócia' }],
          }),
        } as any;
      }
      if (u.includes('certidoes-apf.apps.tcu.gov.br/api/rest/publico/certidoes/11222333000181')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            certidoes: [
              { emissor: 'TCU', tipo: 'Inidôneos', situacao: 'CONSTA' },
              { emissor: 'CNJ', tipo: 'CNIA', situacao: 'NADA_CONSTA' },
            ],
          }),
        } as any;
      }
      if (u.includes('certidoes-apf.apps.tcu.gov.br')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            certidoes: [{ emissor: 'TCU', tipo: 'Inidôneos', situacao: 'NADA_CONSTA' }],
          }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as any;

    const controller = new ConcorrentesController();
    const res = makeRes();
    await controller.integridade({ body: { cnpjs: ['11222333000181', '22333444000155'] } }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.empresas[0].tcuAlerta).toBe(true);
    expect(res.body.data.empresas[1].tcuAlerta).toBe(false);
    expect(res.body.data.indicios.some((i: any) => i.titulo.includes('sanções'))).toBe(true);
    expect(res.body.data.indiciosOperacionais.some((i: any) => i.tipo === 'PARENTESCO_PROVAVEL')).toBe(true);
  });

  test('extrai titular MEI/EI para cruzamento de parentesco e avalia aderencia de CNAE sem falsos positivos', async () => {
    global.fetch = jest.fn(async (url: any) => {
      const u = String(url);
      if (u.includes('brasilapi.com.br/api/cnpj/v1/11222333000181')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            razao_social: '48.166.661 MARIA SILVA SANTOS',
            descricao_situacao_cadastral: 'ATIVA',
            opcao_pelo_mei: true,
            cnae_fiscal: '4781400',
            cnae_fiscal_descricao: 'Comércio varejista de artigos do vestuário',
            qsa: [],
          }),
        } as any;
      }
      if (u.includes('brasilapi.com.br/api/cnpj/v1/22333444000155')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            razao_social: 'SANTOS CONFECCOES LTDA',
            descricao_situacao_cadastral: 'ATIVA',
            porte: 'ME',
            cnae_fiscal: '4781400',
            cnae_fiscal_descricao: 'Comércio varejista de artigos do vestuário',
            qsa: [{ nome_socio: 'JOAO SANTOS', qualificacao_socio: 'Sócio-Administrador' }],
          }),
        } as any;
      }
      if (u.includes('certidoes-apf.apps.tcu.gov.br')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ certidoes: [{ emissor: 'TCU', situacao: 'NADA_CONSTA' }] }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as any;

    const controller = new ConcorrentesController();
    const res = makeRes();
    await controller.integridade({
      body: {
        cnpjs: ['11222333000181', '22333444000155'],
        objetoEdital: 'Aquisição de uniformes e artigos do vestuário para servidores',
        exclusiveMeEpp: true,
      },
    }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.empresas[0].titularIndividual).toBe('MARIA SILVA SANTOS');
    expect(res.body.data.indiciosOperacionais.some((i: any) => i.tipo === 'PARENTESCO_PROVAVEL')).toBe(true);
    expect(res.body.data.indicios.some((i: any) => i.titulo.includes('Porte incompatível'))).toBe(false);
  });
});
