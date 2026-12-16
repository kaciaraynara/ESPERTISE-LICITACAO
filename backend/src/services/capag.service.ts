interface SiconfiEnte {
  cod_ibge: number;
  ente: string;
  capital: number;
  regiao: string;
  uf: string;
  esfera: string;
  exercicio: number;
  populacao: number;
  cnpj: string;
}

interface ExtratoEntrega {
  exercicio?: number;
  entregavel?: string;
  periodo?: number;
  periodicidade?: string;
  status_relatorio?: string;
  data_status?: string;
  instituicao?: string;
}

export interface ConsultaCapagResultado {
  encontrado: boolean;
  ente: {
    codIbge: string;
    nome: string;
    uf: string;
    regiao: string;
    esfera: 'MUNICIPAL' | 'ESTADUAL' | 'DISTRITAL' | 'FEDERAL' | 'OUTRA';
    populacao: number | null;
    cnpj: string | null;
    exercicio: number | null;
  } | null;
  saudeFiscalSiconfi: {
    exercicioReferencia: number;
    totalEntregas: number;
    relatoriosHomologados: number;
    ultimoEnvioEm: string | null;
    tiposEntregues: string[];
    situacao: 'EM_DIA' | 'PARCIAL' | 'SEM_REGISTRO' | 'INDISPONIVEL';
    resumo: string;
  } | null;
  notaCapagOficial: string | null;
  avisoTransparencia: string;
  linksOficiais: {
    capagPortal: string;
    capagDataset: string;
    siconfiEnte: string | null;
  };
}

let entesCache: { data: SiconfiEnte[]; expiresAt: number } | null = null;
const extratoCache = new Map<string, { data: ConsultaCapagResultado; expiresAt: number }>();

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

function normalizeText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(municipio|prefeitura|municipal|governo|estado|secretaria)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function onlyDigits(value?: string | null): string {
  return String(value || '').replace(/\D/g, '');
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 10_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    return (await resp.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function carregarEntesSiconfi(): Promise<SiconfiEnte[]> {
  if (entesCache && entesCache.expiresAt > Date.now()) {
    return entesCache.data;
  }
  const payload = await fetchJsonWithTimeout<{ items?: SiconfiEnte[] }>(
    'https://apidatalake.tesouro.gov.br/ords/siconfi/tt/entes',
    15_000,
  );
  const items = Array.isArray(payload?.items) ? payload.items : [];
  if (items.length > 0) {
    entesCache = { data: items, expiresAt: Date.now() + TWELVE_HOURS_MS };
  }
  return items;
}

function mapEsfera(esfera?: string): 'MUNICIPAL' | 'ESTADUAL' | 'DISTRITAL' | 'FEDERAL' | 'OUTRA' {
  const e = String(esfera || '').toUpperCase().trim();
  if (e === 'M') return 'MUNICIPAL';
  if (e === 'E') return 'ESTADUAL';
  if (e === 'D') return 'DISTRITAL';
  if (e === 'F') return 'FEDERAL';
  return 'OUTRA';
}

export async function consultarCapagESiconfi(params: {
  cnpj?: string;
  codIbge?: string;
  uf?: string;
  municipio?: string;
}): Promise<ConsultaCapagResultado> {
  const cleanCnpj = onlyDigits(params.cnpj);
  const cleanIbge = onlyDigits(params.codIbge);
  const cleanUf = String(params.uf || '').trim().toUpperCase();
  const cleanMun = normalizeText(params.municipio || '');

  const cacheKey = `${cleanCnpj}|${cleanIbge}|${cleanUf}|${cleanMun}`;
  const cached = extratoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const baseLinks = {
    capagPortal: 'https://www.tesourotransparente.gov.br/temas/estados-e-municipios/capacidade-de-pagamento-capag',
    capagDataset: 'https://www.tesourotransparente.gov.br/ckan/dataset/capag-municipios',
    siconfiEnte: null as string | null,
  };

  let entes: SiconfiEnte[] = [];
  try {
    entes = await carregarEntesSiconfi();
  } catch {
    return {
      encontrado: false,
      ente: null,
      saudeFiscalSiconfi: null,
      notaCapagOficial: null,
      avisoTransparencia:
        'O sistema oficial do Tesouro Nacional (SICONFI) está temporariamente instável. Você pode consultar a nota CAPAG diretamente pelo link oficial.',
      linksOficiais: baseLinks,
    };
  }

  let match: SiconfiEnte | undefined;

  if (cleanCnpj.length === 14) {
    match = entes.find((e) => onlyDigits(e.cnpj) === cleanCnpj);
  }
  if (!match && cleanIbge.length >= 6) {
    match = entes.find((e) => String(e.cod_ibge) === cleanIbge);
  }
  if (!match && cleanMun) {
    match = entes.find((e) => {
      const sameUf = !cleanUf || String(e.uf || '').toUpperCase() === cleanUf;
      if (!sameUf) return false;
      return normalizeText(e.ente) === cleanMun;
    });
    if (!match) {
      match = entes.find((e) => {
        const sameUf = !cleanUf || String(e.uf || '').toUpperCase() === cleanUf;
        if (!sameUf) return false;
        const nomeNorm = normalizeText(e.ente);
        return nomeNorm.includes(cleanMun) || cleanMun.includes(nomeNorm);
      });
    }
  }

  if (!match) {
    return {
      encontrado: false,
      ente: null,
      saudeFiscalSiconfi: null,
      notaCapagOficial: null,
      avisoTransparencia:
        'Ente federativo não localizado na base oficial do Tesouro Nacional (SICONFI). Confira se trata de órgão municipal ou estadual.',
      linksOficiais: baseLinks,
    };
  }

  const codIbgeStr = String(match.cod_ibge);
  const anoAtual = new Date().getFullYear();
  let saudeFiscal: ConsultaCapagResultado['saudeFiscalSiconfi'] = null;

  try {
    const extrato = await fetchJsonWithTimeout<{ items?: ExtratoEntrega[] }>(
      `https://apidatalake.tesouro.gov.br/ords/siconfi/tt/extrato_entregas?id_ente=${encodeURIComponent(codIbgeStr)}&an_referencia=${anoAtual}`,
      10_000,
    );
    const items = Array.isArray(extrato?.items) ? extrato.items : [];
    const homologados = items.filter((it) =>
      String(it.status_relatorio || '').toUpperCase().includes('HO'),
    );
    const tipos = Array.from(
      new Set(items.map((it) => String(it.entregavel || '').trim()).filter(Boolean)),
    );
    const datas = items
      .map((it) => (it.data_status ? new Date(it.data_status) : null))
      .filter((d): d is Date => Boolean(d && !isNaN(d.getTime())))
      .sort((a, b) => b.getTime() - a.getTime());

    let situacao: 'EM_DIA' | 'PARCIAL' | 'SEM_REGISTRO' = 'SEM_REGISTRO';
    let resumo = 'Nenhum relatório fiscal registrado para este exercício até o momento.';

    if (items.length >= 4 && homologados.length >= 2) {
      situacao = 'EM_DIA';
      resumo = `Órgão com entregas fiscais regulares no Tesouro Nacional em ${anoAtual} (${items.length} registro(s), ${homologados.length} homologado(s)).`;
    } else if (items.length > 0) {
      situacao = 'PARCIAL';
      resumo = `Há ${items.length} entrega(s) fiscal(is) registrada(s) no Tesouro Nacional em ${anoAtual}. Recomenda-se conferir o extrato completo.`;
    }

    saudeFiscal = {
      exercicioReferencia: anoAtual,
      totalEntregas: items.length,
      relatoriosHomologados: homologados.length,
      ultimoEnvioEm: datas[0] ? datas[0].toISOString() : null,
      tiposEntregues: tipos,
      situacao,
      resumo,
    };
  } catch {
    saudeFiscal = {
      exercicioReferencia: anoAtual,
      totalEntregas: 0,
      relatoriosHomologados: 0,
      ultimoEnvioEm: null,
      tiposEntregues: [],
      situacao: 'INDISPONIVEL',
      resumo: 'Não foi possível carregar o extrato de entregas fiscais agora.',
    };
  }

  const esfera = mapEsfera(match.esfera);
  const resultado: ConsultaCapagResultado = {
    encontrado: true,
    ente: {
      codIbge: codIbgeStr,
      nome: match.ente,
      uf: match.uf,
      regiao: match.regiao,
      esfera,
      populacao: Number.isFinite(Number(match.populacao)) ? Number(match.populacao) : null,
      cnpj: match.cnpj || null,
      exercicio: Number.isFinite(Number(match.exercicio)) ? Number(match.exercicio) : null,
    },
    saudeFiscalSiconfi: saudeFiscal,
    notaCapagOficial: null,
    avisoTransparencia:
      'Os dados de entregas fiscais vêm diretamente da API oficial do Tesouro Nacional (SICONFI). Para consultar a letra oficial da nota CAPAG (A, B, C ou D), acesse o portal do Tesouro Transparente no link oficial abaixo.',
    linksOficiais: {
      capagPortal: 'https://www.tesourotransparente.gov.br/temas/estados-e-municipios/capacidade-de-pagamento-capag',
      capagDataset:
        esfera === 'ESTADUAL'
          ? 'https://www.tesourotransparente.gov.br/ckan/dataset/capag-estados'
          : 'https://www.tesourotransparente.gov.br/ckan/dataset/capag-municipios',
      siconfiEnte: `https://siconfi.tesouro.gov.br/siconfi/pages/public/consulta_finbra/finbra_list.jsf`,
    },
  };

  extratoCache.set(cacheKey, { data: resultado, expiresAt: Date.now() + ONE_HOUR_MS });
  return resultado;
}
