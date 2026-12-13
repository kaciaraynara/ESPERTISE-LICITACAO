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

export async function consultarComprasGovContratos(cnpj: string): Promise<Array<{
  id: string;
  orgao: string;
  objeto: string;
  valor: number;
  dataAssinatura: string | null;
  modalidade: string;
}>> {
  const limpo = cnpj.replace(/\D/g, '');
  if (limpo.length !== 14) return [];
  try {
    const hoje = new Date();
    const inicio = new Date(hoje.getTime() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const fim = hoje.toISOString().slice(0, 10);
    const url = `https://dadosabertos.compras.gov.br/modulo-contratacoes/3_consultarResultadoItensContratacoes_PNCP_14133?pagina=1&tamanhoPagina=20&dataResultadoPncpInicial=${inicio}&dataResultadoPncpFinal=${fim}&niFornecedor=${limpo}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return [];
    const json: any = await r.json();
    const lista = Array.isArray(json?.resultado) ? json.resultado : [];
    return lista.map((c: any, idx: number) => ({
      id: String(c.idCompra || c.numeroControlePNCPCompra || `comprasgov-${idx}`),
      orgao: String(c.orgaoEntidadeRazaoSocial || c.unidadeOrgaoNomeUnidade || (c.orgaoEntidadeCnpj ? `Órgão CNPJ ${c.orgaoEntidadeCnpj}` : 'Órgão Público')),
      objeto: String(c.descricaoItem || c.nomeMaterialOuServico || c.numeroControlePNCPCompra || 'Item homologado PNCP/Compras.gov'),
      valor: Number(c.valorTotalHomologado || c.valorUnitarioHomologado || 0),
      dataAssinatura: c.dataResultado || c.dataResultadoPncp || null,
      modalidade: String(c.modalidadeNome || c.modalidadeCompra || 'Pregão Eletrônico / PNCP 14.133'),
    }));
  } catch {
    return [];
  }
}

export async function consultarCguCeisCnep(cnpj: string): Promise<{
  status: string;
  alerta: boolean;
  registros: number;
}> {
  const token = extractTransparenciaToken(process.env.TRANSPARENCIA_API_TOKEN || process.env.PORTAL_TRANSPARENCIA_TOKEN);
  if (!token) {
    return { status: 'Token Portal da Transparencia pendente', alerta: false, registros: 0 };
  }
  const limpo = cnpj.replace(/\D/g, '');
  try {
    const [rCeis, rCnep] = await Promise.all([
      fetch(`https://api.portaldatransparencia.gov.br/api-de-dados/ceis?codigoSancionado=${limpo}&pagina=1`, {
        headers: { 'chave-api-dados': token },
        signal: AbortSignal.timeout(5000),
      }),
      fetch(`https://api.portaldatransparencia.gov.br/api-de-dados/cnep?codigoSancionado=${limpo}&pagina=1`, {
        headers: { 'chave-api-dados': token },
        signal: AbortSignal.timeout(5000),
      }),
    ]);
    const ceis = rCeis.ok ? await rCeis.json() : [];
    const cnep = rCnep.ok ? await rCnep.json() : [];
    const total = (Array.isArray(ceis) ? ceis.length : 0) + (Array.isArray(cnep) ? cnep.length : 0);
    return {
      status: total > 0 ? `${total} registro(s) no CEIS/CNEP` : 'Nada consta no CEIS/CNEP',
      alerta: total > 0,
      registros: total,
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


export async function descobrirConcorrentesPorCnae(cnae: string, uf?: string) {
  const codigoCnae = String(cnae || '').replace(/\D/g, '').slice(0, 7);
  if (codigoCnae.length < 7) return [];

  const buscarFornecedores = async (pagina: number, filtroUf?: string) => {
    try {
      const url = `https://dadosabertos.compras.gov.br/modulo-fornecedor/1_consultarFornecedor?pagina=${pagina}&tamanhoPagina=25&codigoCnae=${codigoCnae}&ativo=true${filtroUf ? '&uf=' + encodeURIComponent(filtroUf) : ''}`;
      const r = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!r.ok) return [];
      const json: any = await r.json();
      return Array.isArray(json?.resultado) ? json.resultado : [];
    } catch {
      return [];
    }
  };

  try {
    const [pag1Uf, pag2Uf] = await Promise.all([
      buscarFornecedores(1, uf),
      buscarFornecedores(2, uf),
    ]);
    let bruto = [...pag1Uf, ...pag2Uf];
    if (bruto.length < 8 && uf) {
      const pag1Nac = await buscarFornecedores(1);
      bruto = [...bruto, ...pag1Nac];
    }

    const mapa = new Map<string, any>();
    for (const f of bruto) {
      const cnpj = String(f.cnpj || f.niFornecedor || '').replace(/\D/g, '');
      if (cnpj.length !== 14 || mapa.has(cnpj)) continue;
      mapa.set(cnpj, {
        cnpj,
        razaoSocial: String(f.nomeRazaoSocialFornecedor || f.nome || f.razaoSocial || f.nomeFantasia || 'Fornecedor Habilitado').trim(),
        uf: f.ufSigla || f.uf || f.siglaUf || uf || null,
        municipio: f.nomeMunicipio || f.municipio || null,
        porte: f.porteEmpresaNome || f.porteEmpresa || f.porte || null,
        cnae: codigoCnae,
        totalVitorias: 0,
        valorTotal: 0,
      });
    }

    const candidatos = Array.from(mapa.values()).slice(0, 15);

    // Processa em lotes de 3 para nao sofrer bloqueio por excesso de requisicoes na Receita Federal
    for (let i = 0; i < candidatos.length; i += 3) {
      const lote = candidatos.slice(i, i + 3);
      await Promise.allSettled(
        lote.map(async (cand) => {
          const [cg] = await Promise.allSettled([
            consultarComprasGovContratos(cand.cnpj),
          ]);

          const listaCg = cg.status === 'fulfilled' && Array.isArray(cg.value) ? cg.value : [];

          let histLocalCount = 0;
          let histLocalValor = 0;
          try {
            const histRows = await prisma.biddingHistory.findMany({
              where: { bidderDocument: cand.cnpj, isWinner: true },
              select: { bidValue: true },
              take: 50,
            });
            histLocalCount = histRows.length;
            histLocalValor = histRows.reduce((s, r) => s + Number(r.bidValue || 0), 0);
          } catch {
            // Banco indisponivel em teste unitario isolado
          }

          const valCg = listaCg.reduce((s: number, x: any) => s + Number(x.valor || 0), 0);

          cand.totalVitorias = Math.max(listaCg.length, histLocalCount);
          cand.valorTotal = Math.round(Math.max(valCg, histLocalValor) * 100) / 100;
          cand.origemAmostra = cand.totalVitorias > 0 ? 'PNCP_COMPRASGOV_REAL' : 'SICAF_CADASTRO';

          // Verifica situacao cadastral real na RFB (BrasilAPI -> MinhaReceita -> CNPJ.ws)
          try {
            for (const rfbUrl of [
              `https://brasilapi.com.br/api/cnpj/v1/${cand.cnpj}`,
              `https://minhareceita.org/${cand.cnpj}`,
              `https://publica.cnpj.ws/cnpj/${cand.cnpj}`,
            ]) {
              const rRfb = await fetch(rfbUrl, {
                headers: { Accept: 'application/json', 'User-Agent': 'Expertise-Licitatoria/2.0' },
                signal: AbortSignal.timeout(4500),
              });
              if (rRfb.ok) {
                const rfbJson: any = await rRfb.json();
                const sitRaw = rfbJson?.descricao_situacao_cadastral || rfbJson?.estabelecimento?.situacao_cadastral;
                if (rfbJson && (rfbJson.razao_social || rfbJson.cnpj || sitRaw)) {
                  cand.situacaoCadastral = String(sitRaw || 'ATIVA').toUpperCase();
                  cand.capitalSocial = rfbJson.capital_social != null ? Number(rfbJson.capital_social) : null;
                  break;
                }
              }
            }
          } catch {
            // Segue sem travar
          }
        })
      );
    }

    const ativos = candidatos.filter((c) => {
      const sit = String(c.situacaoCadastral || '').toUpperCase();
      if (!sit) return true;
      return !/BAIXADA|INAPTA|SUSPENSA|NULA/.test(sit);
    });

    return ativos.sort((a, b) => (b.totalVitorias - a.totalVitorias) || (b.valorTotal - a.valorTotal));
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
