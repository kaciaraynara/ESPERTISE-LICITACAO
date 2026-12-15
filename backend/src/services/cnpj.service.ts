import { sanitizeProfileKeywordsForCnae } from './cnae-compatibility.service';
import axios from 'axios';
import { prisma } from '../database/prisma';

export interface CnpjPublicoData {
  cnpj: string;
  razao_social: string;
  nome_fantasia: string;
  municipio: string | null;
  uf: string | null;
  cep?: string | null;
  logradouro?: string | null;
  bairro?: string | null;
  porte?: string | null;
  natureza_juridica?: string | null;
  opcao_pelo_simples?: boolean | null;
  opcao_pelo_mei?: boolean | null;
  telefone?: string | null;
  email?: string | null;
  cnae_principal: string | null;
  cnaes_secundarios?: string[];
  qsa?: Array<{
    nome?: string;
    qual?: string;
    pais_origem?: string;
    nome_rep_legal?: string;
    qual_rep_legal?: string;
  }>;
  status: string | null;
}

export function isSociedadeAnonima(razaoSocial?: string | null, naturezaJuridica?: string | null): boolean {
  const razao = String(razaoSocial || '').toUpperCase();
  const nat = String(naturezaJuridica || '').toUpperCase();
  return (
    /(?:^|[\s,])S\.?\/?A\.?(?:$|[\s,.])/.test(razao) ||
    /SOCIEDADE\s+AN[OÔ]NIMA/.test(razao) ||
    /204-?6|205-?4|SOCIEDADE\s+AN[OÔ]NIMA/.test(nat)
  );
}

export function inferirPorteERegimeReceita(params: {
  razaoSocial?: string | null;
  naturezaJuridica?: string | null;
  porte?: string | null;
  opcaoSimples?: boolean | null;
  opcaoMei?: boolean | null;
  regimeAtual?: string | null;
}): { porte: string | null; regimeTributario: string } {
  const sa = isSociedadeAnonima(params.razaoSocial, params.naturezaJuridica);
  const porteRaw = String(params.porte || '').trim().toUpperCase();
  const regimeAtual = String(params.regimeAtual || '').trim().toUpperCase();

  if (sa) {
    return {
      porte: porteRaw || 'DEMAIS',
      regimeTributario: regimeAtual === 'LUCRO_PRESUMIDO' || regimeAtual === 'LUCRO_REAL'
        ? regimeAtual
        : 'LUCRO_REAL',
    };
  }

  if (params.opcaoMei === true || porteRaw === 'MEI') {
    return { porte: 'MEI', regimeTributario: regimeAtual || 'MEI' };
  }

  if (params.opcaoSimples === true) {
    return { porte: porteRaw || 'ME', regimeTributario: regimeAtual || 'SIMPLES_NACIONAL' };
  }

  if (params.opcaoSimples === false || /DEMAIS|GRANDE|MEDIO|MÉDIO/.test(porteRaw)) {
    return {
      porte: porteRaw || 'DEMAIS',
      regimeTributario:
        regimeAtual && regimeAtual !== 'SIMPLES_NACIONAL'
          ? regimeAtual
          : 'LUCRO_PRESUMIDO',
    };
  }

  return {
    porte: porteRaw || null,
    regimeTributario: regimeAtual || 'SIMPLES_NACIONAL',
  };
}

const memoryCnpjCache = new Map<string, { data: CnpjPublicoData; expiresAt: number }>();
const pendingCnpjLookups = new Map<string, Promise<CnpjPublicoData>>();
const MEMORY_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const DB_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

export function normalizarCnpj(value: string) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function getBrasilApiBaseUrl() {
  return (process.env.BRASILAPI_URL || 'https://brasilapi.com.br').replace(/\/+$/, '');
}

export async function consultarCnpjOficial(cnpj: string): Promise<CnpjPublicoData> {
  const cnpjLimpo = normalizarCnpj(cnpj);

  if (cnpjLimpo.length !== 14) {
    throw new Error('CNPJ_INVALIDO');
  }

  const pending = pendingCnpjLookups.get(cnpjLimpo);
  if (pending) {
    return pending;
  }

  const lookup = consultarCnpjSemCoalescencia(cnpjLimpo);
  pendingCnpjLookups.set(cnpjLimpo, lookup);
  try {
    return await lookup;
  } finally {
    if (pendingCnpjLookups.get(cnpjLimpo) === lookup) {
      pendingCnpjLookups.delete(cnpjLimpo);
    }
  }
}

async function consultarCnpjSemCoalescencia(cnpjLimpo: string): Promise<CnpjPublicoData> {
  // 1. Cache em memória de alta velocidade
  const cachedMem = memoryCnpjCache.get(cnpjLimpo);
  if (cachedMem && cachedMem.expiresAt > Date.now()) {
    return cachedMem.data;
  }

  // 2. Cache persistente na tabela PublicCompany (data_companies)
  const dedupeKey = `cnpj:${cnpjLimpo}`;
  try {
    const dbCached = await prisma.publicCompany.findFirst({
      where: {
        OR: [{ dedupeKey }, { cnpj: cnpjLimpo }],
      },
      orderBy: { updatedAt: 'desc' },
    });
    if (
      dbCached &&
      dbCached.legalName &&
      Date.now() - dbCached.updatedAt.getTime() < DB_CACHE_TTL_MS
    ) {
      let cachedSecundarios: string[] | undefined;
      if (dbCached.metadata && typeof dbCached.metadata === 'object') {
        const meta: any = dbCached.metadata;
        if (Array.isArray(meta.cnaes_secundarios)) {
          cachedSecundarios = meta.cnaes_secundarios.map((c: any) =>
            typeof c === 'object' ? `${c.codigo || ''} - ${c.descricao || ''}`.trim() : String(c)
          );
        } else if (Array.isArray(meta.atividades_secundarias)) {
          cachedSecundarios = meta.atividades_secundarias.map((c: any) =>
            typeof c === 'object' ? `${c.code || ''} - ${c.text || ''}`.trim() : String(c)
          );
        }
      }

      const mapped: CnpjPublicoData = {
        cnpj: cnpjLimpo,
        razao_social: dbCached.legalName,
        nome_fantasia: dbCached.tradeName || dbCached.legalName,
        municipio: dbCached.municipality || null,
        uf: dbCached.uf || null,
        cnae_principal: dbCached.mainCnae || null,
        cnaes_secundarios: cachedSecundarios,
        qsa: Array.isArray(dbCached.partners) ? (dbCached.partners as any) : undefined,
        status: dbCached.status || null,
      };
      memoryCnpjCache.set(cnpjLimpo, {
        data: mapped,
        expiresAt: Date.now() + MEMORY_CACHE_TTL_MS,
      });
      return mapped;
    }
  } catch (error) {
    console.warn('[CNPJ_CACHE_READ_FAILED] Não foi possível consultar o cache persistente.', error);
  }

  // 3. Provedores externos resilientes com fallback em cascata
  let result: CnpjPublicoData | null = null;
  let rawMetadata: any = null;

  // Tentativa 1: BrasilAPI
  try {
    const response = await axios.get(`${getBrasilApiBaseUrl()}/api/cnpj/v1/${cnpjLimpo}`, {
      timeout: 6000,
    });
    const data = response.data;
    if (data?.razao_social) {
      rawMetadata = data;
      const cnaesSecundarios = Array.isArray(data.cnaes_secundarios)
        ? data.cnaes_secundarios.map((c: any) => `${c.codigo || ''} - ${c.descricao || ''}`.trim())
        : [];
      const qsa = Array.isArray(data.qsa)
        ? data.qsa.map((s: any) => ({
            nome: s.nome_socio || s.nome,
            qual: s.qualificacao_socio || String(s.codigo_qualificacao_socio || ''),
            nome_rep_legal: s.nome_representante || undefined,
            qual_rep_legal: s.codigo_qualificacao_representante_legal ? String(s.codigo_qualificacao_representante_legal) : undefined,
          }))
        : [];

      result = {
        cnpj: cnpjLimpo,
        razao_social: data.razao_social,
        nome_fantasia: data.nome_fantasia || data.razao_social,
        municipio: data.municipio || null,
        uf: data.uf || null,
        cep: data.cep ? String(data.cep).replace(/\D/g, '') : null,
        logradouro: [data.descricao_tipo_de_logradouro, data.logradouro, data.numero].filter(Boolean).join(' ').trim() || null,
        bairro: data.bairro || null,
        porte: data.porte || data.descricao_porte || null,
        natureza_juridica: data.natureza_juridica || null,
        opcao_pelo_simples: typeof data.opcao_pelo_simples === 'boolean' ? data.opcao_pelo_simples : null,
        opcao_pelo_mei: typeof data.opcao_pelo_mei === 'boolean' ? data.opcao_pelo_mei : null,
        telefone: data.ddd_telefone_1 || null,
        email: data.email || null,
        cnae_principal:
          data.cnae_fiscal && data.cnae_fiscal_descricao
            ? `${data.cnae_fiscal} - ${data.cnae_fiscal_descricao}`
            : null,
        cnaes_secundarios: cnaesSecundarios,
        qsa,
        status: data.descricao_situacao_cadastral || null,
      };
    }
  } catch (err: any) {
    console.warn(`[CNPJ] BrasilAPI indisponível ou rate-limited (${err.response?.status || err.message}). Tentando MinhaReceita.`);
  }

  // Tentativa 2: Minha Receita
  if (!result) {
    try {
      const response = await axios.get(`https://minhareceita.org/${cnpjLimpo}`, {
        timeout: 6000,
      });
      const data = response.data;
      if (data?.razao_social) {
        rawMetadata = data;
        const cnaesSecundarios = Array.isArray(data.cnaes_secundarios)
          ? data.cnaes_secundarios.map((c: any) => `${c.codigo || ''} - ${c.descricao || ''}`.trim())
          : [];
        const qsa = Array.isArray(data.qsa)
          ? data.qsa.map((s: any) => ({
              nome: s.nome_socio || s.nome,
              qual: s.qualificacao_socio || String(s.codigo_qualificacao_socio || ''),
              nome_rep_legal: s.nome_representante || undefined,
              qual_rep_legal: s.codigo_qualificacao_representante_legal ? String(s.codigo_qualificacao_representante_legal) : undefined,
            }))
          : [];

        result = {
          cnpj: cnpjLimpo,
          razao_social: data.razao_social,
          nome_fantasia: data.nome_fantasia || data.razao_social,
          municipio: data.municipio || null,
          uf: data.uf || null,
          cep: data.cep ? String(data.cep).replace(/\D/g, '') : null,
          logradouro: [data.descricao_tipo_de_logradouro, data.logradouro, data.numero].filter(Boolean).join(' ').trim() || null,
          bairro: data.bairro || null,
          porte: data.porte || data.descricao_porte || null,
          natureza_juridica: data.natureza_juridica || null,
          opcao_pelo_simples: typeof data.opcao_pelo_simples === 'boolean' ? data.opcao_pelo_simples : null,
          opcao_pelo_mei: typeof data.opcao_pelo_mei === 'boolean' ? data.opcao_pelo_mei : null,
          telefone: data.ddd_telefone_1 || null,
          email: data.email || null,
          cnae_principal: data.cnae_fiscal
            ? `${data.cnae_fiscal} - ${data.cnae_fiscal_descricao || ''}`
            : null,
          cnaes_secundarios: cnaesSecundarios,
          qsa,
          status: data.descricao_situacao_cadastral || null,
        };
      }
    } catch (err: any) {
      console.warn(`[CNPJ] MinhaReceita indisponível (${err.response?.status || err.message}). Tentando ReceitaWS.`);
    }
  }

  // Tentativa 3: ReceitaWS
  if (!result) {
    try {
      const response = await axios.get(`https://receitaws.com.br/v1/cnpj/${cnpjLimpo}`, {
        timeout: 6000,
      });
      const data = response.data;
      if (data?.nome && data.status !== 'ERROR') {
        rawMetadata = data;
        const cnaesSecundarios = Array.isArray(data.atividades_secundarias)
          ? data.atividades_secundarias.map((c: any) => `${c.code || ''} - ${c.text || ''}`.trim())
          : [];
        const qsa = Array.isArray(data.qsa)
          ? data.qsa.map((s: any) => ({
              nome: s.nome,
              qual: s.qual,
              nome_rep_legal: s.nome_rep_legal || undefined,
              qual_rep_legal: s.qual_rep_legal || undefined,
            }))
          : [];

        const cnaeCod = data.atividade_principal?.[0]?.code ? String(data.atividade_principal[0].code).replace(/\D/g, '') : '';
        const cnaeTxt = data.atividade_principal?.[0]?.text || '';
        result = {
          cnpj: cnpjLimpo,
          razao_social: data.nome,
          nome_fantasia: data.fantasia || data.nome,
          municipio: data.municipio || null,
          uf: data.uf || null,
          cep: data.cep ? String(data.cep).replace(/\D/g, '') : null,
          logradouro: [data.logradouro, data.numero].filter(Boolean).join(', ').trim() || null,
          bairro: data.bairro || null,
          porte: data.porte || null,
          natureza_juridica: data.natureza_juridica || null,
          opcao_pelo_simples: typeof data.simples?.optante === 'boolean' ? data.simples.optante : null,
          opcao_pelo_mei: typeof data.simei?.optante === 'boolean' ? data.simei.optante : null,
          telefone: data.telefone || null,
          email: data.email || null,
          cnae_principal: cnaeCod && cnaeTxt ? `${cnaeCod} - ${cnaeTxt}` : (cnaeTxt || null),
          cnaes_secundarios: cnaesSecundarios,
          qsa,
          status: data.situacao || null,
        };
      }
    } catch (err: any) {
      console.warn(`[CNPJ] ReceitaWS indisponível (${err.response?.status || err.message}).`);
    }
  }

  if (!result) {
    throw new Error('CNPJ_CONSULTA_FALHOU');
  }

  memoryCnpjCache.set(cnpjLimpo, {
    data: result,
    expiresAt: Date.now() + MEMORY_CACHE_TTL_MS,
  });

  // Persiste de forma assíncrona no cache de empresas públicas
  if (result.razao_social) {
    prisma.publicCompany
      .upsert({
        where: { dedupeKey },
        create: {
          source: 'public_api',
          cnpj: cnpjLimpo,
          dedupeKey,
          legalName: result.razao_social,
          tradeName: result.nome_fantasia,
          status: result.status,
          mainCnae: result.cnae_principal,
          municipality: result.municipio,
          uf: result.uf,
          partners: Array.isArray(rawMetadata?.qsa) ? rawMetadata.qsa : undefined,
          metadata: rawMetadata || {},
          lastSyncedAt: new Date(),
        },
        update: {
          legalName: result.razao_social,
          tradeName: result.nome_fantasia,
          status: result.status,
          mainCnae: result.cnae_principal,
          municipality: result.municipio,
          uf: result.uf,
          partners: Array.isArray(rawMetadata?.qsa) ? rawMetadata.qsa : undefined,
          metadata: rawMetadata || {},
          lastSyncedAt: new Date(),
        },
      })
      .catch((error) => {
        console.error('[CNPJ_CACHE_WRITE_FAILED] Não foi possível atualizar o cache persistente.', error);
      });
  }

  return result;
}

/**
 * Sincroniza dados cadastrais reais (Razão Social, Nome Fantasia, CNAE Principal,
 * CNAEs Secundários -> nicho, Município, UF -> regioes) da empresa cadastrada no banco.
 */
export async function sincronizarEmpresaComDadosReceita(companyId: string, tenantId?: string) {
  try {
    const company = await prisma.company.findFirst({
      where: {
        id: companyId,
        ...(tenantId ? { tenantId } : {}),
      },
    });

    if (!company || !company.cnpj) return null;

    const official = await consultarCnpjOficial(company.cnpj);
    const nichoAtual = Array.isArray(company.nicho) ? company.nicho : [];
    const novosNichos = Array.isArray(official.cnaes_secundarios) ? official.cnaes_secundarios : [];
    const nichoCombinado = Array.from(new Set([...nichoAtual, ...novosNichos]));

    const regioesAtuais = Array.isArray(company.regioes) ? company.regioes : [];
    const ufOficial = official.uf ? official.uf.slice(0, 2).toUpperCase() : null;
    const regioesCombinadas = ufOficial && !regioesAtuais.includes(ufOficial)
      ? [...regioesAtuais, ufOficial]
      : regioesAtuais;

    const palavrasAtuais = Array.isArray(company.palavrasChave) ? company.palavrasChave : [];
    const novasPalavras: string[] = [];
    if (official.cnae_principal) {
      const cnaeText = official.cnae_principal.split('-').slice(1).join(' ').trim();
      if (cnaeText && !palavrasAtuais.includes(cnaeText)) {
        novasPalavras.push(cnaeText);
      }
    }
    const palavrasCombinadas = sanitizeProfileKeywordsForCnae(
      official.cnae_principal || company.cnaePrincipal,
      nichoCombinado,
      Array.from(new Set([...palavrasAtuais, ...novasPalavras])),
    );

    const inferido = inferirPorteERegimeReceita({
      razaoSocial: official.razao_social || company.razaoSocial,
      naturezaJuridica: official.natureza_juridica,
      porte: company.porte || official.porte,
      opcaoSimples: official.opcao_pelo_simples,
      opcaoMei: official.opcao_pelo_mei,
      regimeAtual: company.regimeTributario,
    });

    const updated = await prisma.company.update({
      where: { id: company.id },
      data: {
        razaoSocial: official.razao_social || company.razaoSocial,
        nomeFantasia: official.nome_fantasia || company.nomeFantasia,
        cnaePrincipal: official.cnae_principal || company.cnaePrincipal,
        municipio: official.municipio || company.municipio,
        uf: ufOficial || company.uf,
        cep: company.cep || official.cep || null,
        logradouro: company.logradouro || official.logradouro || null,
        bairro: company.bairro || official.bairro || null,
        porte: company.porte || inferido.porte,
        regimeTributario: inferido.regimeTributario,
        status: official.status || company.status,
        nicho: nichoCombinado,
        regioes: regioesCombinadas,
        palavrasChave: palavrasCombinadas,
      },
    });

    return {
      ...updated,
      qsa: official.qsa || [],
      cnaesSecundarios: official.cnaes_secundarios || [],
    };
  } catch (error) {
    console.warn(`[CNPJ_SYNC] Falha ao sincronizar dados cadastrais da empresa ${companyId}:`, error);
    return null;
  }
}
