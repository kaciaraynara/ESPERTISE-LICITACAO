import { prisma } from '../database/prisma';

function extractTransparenciaToken(raw?: string): string {
  const t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('[') || t.startsWith('{')) {
    const m = t.match(/"value"\s*:\s*"([^"]+)"/i);
    if (m && m[1]) return m[1].trim();
  }
  return t;
}
export interface EmpresaReceitaResumo {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  situacaoCadastral: string;
  dataAbertura: string | null;
  porte: string;
  capitalSocial: number | null;
  cnaePrincipal: string;
  uf: string;
  municipio: string;
  cep: string;
  endereco: string;
  enderecoChave: string;
  socios: Array<{ nome: string; qualificacao: string }>;
}

export async function consultarComprasGovContratos(cnpj: string, timeoutMs = 8000, razaoSocial?: string): Promise<Array<{
  id: string;
  orgao: string;
  objeto: string;
  valor: number;
  dataAssinatura: string | null;
  modalidade: string;
}>> {
  const limpo = cnpj.replace(/\D/g, '');
  if (limpo.length !== 14) return [];

  type VictoriaItem = {
    id: string;
    orgao: string;
    objeto: string;
    valor: number;
    dataAssinatura: string | null;
    modalidade: string;
  };

  const hoje = new Date();
  const janela360 = new Date(hoje.getTime() - 730 * 24 * 60 * 60 * 1000);
  const fmtIso = (d: Date) => d.toISOString().slice(0, 10);
  const fmtPncp = (d: Date) => fmtIso(d).replace(/-/g, '');
  const tokenTransp = extractTransparenciaToken(process.env.TRANSPARENCIA_API_TOKEN || process.env.PORTAL_TRANSPARENCIA_TOKEN);

  const [rComprasGov, rPncpContratos, rTransparencia, rLocal, rQueridoDiario] = await Promise.allSettled([
    // 1) Compras.gov.br Itens Homologados PNCP 14.133
    (async (): Promise<VictoriaItem[]> => {
      const url = `https://dadosabertos.compras.gov.br/modulo-contratacoes/3_consultarResultadoItensContratacoes_PNCP_14133?pagina=1&tamanhoPagina=25&dataResultadoPncpInicial=${fmtIso(janela360)}&dataResultadoPncpFinal=${fmtIso(hoje)}&niFornecedor=${limpo}`;
      const r = await fetch(url, { signal: AbortSignal.timeout(Math.min(timeoutMs, 6500)) });
      if (!r.ok) return [];
      const json: any = await r.json();
      const lista = Array.isArray(json?.resultado) ? json.resultado : [];
      if (lista.length === 0) return [];

      const pncpCache = new Map<string, { orgao?: string; objeto?: string; modalidade?: string }>();
      const controles = Array.from(new Set<string>(
        lista
          .filter((c: any) => !c.orgaoEntidadeRazaoSocial && !c.unidadeOrgaoNomeUnidade && c.numeroControlePNCPCompra)
          .map((c: any) => String(c.numeroControlePNCPCompra).trim())
      )).slice(0, 8);

      await Promise.allSettled(
        controles.map(async (ctrl: string) => {
          const m = ctrl.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
          if (!m) return;
          try {
            const rp = await fetch(`https://pncp.gov.br/api/consulta/v1/orgaos/${m[1]}/compras/${m[3]}/${Number(m[2])}`, {
              signal: AbortSignal.timeout(3500),
            });
            if (rp.ok) {
              const jp: any = await rp.json();
              const razao = jp?.orgaoEntidade?.razaoSocial || jp?.unidadeOrgao?.nomeUnidade || '';
              const mun = jp?.unidadeOrgao?.municipioNome && jp?.unidadeOrgao?.ufSigla
                ? ` (${jp.unidadeOrgao.municipioNome}/${jp.unidadeOrgao.ufSigla})`
                : '';
              if (razao || jp?.objetoCompra) {
                pncpCache.set(ctrl, {
                  orgao: razao ? `${String(razao).trim()}${mun}` : undefined,
                  objeto: jp?.objetoCompra ? String(jp.objetoCompra).trim() : undefined,
                  modalidade: jp?.modalidadeNome ? String(jp.modalidadeNome).trim() : undefined,
                });
                return;
              }
            }
          } catch {
            // fallback BrasilAPI
          }
          try {
            let jb: any = null;
            const rb = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${m[1]}`, { signal: AbortSignal.timeout(2500) }).catch(() => null);
            if (rb && rb.ok) {
              jb = await rb.json();
            } else {
              const rm = await fetch(`https://minhareceita.org/${m[1]}`, { signal: AbortSignal.timeout(2500) }).catch(() => null);
              if (rm && rm.ok) jb = await rm.json();
            }
            if (jb?.razao_social) {
              const mun = jb?.municipio && jb?.uf ? ` (${jb.municipio}/${jb.uf})` : '';
              pncpCache.set(ctrl, { orgao: `${String(jb.razao_social).trim()}${mun}` });
            }
          } catch {
            // ignora
          }
        })
      );

      const grouped = new Map<string, VictoriaItem & { _itensCount: number }>();
      for (let idx = 0; idx < lista.length; idx++) {
        const c: any = lista[idx];
        const ctrl = String(c.numeroControlePNCPCompra || '').trim();
        const extra = ctrl ? pncpCache.get(ctrl) : undefined;
        const groupKey = ctrl || String(c.idCompra || `comprasgov-${idx}`);
        const valorItem = Number(c.valorTotalHomologado || c.valorUnitarioHomologado || 0);
        const dataItem = c.dataResultado || c.dataResultadoPncp || null;
        const orgaoItem = String(
          c.orgaoEntidadeRazaoSocial ||
          c.unidadeOrgaoNomeUnidade ||
          extra?.orgao ||
          (c.orgaoEntidadeCnpj ? `Órgão CNPJ ${c.orgaoEntidadeCnpj}` : 'Órgão Público')
        );
        const objetoItem = String(c.descricaoItem || c.nomeMaterialOuServico || extra?.objeto || ctrl || 'Item homologado no PNCP');
        const modalidadeItem = String(c.modalidadeNome || c.modalidadeCompra || extra?.modalidade || 'Pregão Eletrônico');

        const existing = grouped.get(groupKey);
        if (existing) {
          existing.valor = Math.round((existing.valor + valorItem) * 100) / 100;
          existing._itensCount += 1;
          if (!existing.dataAssinatura && dataItem) existing.dataAssinatura = dataItem;
        } else {
          grouped.set(groupKey, {
            id: groupKey,
            orgao: orgaoItem,
            objeto: extra?.objeto || objetoItem,
            valor: Math.round(valorItem * 100) / 100,
            dataAssinatura: dataItem,
            modalidade: modalidadeItem,
            _itensCount: 1,
          });
        }
      }

      return Array.from(grouped.values()).map(({ _itensCount, ...item }) => ({
        ...item,
        objeto: _itensCount > 1 ? `${item.objeto} — ${_itensCount} itens vencidos` : item.objeto,
      }));
    })(),

    // 2) PNCP Search API (Contratos e Atas por CNPJ do fornecedor — Prefeituras, Estados e Uniao)
    (async (): Promise<VictoriaItem[]> => {
      const buscarPncpSearch = async (tipo: 'contrato' | 'ata') => {
        const url = `https://pncp.gov.br/api/search/?q=${limpo}&tipos_documento=${tipo}&pagina=1&tam_pagina=25`;
        const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(Math.min(timeoutMs, 6500)) });
        if (!r.ok) return [];
        const json: any = await r.json();
        return Array.isArray(json?.items) ? json.items : (Array.isArray(json?.data) ? json.data : []);
      };
      const [contratosRaw, atasRaw] = await Promise.all([buscarPncpSearch('contrato'), buscarPncpSearch('ata')]);
      const todos = [...contratosRaw, ...atasRaw];
      const filtrados = todos.filter((c: any) => {
        const orgaoCnpj = String(c?.orgao_cnpj || '').replace(/\D/g, '');
        if (orgaoCnpj === limpo) return false;
        const ni = String(c?.ni_fornecedor || c?.cnpj_fornecedor || '').replace(/\D/g, '');
        if (ni.length === 14 && ni !== limpo) return false;
        return true;
      });
      return filtrados.map((c: any, idx: number) => {
        const razao = c?.orgao_nome || c?.unidade_nome || 'Órgão Público';
        const mun = c?.municipio_nome && c?.uf ? ` (${c.municipio_nome}/${c.uf})` : '';
        return {
          id: String(c.numero_controle_pncp || c.id || `pncp-search-${idx}`),
          orgao: `${String(razao).trim()}${mun}`,
          objeto: String(c.description || c.title || 'Registro publicado no PNCP').trim(),
          valor: Number(c.valor_global || c.valor_homologado || 0),
          dataAssinatura: c.data_publicacao_pncp || c.data_atualizacao_pncp || null,
          modalidade: String(c.modalidade_licitacao_nome || c.tipo_nome || 'PNCP 14.133'),
        };
      });
    })(),

    // 3) Portal da Transparencia Federal (quando token estiver configurado)
    (async (): Promise<VictoriaItem[]> => {
      if (!tokenTransp) return [];
      const url = `https://api.portaldatransparencia.gov.br/api-de-dados/contratos?cnpjFornecedor=${limpo}&pagina=1`;
      const r = await fetch(url, {
        headers: { 'chave-api-dados': tokenTransp, Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      });
      if (!r.ok) return [];
      const lista: any = await r.json();
      if (!Array.isArray(lista)) return [];
      return lista.slice(0, 20).map((c: any, idx: number) => {
        const orgaoNome = c?.unidadeGestora?.orgaoVinculado?.nome || c?.unidadeGestora?.orgaoMaximo?.nome || c?.unidadeGestora?.nome || 'Órgão Federal';
        return {
          id: String(c.id || c.numero || `transp-${idx}`),
          orgao: String(orgaoNome).trim(),
          objeto: String(c.objeto || 'Contrato Portal da Transparência').trim(),
          valor: Number(c.valorFinalCompra || c.valorInicialCompra || 0),
          dataAssinatura: c.dataAssinatura || c.dataPublicacaoDOU || null,
          modalidade: String(c.modalidadeCompra?.descricao || 'Portal da Transparência'),
        };
      });
    })(),

    // 4) Banco Local Indexado (biddingHistory)
    (async (): Promise<VictoriaItem[]> => {
      try {
        const rows = await prisma.biddingHistory.findMany({
          where: { bidderDocument: limpo, isWinner: true },
          orderBy: { eventAt: 'desc' },
          take: 30,
        });
        return rows.map((r: any) => {
          const meta = (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, any>;
          return {
            id: `local-${r.id}`,
            orgao: String(meta.orgaoNome || 'Órgão Público').trim(),
            objeto: String(meta.objeto || 'Contrato registrado no histórico').trim(),
            valor: Number(r.bidValue || 0),
            dataAssinatura: r.eventAt ? new Date(r.eventAt).toISOString().slice(0, 10) : null,
            modalidade: String(meta.modalidade || 'Histórico PNCP'),
          };
        });
      } catch {
        return [];
      }
    })(),

    // 5) Querido Diario (Diarios Oficiais Municipais — TLS 1.2 forcado)
    (async (): Promise<VictoriaItem[]> => {
      try {
        const https = await import('node:https');
        const nomeLimpo = String(razaoSocial || '').replace(/[^a-zA-Z0-9À-ÿ\s]/g, ' ').replace(/\s+/g, ' ').trim();
        const termoQd = nomeLimpo.length >= 6 ? `"${limpo}" OR "${nomeLimpo.slice(0, 60)}"` : limpo;
        const url = `https://api.queridodiario.ok.org.br/gazettes?querystring=${encodeURIComponent(termoQd)}&excerpt_size=350&number_of_excerpts=1&size=8`;
        const json: any = await new Promise((resolve) => {
          const req = https.get(
            url,
            {
              headers: { 'User-Agent': 'EXPERTISE-SaaS/1.0', Accept: 'application/json' },
              agent: new https.Agent({ minVersion: 'TLSv1.2' }),
              timeout: Math.min(timeoutMs, 5500),
            },
            (res) => {
              if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
                res.resume();
                resolve(null);
                return;
              }
              let body = '';
              res.on('data', (chunk) => { body += chunk; });
              res.on('end', () => {
                try { resolve(JSON.parse(body)); } catch { resolve(null); }
              });
            }
          );
          req.on('timeout', () => { req.destroy(); resolve(null); });
          req.on('error', () => resolve(null));
        });
        const gazettes = Array.isArray(json?.gazettes) ? json.gazettes : [];
        return gazettes
          .filter((g: any) => /homolog|adjudic|vencedor|contrat|ata|preg[aã]o|dispensa/i.test((g?.excerpts || []).join(' ')))
          .map((g: any, idx: number) => ({
            id: `qd-${g.territory_id || idx}-${g.date || idx}`,
            orgao: `Prefeitura / Diário Oficial de ${g.territory_name || 'Município'}${g.state_code ? `/${g.state_code}` : ''}`,
            objeto: String((g?.excerpts?.[0] || 'Publicação oficial municipal localizada no Diário Oficial')).replace(/\s+/g, ' ').trim().slice(0, 220),
            valor: 0,
            dataAssinatura: g.date || null,
            modalidade: 'Diário Oficial Municipal',
          }));
      } catch {
        return [];
      }
    })(),
  ]);

  const combinados: VictoriaItem[] = [
    ...(rPncpContratos.status === 'fulfilled' ? rPncpContratos.value : []),
    ...(rComprasGov.status === 'fulfilled' ? rComprasGov.value : []),
    ...(rTransparencia.status === 'fulfilled' ? rTransparencia.value : []),
    ...(rLocal.status === 'fulfilled' ? rLocal.value : []),
    ...(rQueridoDiario.status === 'fulfilled' ? rQueridoDiario.value : []),
  ];

  // Deduplica mantendo preferencialmente registros com orgao real (nao generico)
  const vistos = new Map<string, VictoriaItem>();
  const isOrgaoGenerico = (o: string) => /^(Órgão Licitante|Órgão Público|Órgão CNPJ)/i.test(o.trim());
  for (const item of combinados) {
    const dt = item.dataAssinatura ? String(item.dataAssinatura).slice(0, 10) : 'sem-data';
    const val = Math.round(Number(item.valor || 0));
    const chave = `${dt}|${val}|${item.objeto.slice(0, 28).toUpperCase()}`;
    const prev = vistos.get(chave);
    if (!prev || (isOrgaoGenerico(prev.orgao) && !isOrgaoGenerico(item.orgao))) {
      vistos.set(chave, item);
    }
  }

  return Array.from(vistos.values()).sort((a, b) => {
    const ta = a.dataAssinatura ? new Date(a.dataAssinatura).getTime() : 0;
    const tb = b.dataAssinatura ? new Date(b.dataAssinatura).getTime() : 0;
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
}

export async function consultarCguCeisCnep(cnpj: string): Promise<{
  status: string;
  alerta: boolean;
  registros: number;
  detalhes?: { ceis: number; cnep: number; cepim: number; leniencia: number };
}> {
  const token = extractTransparenciaToken(process.env.TRANSPARENCIA_API_TOKEN || process.env.PORTAL_TRANSPARENCIA_TOKEN);
  if (!token) {
    return { status: 'Token Portal da Transparencia pendente', alerta: false, registros: 0 };
  }
  const limpo = cnpj.replace(/\D/g, '');
  try {
    const [rCeis, rCnep, rCepim, rLeniencia] = await Promise.all([
      fetch(`https://api.portaldatransparencia.gov.br/api-de-dados/ceis?codigoSancionado=${limpo}&pagina=1`, {
        headers: { 'chave-api-dados': token },
        signal: AbortSignal.timeout(5000),
      }),
      fetch(`https://api.portaldatransparencia.gov.br/api-de-dados/cnep?codigoSancionado=${limpo}&pagina=1`, {
        headers: { 'chave-api-dados': token },
        signal: AbortSignal.timeout(5000),
      }),
      fetch(`https://api.portaldatransparencia.gov.br/api-de-dados/cepim?cnpjSancionado=${limpo}&pagina=1`, {
        headers: { 'chave-api-dados': token },
        signal: AbortSignal.timeout(5000),
      }),
      fetch(`https://api.portaldatransparencia.gov.br/api-de-dados/acordos-leniencia?cnpjSancionado=${limpo}&pagina=1`, {
        headers: { 'chave-api-dados': token },
        signal: AbortSignal.timeout(5000),
      }),
    ]);
    const ceis = rCeis.ok ? await rCeis.json() : [];
    const cnep = rCnep.ok ? await rCnep.json() : [];
    const cepim = rCepim.ok ? await rCepim.json() : [];
    const leniencia = rLeniencia.ok ? await rLeniencia.json() : [];
    const nCeis = Array.isArray(ceis) ? ceis.length : 0;
    const nCnep = Array.isArray(cnep) ? cnep.length : 0;
    const nCepim = Array.isArray(cepim) ? cepim.length : 0;
    const nLeniencia = Array.isArray(leniencia) ? leniencia.length : 0;
    const total = nCeis + nCnep + nCepim + nLeniencia;
    const partes: string[] = [];
    if (nCeis > 0) partes.push(`${nCeis} no CEIS`);
    if (nCnep > 0) partes.push(`${nCnep} no CNEP`);
    if (nCepim > 0) partes.push(`${nCepim} no CEPIM`);
    if (nLeniencia > 0) partes.push(`${nLeniencia} em Acordo de Leniência`);
    return {
      status: total > 0 ? `Apontamento(s) CGU: ${partes.join(', ')}` : 'Nada consta no CEIS, CNEP, CEPIM ou Leniência',
      alerta: total > 0,
      registros: total,
      detalhes: { ceis: nCeis, cnep: nCnep, cepim: nCepim, leniencia: nLeniencia },
    };
  } catch {
    return { status: 'Falha temporaria na consulta CGU', alerta: false, registros: 0 };
  }
}

export async function consultarCadeCondutas(cnpj: string): Promise<{
  status: string;
  alerta: boolean;
}> {
  const cadeToken = process.env.CADE_API_TOKEN || process.env.CONECTA_GOV_TOKEN;
  if (!cadeToken) {
    return { status: 'Credenciamento Conecta Gov.br / CADE pendente', alerta: false };
  }
  const limpo = cnpj.replace(/\D/g, '');
  try {
    const r = await fetch(
      `https://apis.cade.gov.br/conduta-anticompetitiva/v1/conduta-anticompetitiva/findByDocumento/${limpo}`,
      {
        headers: { Authorization: `Bearer ${cadeToken}` },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!r.ok) return { status: 'Consultar portal CADE', alerta: false };
    const data: any = await r.json();
    const possui = Boolean(data?.possuiProcesso || data?.resultado === true);
    return {
      status: possui ? 'Consta processo publico no CADE' : 'Sem ocorrencia de conduta anticompetitiva',
      alerta: possui,
    };
  } catch {
    return { status: 'Indisponivel no momento', alerta: false };
  }
}

export async function consultarCguCompleto(cnpj: string): Promise<{
  ceis: number;
  cnep: number;
  cepim: number;
  leniencia: number;
  alerta: boolean;
  resumo: string;
}> {
  const token = extractTransparenciaToken(
    process.env.TRANSPARENCIA_API_TOKEN || process.env.PORTAL_TRANSPARENCIA_TOKEN
  );
  if (!token) {
    return { ceis: 0, cnep: 0, cepim: 0, leniencia: 0, alerta: false, resumo: 'Token CGU pendente' };
  }
  const limpo = cnpj.replace(/\D/g, '');
  const headers = { 'chave-api-dados': token };
  const opts = { headers, signal: AbortSignal.timeout(5000) };

  let consultasOk = 0;
  const getCount = async (url: string) => {
    try {
      const r = await fetch(url, opts);
      if (!r.ok) return 0;
      consultasOk += 1;
      const j = await r.json();
      return Array.isArray(j) ? j.length : 0;
    } catch {
      return 0;
    }
  };

  const [ceis, cnep, cepim, leniencia] = await Promise.all([
    getCount(`https://api.portaldatransparencia.gov.br/api-de-dados/ceis?codigoSancionado=${limpo}&pagina=1`),
    getCount(`https://api.portaldatransparencia.gov.br/api-de-dados/cnep?codigoSancionado=${limpo}&pagina=1`),
    getCount(`https://api.portaldatransparencia.gov.br/api-de-dados/cepim?codigoSancionado=${limpo}&pagina=1`),
    getCount(`https://api.portaldatransparencia.gov.br/api-de-dados/acordos-leniencia?cnpjSancionado=${limpo}&pagina=1`),
  ]);

  if (consultasOk === 0) {
    return {
      ceis: 0,
      cnep: 0,
      cepim: 0,
      leniencia: 0,
      alerta: false,
      resumo: 'Falha temporÃ¡ria na consulta CGU',
    };
  }

  const total = ceis + cnep + cepim + leniencia;
  return {
    ceis,
    cnep,
    cepim,
    leniencia,
    alerta: total > 0,
    resumo:
      total > 0
        ? `Constam registros: CEIS(${ceis}), CNEP(${cnep}), CEPIM(${cepim}), Leniencia(${leniencia})`
        : 'Nada consta em CEIS, CNEP, CEPIM e Acordos de Leniencia (CGU)',
  };
}

export async function consultarComprasGovPrecoCatmat(codigoItem?: string): Promise<{
  consultado: boolean;
  amostras: number;
  precoMedio: number | null;
  menorPreco: number | null;
  maiorPreco: number | null;
}> {
  const cod = String(codigoItem || '').replace(/\D/g, '');
  if (!cod) return { consultado: false, amostras: 0, precoMedio: null, menorPreco: null, maiorPreco: null };
  try {
    let lista: any[] = [];
    const r = await fetch(
      `https://dadosabertos.compras.gov.br/modulo-pesquisa-preco/1_consultarMaterial?tipo=ITEM&codigo=${cod}&pagina=1&tamanhoPagina=20`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (r.ok) {
      const json: any = await r.json();
      lista = Array.isArray(json?.resultado) ? json.resultado : [];
    }
    if (lista.length === 0) {
      const fallback = await fetch(
        `https://dadosabertos.compras.gov.br/modulo-pesquisa-preco/2_consultarMaterialDetalhe?codigoItemCatalogo=${cod}&pagina=1&tamanhoPagina=20`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (fallback.ok) {
        const fallbackJson: any = await fallback.json();
        lista = Array.isArray(fallbackJson?.resultado) ? fallbackJson.resultado : [];
      }
    }
    const precos = lista
      .map((x: any) => Number(x.precoUnitario ?? x.valorUnitario ?? 0))
      .filter((v: number) => Number.isFinite(v) && v > 0);
    if (precos.length === 0) return { consultado: true, amostras: 0, precoMedio: null, menorPreco: null, maiorPreco: null };
    const soma = precos.reduce((a: number, b: number) => a + b, 0);
    return {
      consultado: true,
      amostras: precos.length,
      precoMedio: Number((soma / precos.length).toFixed(2)),
      menorPreco: Math.min(...precos),
      maiorPreco: Math.max(...precos),
    };
  } catch {
    return { consultado: false, amostras: 0, precoMedio: null, menorPreco: null, maiorPreco: null };
  }
}


const rfbPerfilCache = new Map<string, { exp: number; val: any }>();

export async function consultarPerfilRfbResumido(cnpj: string): Promise<{
  razaoSocial: string | null;
  uf: string | null;
  municipio: string | null;
  situacaoCadastral: string | null;
  capitalSocial: number | null;
  cnaePrincipal: string | null;
  cnaesSecundarios: string[];
} | null> {
  const limpo = String(cnpj || '').replace(/\D/g, '');
  if (limpo.length !== 14) return null;
  const hit = rfbPerfilCache.get(limpo);
  if (hit && hit.exp > Date.now()) return hit.val;

  const parseRfbJson = (j: any) => {
    const sitRaw = j?.descricao_situacao_cadastral || j?.estabelecimento?.situacao_cadastral;
    if (!j || (!j.razao_social && !j.cnpj && !sitRaw)) throw new Error('invalido');
    const ufRaw = String(j.uf || j.estabelecimento?.estado?.sigla || '').trim().toUpperCase();
    const munRaw = String(j.municipio || j.estabelecimento?.cidade?.nome || '').trim();
    const cnaePrinc = String(j.cnae_fiscal || j.estabelecimento?.atividade_principal?.id || '').replace(/\D/g, '').slice(0, 7) || null;
    const secArrRaw = Array.isArray(j.cnaes_secundarios)
      ? j.cnaes_secundarios
      : Array.isArray(j.estabelecimento?.atividades_secundarias)
      ? j.estabelecimento.atividades_secundarias
      : [];
    const cnaesSec = secArrRaw
      .map((s: any) => String(s?.codigo || s?.id || s || '').replace(/\D/g, '').slice(0, 7))
      .filter((c: string) => c.length >= 4);
    const razaoRaw = String(j.razao_social || j.nome_fantasia || '').trim();
    return {
      razaoSocial: razaoRaw || null,
      uf: /^[A-Z]{2}$/.test(ufRaw) ? ufRaw : null,
      municipio: munRaw || null,
      situacaoCadastral: sitRaw ? String(sitRaw).toUpperCase() : 'ATIVA',
      capitalSocial: j.capital_social != null ? Number(j.capital_social) : null,
      cnaePrincipal: cnaePrinc,
      cnaesSecundarios: Array.from(new Set<string>(cnaesSec)),
    };
  };

  const fetchRfb = async (url: string, ms: number) => {
    const r = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Expertise-Licitatoria/2.0' },
      signal: AbortSignal.timeout(ms),
    });
    if (!r.ok) throw new Error('http');
    return parseRfbJson(await r.json());
  };

  try {
    const val = await (Promise as any).any([
      fetchRfb(`https://brasilapi.com.br/api/cnpj/v1/${limpo}`, 2400),
      fetchRfb(`https://minhareceita.org/${limpo}`, 2400),
    ]);
    rfbPerfilCache.set(limpo, { exp: Date.now() + 30 * 60 * 1000, val });
    return val;
  } catch {
    try {
      const val = await fetchRfb(`https://publica.cnpj.ws/cnpj/${limpo}`, 2200);
      rfbPerfilCache.set(limpo, { exp: Date.now() + 30 * 60 * 1000, val });
      return val;
    } catch {
      return null;
    }
  }
}

export function cnaesSaoCompativeis(
  cnaesAlvo: string[],
  cnaePrincipalCand?: string | null,
  cnaesSecCand: string[] = [],
): { compativel: boolean; tipo: 'PRINCIPAL_EXATO' | 'PRINCIPAL_CLASSE' | 'SECUNDARIO_EXATO' | 'NAO_VERIFICADO' } {
  const alvos = Array.from(
    new Set(cnaesAlvo.map((c) => String(c || '').replace(/\D/g, '').slice(0, 7)).filter((c) => c.length >= 4))
  );
  if (alvos.length === 0) return { compativel: true, tipo: 'NAO_VERIFICADO' };
  const princ = String(cnaePrincipalCand || '').replace(/\D/g, '').slice(0, 7);
  const secs = cnaesSecCand.map((c) => String(c || '').replace(/\D/g, '').slice(0, 7)).filter((c) => c.length >= 4);

  if (!princ && secs.length === 0) return { compativel: false, tipo: 'NAO_VERIFICADO' };
  if (princ && alvos.some((a) => a === princ)) return { compativel: true, tipo: 'PRINCIPAL_EXATO' };
  if (princ && alvos.some((a) => a.slice(0, 4) === princ.slice(0, 4))) return { compativel: true, tipo: 'PRINCIPAL_CLASSE' };
  if (secs.some((s) => alvos.some((a) => a === s || a.slice(0, 4) === s.slice(0, 4)))) {
    return { compativel: true, tipo: 'SECUNDARIO_EXATO' };
  }
  return { compativel: false, tipo: 'NAO_VERIFICADO' };
}


export interface VitoriaRealItem {
  data: string | null;
  orgao: string;
  objeto: string;
  valor: number;
  modalidade?: string;
}

export interface OrgaoGanhoResumo {
  orgao: string;
  totalVitorias: number;
  valorTotal: number;
  ultimaData: string | null;
}

export interface ScoreConcorrenciaResult {
  scoreConcorrencia: number;
  nivelConcorrencia: 'MUITO_ALTO' | 'ALTO' | 'MODERADO' | 'BAIXO';
  perfilCompetitivo: 'CONCORRENTE_DIRETO' | 'CONCORRENTE_POTENCIAL' | 'NOVO_ENTRANTE';
  criteriosScore: {
    similaridadeObjeto: number;
    cnaeAtividade: number;
    historicoParticipacao: number;
    atuacaoGeografica: number;
    historicoVitorias: number;
  };
}

export function buildHistoricoVitoriasResumo(
  registros: Array<{
    data?: string | null;
    dataAssinatura?: string | null;
    orgao?: string | null;
    objeto?: string | null;
    valor?: number | null;
    valorHomologado?: number | null;
    modalidade?: string | null;
  }>
): {
  ultimaVitoria: VitoriaRealItem | null;
  orgaosGanhos: OrgaoGanhoResumo[];
  historicoVitorias: VitoriaRealItem[];
} {
  const validos: VitoriaRealItem[] = [];
  for (const r of registros || []) {
    const orgao = String(r?.orgao || '').trim();
    const objeto = String(r?.objeto || '').trim();
    if (!orgao && !objeto) continue;
    validos.push({
      data: r?.data ?? r?.dataAssinatura ?? null,
      orgao: orgao || 'Órgão Público',
      objeto: objeto || 'Objeto homologado em licitação pública',
      valor: Math.round(Number(r?.valor ?? r?.valorHomologado ?? 0) * 100) / 100,
      modalidade: r?.modalidade ? String(r.modalidade) : undefined,
    });
  }

  validos.sort((a, b) => {
    const ta = a.data ? new Date(a.data).getTime() : 0;
    const tb = b.data ? new Date(b.data).getTime() : 0;
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });

  const mapaOrgaos = new Map<string, OrgaoGanhoResumo>();
  for (const v of validos) {
    const key = v.orgao.toUpperCase();
    const prev = mapaOrgaos.get(key);
    if (!prev) {
      mapaOrgaos.set(key, {
        orgao: v.orgao,
        totalVitorias: 1,
        valorTotal: v.valor,
        ultimaData: v.data,
      });
    } else {
      prev.totalVitorias += 1;
      prev.valorTotal = Math.round((prev.valorTotal + v.valor) * 100) / 100;
      if (!prev.ultimaData && v.data) prev.ultimaData = v.data;
    }
  }

  const orgaosGanhos = Array.from(mapaOrgaos.values())
    .sort((a, b) => (b.totalVitorias - a.totalVitorias) || (b.valorTotal - a.valorTotal))
    .slice(0, 8);

  return {
    ultimaVitoria: validos[0] || null,
    orgaosGanhos,
    historicoVitorias: validos.slice(0, 8),
  };
}

export function calcularScoreConcorrencia(params: {
  objetoEdital?: string;
  cnaeTipo?: string;
  ufEdital?: string;
  municipioEdital?: string;
  ufEmpresa?: string | null;
  municipioEmpresa?: string | null;
  totalVitorias: number;
  ultimaVitoria?: VitoriaRealItem | null;
  historicoVitorias?: VitoriaRealItem[];
  origemAmostra?: string;
}): ScoreConcorrenciaResult {
  const norm = (s: string) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  // 1. Similaridade dos objetos (0..35)
  let similaridadeObjeto = 0;
  const tokensAlvo = norm(params.objetoEdital || '')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !['para', 'aquisicao', 'registro', 'precos', 'contratacao', 'servicos', 'fornecimento', 'municipio'].includes(t));

  const textosEmpresa = (params.historicoVitorias || []).map((v) => norm(v.objeto)).join(' ');
  if (tokensAlvo.length > 0 && textosEmpresa) {
    const hits = tokensAlvo.filter((t) => textosEmpresa.includes(t)).length;
    const ratio = hits / tokensAlvo.length;
    similaridadeObjeto = Math.round(Math.min(35, 10 + ratio * 25));
  } else if (params.origemAmostra === 'VENCEDOR_OBJETO_PNCP' || params.origemAmostra === 'RESULTADO_COMPRA_PNCP') {
    similaridadeObjeto = 30;
  } else if (params.cnaeTipo === 'PRINCIPAL_EXATO') {
    similaridadeObjeto = 22;
  } else if (params.cnaeTipo === 'PRINCIPAL_CLASSE' || params.cnaeTipo === 'SECUNDARIO_EXATO') {
    similaridadeObjeto = 16;
  } else {
    similaridadeObjeto = 8;
  }

  // 2. CNAE e atividade economica (0..20)
  let cnaeAtividade = 6;
  if (params.cnaeTipo === 'PRINCIPAL_EXATO') cnaeAtividade = 20;
  else if (params.cnaeTipo === 'PRINCIPAL_CLASSE') cnaeAtividade = 16;
  else if (params.cnaeTipo === 'SECUNDARIO_EXATO') cnaeAtividade = 14;
  else if (params.cnaeTipo === 'SECUNDARIO_CLASSE') cnaeAtividade = 10;

  // 3. Historico de participacao / atuacao publica (0..20)
  const vits = Number(params.totalVitorias || 0);
  const historicoParticipacao =
    vits >= 10 ? 20 : vits >= 5 ? 16 : vits >= 2 ? 12 : vits === 1 ? 8 : 4;

  // 4. Atuacao geografica (0..15)
  let atuacaoGeografica = 5;
  const ufEd = String(params.ufEdital || '').trim().toUpperCase();
  const ufEmp = String(params.ufEmpresa || '').trim().toUpperCase();
  const munEd = norm(params.municipioEdital || '');
  const munEmp = norm(params.municipioEmpresa || '');
  if (ufEd && ufEmp && ufEd === ufEmp) {
    atuacaoGeografica = munEd && munEmp && munEd === munEmp ? 15 : 12;
  } else if (!ufEd && ufEmp) {
    atuacaoGeografica = 10;
  }

  // 5. Historico de vitorias & recencia (0..10)
  let historicoVitorias = 0;
  if (vits > 0) {
    const dtUlt = params.ultimaVitoria?.data ? new Date(params.ultimaVitoria.data).getTime() : 0;
    const diasDesdeUlt = dtUlt > 0 ? (Date.now() - dtUlt) / (1000 * 60 * 60 * 24) : 999;
    if (vits >= 3 && diasDesdeUlt <= 180) historicoVitorias = 10;
    else if (diasDesdeUlt <= 365) historicoVitorias = 8;
    else historicoVitorias = 5;
  }

  const scoreConcorrencia = Math.max(
    0,
    Math.min(
      100,
      similaridadeObjeto + cnaeAtividade + historicoParticipacao + atuacaoGeografica + historicoVitorias
    )
  );

  const nivelConcorrencia =
    scoreConcorrencia >= 80
      ? 'MUITO_ALTO'
      : scoreConcorrencia >= 60
        ? 'ALTO'
        : scoreConcorrencia >= 35
          ? 'MODERADO'
          : 'BAIXO';

  const perfilCompetitivo =
    vits === 0
      ? 'NOVO_ENTRANTE'
      : scoreConcorrencia >= 65
        ? 'CONCORRENTE_DIRETO'
        : 'CONCORRENTE_POTENCIAL';

  return {
    scoreConcorrencia,
    nivelConcorrencia,
    perfilCompetitivo,
    criteriosScore: {
      similaridadeObjeto,
      cnaeAtividade,
      historicoParticipacao,
      atuacaoGeografica,
      historicoVitorias,
    },
  };
}

export async function descobrirConcorrentesPorCnae(
  cnae: string,
  uf?: string,
  apenasUf = false,
  cnaesSecundarios: string[] = [],
) {
  const alvosCnae = Array.from(
    new Set(
      [cnae, ...cnaesSecundarios]
        .map((c) => String(c || '').replace(/\D/g, '').slice(0, 7))
        .filter((c) => c.length === 7)
    )
  ).slice(0, 3);
  const codigoCnae = alvosCnae[0] || '';
  const ufAlvo = uf ? String(uf).trim().toUpperCase() : undefined;

  const buscarFornecedores = async (cod: string, pagina: number, filtroUf?: string) => {
    try {
      const url = `https://dadosabertos.compras.gov.br/modulo-fornecedor/1_consultarFornecedor?pagina=${pagina}&tamanhoPagina=50&codigoCnae=${cod}&ativo=true${filtroUf ? '&uf=' + encodeURIComponent(filtroUf) : ''}`;
      const r = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!r.ok) return [];
      const json: any = await r.json();
      return Array.isArray(json?.resultado) ? json.resultado : [];
    } catch {
      return [];
    }
  };

  try {
    const consultas = codigoCnae
      ? [
          buscarFornecedores(codigoCnae, 1, ufAlvo),
          buscarFornecedores(codigoCnae, 2, ufAlvo),
          buscarFornecedores(codigoCnae, 3, ufAlvo),
          ...(alvosCnae[1] ? [buscarFornecedores(alvosCnae[1], 1, ufAlvo)] : []),
          ...(alvosCnae[2] ? [buscarFornecedores(alvosCnae[2], 1, ufAlvo)] : []),
        ]
      : [];
    const resultadosBrutos = await Promise.all(consultas);
    let bruto = resultadosBrutos.flat();
    if (!apenasUf && bruto.length < 10 && ufAlvo && codigoCnae) {
      const pag1Nac = await buscarFornecedores(codigoCnae, 1);
      bruto = [...bruto, ...pag1Nac];
    }

    const mapa = new Map<string, any>();

    // Helper para registrar concorrente preservando melhor fonte e somando participacoes/vitorias reais
    const upsertMapa = (docRaw: string, dados: any) => {
      const doc = String(docRaw || '').replace(/\D/g, '');
      if (doc.length !== 14) return;
      const prev = mapa.get(doc);
      if (!prev) {
        mapa.set(doc, {
          cnpj: doc,
          razaoSocial: String(dados.razaoSocial || `CNPJ ${doc}`).trim(),
          uf: dados.uf || null,
          municipio: dados.municipio || null,
          porte: dados.porte || null,
          cnae: dados.cnae || codigoCnae || cnae,
          totalVitorias: Number(dados.totalVitorias || 0),
          totalParticipacoes: Number(dados.totalParticipacoes || dados.totalVitorias || 0),
          valorTotal: Number(dados.valorTotal || 0),
          origemAmostra: dados.origemAmostra || 'SICAF_CADASTRO',
          _prioridade: Number(dados._prioridade || 0),
          _registrosIniciais: Array.isArray(dados._registrosIniciais) ? dados._registrosIniciais : [],
        });
      } else {
        if (dados.razaoSocial && /^(CNPJ\s|Empresa\s+\d|Fornecedor\s)/i.test(prev.razaoSocial)) {
          prev.razaoSocial = String(dados.razaoSocial).trim();
        }
        if (!prev.uf && dados.uf) prev.uf = dados.uf;
        if (!prev.municipio && dados.municipio) prev.municipio = dados.municipio;
        if (!prev.porte && dados.porte) prev.porte = dados.porte;
        prev.totalVitorias = Math.max(prev.totalVitorias, Number(dados.totalVitorias || 0));
        prev.totalParticipacoes = Math.max(prev.totalParticipacoes, Number(dados.totalParticipacoes || 0), prev.totalVitorias);
        prev.valorTotal = Math.max(prev.valorTotal, Number(dados.valorTotal || 0));
        prev._prioridade = Math.max(prev._prioridade, Number(dados._prioridade || 0));
        if (dados._prioridade > 0 && prev.origemAmostra === 'SICAF_CADASTRO') {
          prev.origemAmostra = dados.origemAmostra;
        }
        if (Array.isArray(dados._registrosIniciais) && dados._registrosIniciais.length > 0) {
          prev._registrosIniciais.push(...dados._registrosIniciais);
        }
      }
    };

    // 1) Sempre consulta em paralelo: PNCP Search (contratos, atas e participantes de editais) + Banco Regional + Portal Municipal
    let termosBuscaCnae: string[] = [];
    try {
      const { expandirTermosCnae } = await import('./cnae-dictionary.service');
      termosBuscaCnae = expandirTermosCnae([cnae, ...cnaesSecundarios].filter(Boolean).join(' ')).slice(0, 3);
    } catch {
      termosBuscaCnae = [];
    }
    const qPncp = termosBuscaCnae.join(' ').trim();

    await Promise.allSettled([
      // 1a) PNCP Search Contratos e Atas (Prefeituras, Estados e Uniao) — SEMPRE executa
      (async () => {
        if (!qPncp) return;
        const ufParam = ufAlvo ? `&ufs=${encodeURIComponent(ufAlvo)}` : '';
        const buscarPncpTipo = async (tipo: 'contrato' | 'ata', usarUf: boolean, queryTerm = qPncp, pag = 1) => {
          const u = `https://pncp.gov.br/api/search/?q=${encodeURIComponent(queryTerm)}&tipos_documento=${tipo}&ordenacao=-data&pagina=${pag}&tam_pagina=50${usarUf ? ufParam : ''}`;
          const resp = await fetch(u, { signal: AbortSignal.timeout(7000), headers: { Accept: 'application/json' } }).catch(() => null);
          if (!resp || !resp.ok) return [];
          const j: any = await resp.json().catch(() => null);
          return Array.isArray(j?.items) ? j.items : [];
        };

        const termoPrincipal = termosBuscaCnae[0] || qPncp;
        const [contUf, ataUf, contPag2] = await Promise.all([
          buscarPncpTipo('contrato', Boolean(ufAlvo), qPncp, 1),
          buscarPncpTipo('ata', Boolean(ufAlvo), qPncp, 1),
          buscarPncpTipo('contrato', Boolean(ufAlvo), qPncp, 2),
        ]);
        let items = [...contUf, ...ataUf, ...contPag2];
        if (items.length < 15 && termoPrincipal && termoPrincipal !== qPncp) {
          const [contSimples, ataSimples] = await Promise.all([
            buscarPncpTipo('contrato', Boolean(ufAlvo), termoPrincipal, 1),
            buscarPncpTipo('ata', Boolean(ufAlvo), termoPrincipal, 1),
          ]);
          items = [...items, ...contSimples, ...ataSimples];
        }
        if (!apenasUf && ufAlvo && items.length < 15) {
          const [contNac, ataNac] = await Promise.all([
            buscarPncpTipo('contrato', false, termoPrincipal, 1),
            buscarPncpTipo('ata', false, termoPrincipal, 1),
          ]);
          items = [...items, ...contNac, ...ataNac];
        }

        const porDoc = new Map<string, { razaoSocial: string; uf: string | null; municipio: string | null; registros: any[]; valor: number }>();
        for (const it of items) {
          const doc = String(it?.ni_fornecedor || it?.cnpj_fornecedor || '').replace(/\D/g, '');
          const orgDoc = String(it?.orgao_cnpj || '').replace(/\D/g, '');
          if (doc.length !== 14 || doc === orgDoc) continue;
          const ufIt = String(it?.uf || '').trim().toUpperCase();
          const ufRes = /^[A-Z]{2}$/.test(ufIt) ? ufIt : (ufAlvo || null);
          const val = Number(it?.valor_global || it?.valor_homologado || it?.valor_inicial || 0);
          const reg = {
            id: String(it?.numero_controle_pncp || it?.id || `pncp-${doc}-${porDoc.size}`),
            orgao: String(it?.orgao_nome || it?.unidade_nome || 'Órgão Público').trim(),
            objeto: String(it?.description || it?.title || 'Contratação pública').trim(),
            valor: val,
            dataAssinatura: it?.data_publicacao_pncp || it?.data_atualizacao_pncp || null,
            modalidade: String(it?.modalidade_licitacao_nome || it?.tipo_nome || 'Contratação Pública'),
          };
          const cur = porDoc.get(doc);
          if (cur) {
            cur.registros.push(reg);
            cur.valor += val;
          } else {
            porDoc.set(doc, {
              razaoSocial: String(it?.nome_fornecedor || it?.razao_social_fornecedor || `CNPJ ${doc}`).trim(),
              uf: ufRes,
              municipio: it?.municipio_nome || null,
              registros: [reg],
              valor: val,
            });
          }
        }

        for (const [doc, info] of porDoc.entries()) {
          upsertMapa(doc, {
            razaoSocial: info.razaoSocial,
            uf: info.uf,
            municipio: info.municipio,
            totalVitorias: info.registros.length,
            totalParticipacoes: info.registros.length,
            valorTotal: Math.round(info.valor * 100) / 100,
            origemAmostra: 'PNCP_COMPRASGOV_REAL',
            _prioridade: 3,
            _registrosIniciais: info.registros,
          });
        }
      })(),

      // 1b) PNCP Participantes de Licitacoes Recentes (quem participou mesmo sem ganhar)
      (async () => {
        if (!qPncp) return;
        const ufParam = ufAlvo ? `&ufs=${encodeURIComponent(ufAlvo)}` : '';
        const uEd = `https://pncp.gov.br/api/search/?q=${encodeURIComponent(qPncp)}&tipos_documento=edital&ordenacao=-data&pagina=1&tam_pagina=10${ufParam}`;
        const rEd = await fetch(uEd, { signal: AbortSignal.timeout(5500), headers: { Accept: 'application/json' } }).catch(() => null);
        if (!rEd || !rEd.ok) return;
        const jEd: any = await rEd.json().catch(() => null);
        const editais: any[] = Array.isArray(jEd?.items) ? jEd.items.slice(0, 4) : [];

        await Promise.allSettled(
          editais.map(async (ed: any) => {
            const ctrl = String(ed?.numero_controle_pncp || '').trim();
            const m = ctrl.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
            if (!m) return;
            const cnpjOrg = m[1];
            const seq = Number(m[2]);
            const ano = m[3];
            for (const numItem of [1, 2, 3]) {
              const uRes = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpjOrg}/compras/${ano}/${seq}/itens/${numItem}/resultados`;
              const rr = await fetch(uRes, { signal: AbortSignal.timeout(3500) }).catch(() => null);
              if (!rr || !rr.ok) break;
              const arr: any = await rr.json().catch(() => null);
              if (!Array.isArray(arr) || arr.length === 0) continue;
              for (const resItem of arr) {
                const docP = String(resItem?.niFornecedor || '').replace(/\D/g, '');
                if (docP.length !== 14 || docP === cnpjOrg) continue;
                const venceuItem = Boolean(resItem?.situacaoCompraItemResultadoNome && /adjudic|homolog|vencedor/i.test(resItem.situacaoCompraItemResultadoNome));
                upsertMapa(docP, {
                  razaoSocial: resItem?.nomeRazaoSocialFornecedor || `CNPJ ${docP}`,
                  uf: ed?.uf || ufAlvo || null,
                  municipio: ed?.municipio_nome || null,
                  totalVitorias: venceuItem ? 1 : 0,
                  totalParticipacoes: 1,
                  valorTotal: venceuItem ? Number(resItem?.valorTotalHomologado || 0) : 0,
                  origemAmostra: venceuItem ? 'PNCP_COMPRASGOV_REAL' : 'PARTICIPANTE_DISPUTA',
                  _prioridade: venceuItem ? 2 : 1,
                });
              }
            }
          })
        );
      })(),

      // 1c) Base Regional Persistida (competitor_profiles)
      (async () => {
        try {
          const profRepo = (prisma as any).competitorProfile;
          if (!profRepo || !codigoCnae) return;
          const whereDb: any = {
            OR: [
              { cnaePrincipal: { in: alvosCnae } },
              { cnaesSecundarios: { hasSome: alvosCnae } },
            ],
            ...(apenasUf && ufAlvo ? { uf: ufAlvo } : {}),
          };
          const salvos = await profRepo.findMany({
            where: whereDb,
            orderBy: [{ totalVitorias: 'desc' }, { totalParticipacoes: 'desc' }],
            take: 25,
          });
          for (const s of salvos) {
            upsertMapa(s.cnpj, {
              razaoSocial: s.razaoSocial,
              uf: s.uf,
              municipio: s.municipio,
              porte: s.porte,
              cnae: s.cnaePrincipal || codigoCnae,
              totalVitorias: Number(s.totalVitorias || 0),
              totalParticipacoes: Number(s.totalParticipacoes || 0),
              valorTotal: Number(s.valorTotalVencido || 0),
              origemAmostra: Number(s.totalVitorias || 0) > 0 ? 'PNCP_COMPRASGOV_REAL' : Number(s.totalParticipacoes || 0) > 0 ? 'PARTICIPANTE_DISPUTA' : 'SICAF_CADASTRO',
              _prioridade: Number(s.totalVitorias || 0) > 0 ? 3 : Number(s.totalParticipacoes || 0) > 0 ? 1 : 0,
            });
          }
        } catch {
          // segue se tabela nao existir em teste unitario
        }
      })(),
    ]);

    // 2) Complementa com empresas cadastradas no SICAF (com prioridade inferior as que ja tem historico real)
    for (const f of bruto) {
      const cnpj = String(f.cnpj || f.niFornecedor || '').replace(/\D/g, '');
      if (cnpj.length !== 14) continue;
      const ufFornecedor = String(f.ufSigla || f.uf || f.siglaUf || '').trim().toUpperCase();
      upsertMapa(cnpj, {
        razaoSocial: String(f.nomeRazaoSocialFornecedor || f.nome || f.razaoSocial || f.nomeFantasia || 'Fornecedor Habilitado').trim(),
        uf: /^[A-Z]{2}$/.test(ufFornecedor) ? ufFornecedor : null,
        municipio: f.nomeMunicipio || f.municipio || null,
        porte: f.porteEmpresaNome || f.porteEmpresa || f.porte || null,
        cnae: codigoCnae,
        totalVitorias: 0,
        totalParticipacoes: 0,
        valorTotal: 0,
        origemAmostra: 'SICAF_CADASTRO',
        _prioridade: 0,
      });
    }

    // Injeta vencedores reais ja indexados no banco (biddingHistory)
    const mapaVitoriasDb = new Map<string, { count: number; valor: number }>();
    try {
      const topWinnersDb = await prisma.biddingHistory.groupBy({
        by: ['bidderDocument'],
        where: { isWinner: true, bidderDocument: { not: null } },
        _count: { id: true },
        _sum: { bidValue: true },
        orderBy: { _count: { id: 'desc' } },
        take: 40,
      });
      for (const g of topWinnersDb as any[]) {
        const doc = String(g?.bidderDocument || '').replace(/\D/g, '');
        if (doc.length !== 14) continue;
        mapaVitoriasDb.set(doc, {
          count: Number(g?._count?.id || 0),
          valor: Number(g?._sum?.bidValue || 0),
        });
      }
    } catch {
      // Banco indisponivel em teste unitario isolado
    }

    const todosBrutos = Array.from(mapa.values());

    // Prioriza no lote de enriquecimento quem ja tem vitorias/participacoes reais antes de cadastros vazios
    todosBrutos.sort((a, b) => {
      if ((b._prioridade || 0) !== (a._prioridade || 0)) return (b._prioridade || 0) - (a._prioridade || 0);
      const va = Math.max(a.totalVitorias || 0, mapaVitoriasDb.get(a.cnpj)?.count || 0);
      const vb = Math.max(b.totalVitorias || 0, mapaVitoriasDb.get(b.cnpj)?.count || 0);
      return vb - va || (b.valorTotal || 0) - (a.valorTotal || 0);
    });

        const candidatos = todosBrutos.slice(0, 24);

    for (let i = 0; i < candidatos.length; i += 12) {
      const lote = candidatos.slice(i, i + 12);
      await Promise.allSettled(
        lote.map(async (cand) => {
          const [cgRes, rfbRes] = await Promise.allSettled([
            consultarComprasGovContratos(cand.cnpj, 6000, cand.razaoSocial),
            consultarPerfilRfbResumido(cand.cnpj),
          ]);

          const listaCg = cgRes.status === 'fulfilled' && Array.isArray(cgRes.value) ? cgRes.value : [];
          const dbInfo = mapaVitoriasDb.get(cand.cnpj);
          const histLocalCount = dbInfo?.count || 0;
          const histLocalValor = dbInfo?.valor || 0;
          const valCg = listaCg.reduce((s: number, x: any) => s + Number(x.valor || 0), 0);

          const iniciais = Array.isArray(cand._registrosIniciais) ? cand._registrosIniciais : [];
          const listaCombinadaMap = new Map<string, any>();
          for (const item of [...listaCg, ...iniciais]) {
            const k = String(item?.id || `${item?.orgao}-${item?.objeto}-${item?.valor}`).slice(0, 120);
            if (!listaCombinadaMap.has(k)) listaCombinadaMap.set(k, item);
          }
          const listaCombinada = Array.from(listaCombinadaMap.values());
          const valCombinado = listaCombinada.reduce((s: number, x: any) => s + Number(x.valor || 0), 0);

          cand.totalVitorias = Math.max(listaCombinada.length, Number(cand.totalVitorias || 0), histLocalCount);
          cand.totalParticipacoes = Math.max(Number(cand.totalParticipacoes || 0), cand.totalVitorias);
          cand.participouSemVencer = cand.totalParticipacoes > 0 && cand.totalVitorias === 0;
          cand.valorTotal = Math.round(Math.max(valCombinado, Number(cand.valorTotal || 0), histLocalValor) * 100) / 100;
          cand.origemAmostra =
            cand.totalVitorias > 0
              ? 'PNCP_COMPRASGOV_REAL'
              : cand.totalParticipacoes > 0
                ? 'PARTICIPANTE_DISPUTA'
                : 'SICAF_CADASTRO';
          delete cand._registrosIniciais;
          delete cand._prioridade;
          const resumoHist = buildHistoricoVitoriasResumo(listaCombinada);
          cand.ultimaVitoria = resumoHist.ultimaVitoria;
          cand.orgaosGanhos = resumoHist.orgaosGanhos;
          cand.historicoVitorias = resumoHist.historicoVitorias;

          const rfb = rfbRes.status === 'fulfilled' ? rfbRes.value : null;
          if (rfb) {
            if (rfb.razaoSocial && (!cand.razaoSocial || /^(CNPJ\s|Empresa\s+\d|Fornecedor\s)/i.test(cand.razaoSocial))) {
              cand.razaoSocial = rfb.razaoSocial;
            }
            if (rfb.situacaoCadastral) cand.situacaoCadastral = rfb.situacaoCadastral;
            if (rfb.capitalSocial != null) cand.capitalSocial = rfb.capitalSocial;
            if (rfb.uf) cand.uf = rfb.uf;
            if (rfb.municipio) cand.municipio = rfb.municipio;
            if (rfb.cnaePrincipal) cand.cnaePrincipalReal = rfb.cnaePrincipal;
            if (Array.isArray(rfb.cnaesSecundarios)) cand.cnaesSecundariosReal = rfb.cnaesSecundarios;
            cand.cnaeMatch = cnaesSaoCompativeis(alvosCnae, rfb.cnaePrincipal, rfb.cnaesSecundarios);
          } else {
            cand.cnaeMatch = { compativel: true, tipo: 'NAO_VERIFICADO' };
          }
        })
      );
    }

    const ativos = candidatos.filter((c) => {
      const sit = String(c.situacaoCadastral || '').toUpperCase();
      if (sit && /BAIXADA|INAPTA|SUSPENSA|NULA/.test(sit)) return false;
      if (c.cnaeMatch && c.cnaeMatch.compativel === false) return false;
      if (apenasUf && ufAlvo) {
        const ufCand = String(c.uf || '').trim().toUpperCase();
        if (!ufCand || ufCand !== ufAlvo) return false;
      }
      return true;
    });

    const pesoTipo = (t?: string) =>
      t === 'PRINCIPAL_EXATO' ? 4 : t === 'PRINCIPAL_CLASSE' ? 3 : t === 'SECUNDARIO_EXATO' ? 2 : 1;

    return ativos.sort((a, b) => {
      const rankA = a.totalVitorias > 0 ? 2 : (a.totalParticipacoes || 0) > 0 ? 1 : 0;
      const rankB = b.totalVitorias > 0 ? 2 : (b.totalParticipacoes || 0) > 0 ? 1 : 0;
      if (rankB !== rankA) return rankB - rankA;
      const pB = pesoTipo(b.cnaeMatch?.tipo);
      const pA = pesoTipo(a.cnaeMatch?.tipo);
      if (pB !== pA) return pB - pA;
      return (b.totalVitorias - a.totalVitorias) || (b.valorTotal - a.valorTotal);
    });
  } catch {
    return [];
  }
}

export async function descobrirVencedoresPorOrgao(orgaoCnpj: string) {
  const limpo = String(orgaoCnpj || '').replace(/\D/g, '');
  if (limpo.length !== 14) return [];
  try {
    const hoje = new Date();
    const inicio = new Date(hoje.getTime() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const fim = hoje.toISOString().slice(0, 10);
    const inicioCompacto = inicio.replace(/-/g, '');
    const fimCompacto = fim.replace(/-/g, '');
    const urlCg = `https://dadosabertos.compras.gov.br/modulo-contratacoes/3_consultarResultadoItensContratacoes_PNCP_14133?pagina=1&tamanhoPagina=20&dataResultadoPncpInicial=${inicio}&dataResultadoPncpFinal=${fim}&orgaoEntidadeCnpj=${limpo}`;
    const urlPncp = `https://pncp.gov.br/api/consulta/v1/contratos?dataInicial=${inicioCompacto}&dataFinal=${fimCompacto}&cnpjOrgao=${limpo}&pagina=1&tamanhoPagina=20`;

    const [rCg, rPncp] = await Promise.allSettled([
      fetch(urlCg, { signal: AbortSignal.timeout(8000) }),
      fetch(urlPncp, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) }),
    ]);

    const listaCg = rCg.status === 'fulfilled' && rCg.value.ok
      ? ((await rCg.value.json().catch(() => ({}))) as any)?.resultado || []
      : [];
    const listaPncp = rPncp.status === 'fulfilled' && rPncp.value.ok
      ? ((await rPncp.value.json().catch(() => ({}))) as any)?.data || []
      : [];

    const mapCg = (Array.isArray(listaCg) ? listaCg : []).map((c: any) => ({
      cnpj: String(c.niFornecedor || '').replace(/\D/g, ''),
      razaoSocial: String(c.nomeRazaoSocialFornecedor || 'Empresa Vencedora'),
      porte: c.porteFornecedorNome || null,
      valorHomologado: Number(c.valorTotalHomologado || c.valorUnitarioHomologado || 0),
      objeto: String(c.descricaoItem || c.nomeMaterialOuServico || ''),
      dataResultado: c.dataResultado || c.dataResultadoPncp || null,
      numeroControlePncp: String(c.numeroControlePNCPCompra || '').trim() || null,
      orgaoNome: String(c.orgaoEntidadeRazaoSocial || '').trim() || null,
      idCompra: String(c.idCompra || '').trim() || null,
    }));

    const mapPncp = (Array.isArray(listaPncp) ? listaPncp : []).map((c: any) => ({
      cnpj: String(c.niFornecedor || '').replace(/\D/g, ''),
      razaoSocial: String(c.nomeRazaoSocialFornecedor || 'Empresa Vencedora'),
      porte: null,
      valorHomologado: Number(c.valorGlobal || c.valorInicial || 0),
      objeto: String(c.objetoContrato || ''),
      dataResultado: c.dataAssinatura || c.dataPublicacaoPncp || null,
      numeroControlePncp: String(c.numeroControlePNCP || c.numeroControlePncpCompra || '').trim() || null,
      orgaoNome: String(c.orgaoEntidade?.razaoSocial || '').trim() || null,
      idCompra: String(c.numeroContratoEmpenho || c.sequencialContrato || '').trim() || null,
    }));

    const mapeados = [...mapPncp, ...mapCg].filter((x: any) => x.cnpj.length === 14);

    // Persiste vencedores reais descobertos no banco para acelerar dossies futuros
    void Promise.allSettled(
      mapeados.slice(0, 20).map((item: any, idx: number) => {
        const dedupeKey = `cg14133:${limpo}:${item.cnpj}:${item.numeroControlePncp || item.idCompra || idx}`.slice(0, 180);
        const dt = item.dataResultado ? new Date(item.dataResultado) : null;
        return prisma.biddingHistory.upsert({
          where: { dedupeKey },
          update: {
            bidderName: item.razaoSocial.slice(0, 240),
            bidValue: item.valorHomologado > 0 ? item.valorHomologado : null,
            isWinner: true,
            eventAt: dt && !Number.isNaN(dt.getTime()) ? dt : null,
            metadata: {
              orgaoCnpj: limpo,
              orgaoNome: item.orgaoNome,
              objeto: item.objeto,
              porte: item.porte,
              numeroControlePncp: item.numeroControlePncp,
            },
          },
          create: {
            source: 'comprasgov_14133',
            externalId: item.idCompra || item.numeroControlePncp || null,
            dedupeKey,
            externalNoticeId: item.numeroControlePncp || null,
            bidderName: item.razaoSocial.slice(0, 240),
            bidderDocument: item.cnpj,
            bidValue: item.valorHomologado > 0 ? item.valorHomologado : null,
            isWinner: true,
            eventAt: dt && !Number.isNaN(dt.getTime()) ? dt : null,
            metadata: {
              orgaoCnpj: limpo,
              orgaoNome: item.orgaoNome,
              objeto: item.objeto,
              porte: item.porte,
              numeroControlePncp: item.numeroControlePncp,
            },
          },
        });
      }),
    );

    return mapeados;
  } catch {
    return [];
  }
}


export async function descobrirVencedoresPorObjetoPncp(objetoEdital: string, uf?: string) {
  const raw = String(objetoEdital || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
  const stop = new Set([
    'para', 'aquisicao', 'registro', 'precos', 'preco', 'contratacao', 'empresa',
    'especializada', 'fornecimento', 'servicos', 'servico', 'municipio', 'prefeitura',
    'eventual', 'futura', 'atender', 'necessidades', 'departamento', 'secretaria',
    'compreendendo', 'materiais', 'diversos', 'objeto', 'edital', 'pregao', 'eletronico',
  ]);
  const termos = raw.split(/\s+/).filter((t) => t.length >= 4 && !stop.has(t)).slice(0, 3);
  if (termos.length === 0) return [];

  try {
    const q = encodeURIComponent(termos.join(' '));
    const urlSearch = `https://pncp.gov.br/api/search/?q=${q}&tipos_documento=contrato&ordenacao=-data&pagina=1&tam_pagina=18${uf ? '&ufs=' + encodeURIComponent(uf.toUpperCase()) : ''}`;
    const r = await fetch(urlSearch, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5500) });
    if (!r.ok) return [];
    const j: any = await r.json();
    const items = Array.isArray(j?.items) ? j.items : [];
    if (items.length === 0) return [];

    const detalhes = await Promise.allSettled(
      items.slice(0, 14).map(async (it: any) => {
        const cnpjOrg = String(it?.orgao_cnpj || '').replace(/\D/g, '');
        const ano = String(it?.ano || '');
        const seq = String(it?.numero_sequencial || '');
        if (!cnpjOrg || !ano || !seq) return null;
        const uContrato = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpjOrg}/contratos/${ano}/${seq}`;
        const rc = await fetch(uContrato, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(3500) });
        if (!rc.ok) return null;
        const c: any = await rc.json();
        const doc = String(c?.niFornecedor || '').replace(/\D/g, '');
        if (doc.length !== 14) return null;
        const orgaoReal = String(c?.orgaoEntidade?.razaoSocial || it?.orgao_nome || '').trim();
        return {
          cnpj: doc,
          razaoSocial: String(c?.nomeRazaoSocialFornecedor || 'Vencedor PNCP').trim(),
          uf: (c?.unidadeOrgao?.ufSigla || it?.uf || null) as string | null,
          porte: null,
          data: c?.dataAssinatura || c?.dataPublicacaoPncp || it?.data_publicacao_pncp || null,
          valorHomologado: Number(c?.valorGlobal || c?.valorInicial || 0),
          objeto: String(c?.objetoContrato || it?.description || '').trim(),
          orgao: orgaoReal,
          orgaoNome: orgaoReal,
          origemAmostra: 'VENCEDOR_OBJETO_PNCP',
        };
      })
    );

    return detalhes
      .filter((d): d is PromiseFulfilledResult<any> => d.status === 'fulfilled' && Boolean(d.value))
      .map((d) => d.value);
  } catch {
    return [];
  }
}
