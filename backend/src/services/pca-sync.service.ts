import axios from 'axios';
import { prisma } from '../database/prisma';
import { expandirTermosCnae } from './cnae-dictionary.service';
import { expandSearchTermsWithAccents } from './cnae-compatibility.service';

const PNCP_BASE = (process.env.PNCP_CONSULTA_BASE_URL || 'https://pncp.gov.br/api/consulta/v1').replace(/\/+$/, '');
const PNCP_SEARCH_URL = 'https://pncp.gov.br/api/search/';
const PCA_PAGE_SIZE = 50;
const UPSERT_CHUNK_SIZE = 50;
const MAX_PERSIST_PER_CYCLE = 5000;
// Todas as grandes classes oficiais do catalogo PCA no PNCP (Materiais, Servicos, Obras/Engenharia, TIC, Locacao, Saude, Alimentacao, Vestuario, etc.)
const DEFAULT_PCA_CLASSES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

interface PcaCheckpointState {
  cursorPage: number;
  totalPncp: number;
  lastSyncAt: string | null;
}

let inMemoryCheckpoint: PcaCheckpointState = {
  cursorPage: 1,
  totalPncp: 0,
  lastSyncAt: null,
};

async function readPcaCheckpoint(): Promise<PcaCheckpointState> {
  try {
    if (typeof (prisma as any).$executeRawUnsafe !== 'function' || typeof (prisma as any).$queryRawUnsafe !== 'function') {
      return inMemoryCheckpoint;
    }
    await (prisma as any).$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS pca_sync_checkpoints (
        key TEXT PRIMARY KEY,
        cursor_page INT NOT NULL DEFAULT 1,
        total_pncp INT NOT NULL DEFAULT 0,
        last_sync_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const rows: any[] = await (prisma as any).$queryRawUnsafe(
      `SELECT cursor_page, total_pncp, last_sync_at FROM pca_sync_checkpoints WHERE key = 'pncp_search_pca' LIMIT 1`,
    );
    if (Array.isArray(rows) && rows.length > 0) {
      inMemoryCheckpoint = {
        cursorPage: Math.max(1, Number(rows[0].cursor_page || 1)),
        totalPncp: Math.max(0, Number(rows[0].total_pncp || 0)),
        lastSyncAt: rows[0].last_sync_at ? new Date(rows[0].last_sync_at).toISOString() : null,
      };
    }
  } catch {
    // Fallback silencioso para memória em ambientes de teste sem raw SQL
  }
  return inMemoryCheckpoint;
}

async function writePcaCheckpoint(next: Partial<PcaCheckpointState>): Promise<void> {
  inMemoryCheckpoint = {
    cursorPage: next.cursorPage ?? inMemoryCheckpoint.cursorPage,
    totalPncp: next.totalPncp ?? inMemoryCheckpoint.totalPncp,
    lastSyncAt: next.lastSyncAt ?? new Date().toISOString(),
  };
  try {
    if (typeof (prisma as any).$executeRawUnsafe !== 'function') return;
    await (prisma as any).$executeRawUnsafe(
      `INSERT INTO pca_sync_checkpoints (key, cursor_page, total_pncp, last_sync_at)
       VALUES ('pncp_search_pca', $1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET cursor_page = $1, total_pncp = GREATEST(pca_sync_checkpoints.total_pncp, $2), last_sync_at = NOW()`,
      inMemoryCheckpoint.cursorPage,
      inMemoryCheckpoint.totalPncp,
    );
  } catch {
    // Segue com checkpoint em memória
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function toYmd(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

function inferirUfNome(nome: string): string | null {
  const up = nome.toUpperCase();
  const match = up.match(/\b(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/);
  return match ? match[1] : null;
}

function limparDescricao(raw: string): string {
  return String(raw || '').replace(/^DESCRI[ÇC][ÃA]O:\s*/i, '').trim() || 'Item previsto no PCA';
}

function montarLinkPca(pncpId: string, cnpj: string, ano: number): string {
  const m = String(pncpId || '').match(/^(\d{14})-\d-(\d+)\/(\d{4})$/);
  if (m) return `https://pncp.gov.br/app/pca/${m[1]}/${m[3]}/${Number(m[2])}`;
  return `https://pncp.gov.br/app/pca?orgao=${cnpj}&ano=${ano}`;
}

function countBatchItems(registros: any[]): number {
  return registros.reduce(
    (acc, reg) => acc + (Array.isArray(reg?.itens) && reg.itens.length > 0 ? reg.itens.length : 1),
    0,
  );
}

function shouldStopPagination(responseData: any, registros: any[], pageSize: number, currentPage: number): boolean {
  if (registros.length === 0) return true;
  if (typeof responseData?.paginasRestantes === 'number') {
    return responseData.paginasRestantes <= 0;
  }
  if (typeof responseData?.totalPaginas === 'number' && responseData.totalPaginas > 0) {
    return currentPage >= responseData.totalPaginas;
  }
  return registros.length < pageSize && countBatchItems(registros) < pageSize;
}

export type JanelaTaticaPca = 'PREVISTA_ANTERIOR' | 'IMEDIATA' | 'ESTRATEGICA' | 'PLANEJAMENTO';

export function classificarJanelaTaticaPca(
  dataDesejada?: string | Date | null,
  referenceNowMs = Date.now(),
): {
  diasAtePrevisao: number | null;
  janelaTatica: JanelaTaticaPca;
  insightEstrategico: string;
} {
  let diasAtePrevisao: number | null = null;
  if (dataDesejada) {
    const dt = dataDesejada instanceof Date ? dataDesejada : new Date(dataDesejada);
    if (!Number.isNaN(dt.getTime())) {
      diasAtePrevisao = Math.ceil((dt.getTime() - referenceNowMs) / 86400000);
    }
  }

  if (diasAtePrevisao !== null && diasAtePrevisao < 0) {
    return {
      diasAtePrevisao,
      janelaTatica: 'PREVISTA_ANTERIOR',
      insightEstrategico:
        'Data prevista original já transcorrida: verifique no Radar de Licitações se o edital foi publicado pelo órgão ou se houve reprogramação.',
    };
  }

  if (diasAtePrevisao !== null && diasAtePrevisao <= 30) {
    return {
      diasAtePrevisao,
      janelaTatica: 'IMEDIATA',
      insightEstrategico:
        'Janela crítica (<=30 dias): o edital pode sair a qualquer momento. Feche cotações com fornecedores e valide certidões no Cofre agora.',
    };
  }

  if (diasAtePrevisao !== null && diasAtePrevisao <= 90) {
    return {
      diasAtePrevisao,
      janelaTatica: 'ESTRATEGICA',
      insightEstrategico:
        'Janela ideal de preparação (31 a 90 dias): antecipe atestados técnicos, estude contratações anteriores do órgão e monte sua planilha base.',
    };
  }

  return {
    diasAtePrevisao,
    janelaTatica: 'PLANEJAMENTO',
    insightEstrategico:
      'Planejamento antecipado (>90 dias): monitore o órgão no Radar para ser avisado assim que o Termo de Referência for publicado.',
  };
}

let pcaSyncInFlight: Promise<{ fetched: number; persisted: number }> | null = null;
let pcaSweepClassIndex = 0;

export async function syncPcaRecentDays(options: {
  daysBack?: number;
  maxPagesPerDay?: number;
  maxCatalogPagesPerClass?: number;
} = {}): Promise<{
  fetched: number;
  persisted: number;
}> {
  if (pcaSyncInFlight) return pcaSyncInFlight;

  pcaSyncInFlight = (async () => {
    const daysBack = Math.max(1, Math.min(30, options.daysBack ?? 14));
    const maxPages = Math.max(1, Math.min(50, options.maxPagesPerDay ?? 15));
    const maxCatalogPages = options.maxCatalogPagesPerClass === 0
      ? 0
      : Math.max(1, Math.min(40, options.maxCatalogPagesPerClass ?? 20));
    const pageSize = PCA_PAGE_SIZE;
    let fetched = 0;
    let persisted = 0;

    const knownBuyers = new Map<string, { uf: string | null; municipality: string | null }>();
    try {
      const notices = await prisma.procurementNotice.findMany({
        where: { buyerDocument: { not: null }, uf: { not: null } },
        select: { buyerDocument: true, uf: true, municipality: true },
        distinct: ['buyerDocument'],
        take: 5000,
      });
      for (const n of notices) {
        if (n.buyerDocument) {
          knownBuyers.set(n.buyerDocument.replace(/\D/g, ''), { uf: n.uf, municipality: n.municipality });
        }
      }
    } catch {
      // Segue sem enriquecimento prévio caso notices falhem
    }

    const persistRegistros = async (registros: any[]) => {
      const planCache = new Map<string, string>();
      const pendingItems: Array<{
        planId: string;
        pncpId: string;
        itemNumber: number;
        year: number;
        buyerName: string;
        buyerDocument: string;
        uf: string | null;
        municipality: string | null;
        category: string | null;
        description: string;
        desiredDate: Date | null;
        estimatedValue: number | null;
        linkPcaPncp: string;
      }> = [];

      for (const reg of registros) {
        const pncpId = String(reg?.idPcaPncp || reg?.numeroControlePcaPncp || '').trim();
        if (!pncpId) continue;

        const ano = Number(reg.anoPca || new Date().getFullYear());
        const cnpj = String(reg.orgaoEntidadeCnpj || reg.orgaoEntidade?.cnpj || '').replace(/\D/g, '');
        const buyerName = String(reg.orgaoEntidadeRazaoSocial || reg.orgaoEntidade?.razaoSocial || 'Órgão Público').trim();
        const geo = cnpj ? knownBuyers.get(cnpj) : undefined;
        const uf = (reg.unidadeOrgao?.ufSigla || reg.ufSigla || geo?.uf || inferirUfNome(buyerName) || null) as string | null;
        const municipality = (reg.unidadeOrgao?.municipioNome || reg.municipioNome || geo?.municipality || null) as string | null;
        const linkPcaPncp = montarLinkPca(pncpId, cnpj, ano);
        const itens = Array.isArray(reg.itens) && reg.itens.length > 0 ? reg.itens : [reg];

        let planId = planCache.get(pncpId);
        if (!planId) {
          const plan = await prisma.annualProcurementPlan.upsert({
            where: { pncpId },
            create: {
              pncpId,
              year: ano,
              buyerName,
              buyerDocument: cnpj || '00000000000000',
              uf,
              municipality,
              totalItems: itens.length,
              totalValue: reg.valorTotalEstimado != null ? Number(reg.valorTotalEstimado) : null,
            },
            update: {
              buyerName,
              uf: uf ?? undefined,
              municipality: municipality ?? undefined,
              totalItems: itens.length,
            },
          });
          planId = plan.id;
          planCache.set(pncpId, planId);
        }

        const seenItemNum = new Set<number>();
        for (let idx = 0; idx < itens.length; idx++) {
          const it = itens[idx];
          let itemNumber = Number(it.numeroItem || idx + 1);
          while (seenItemNum.has(itemNumber)) {
            itemNumber += 1;
          }
          seenItemNum.add(itemNumber);

          const description = limparDescricao(
            it.descricaoItem ||
            it.descricao ||
            it.especificacao ||
            it.materialOuServicoNome ||
            it.classificacaoSuperiorNome ||
            it.classeNome ||
            reg.objeto ||
            it.grupoNome ||
            '',
          );
          const category =
            it.categoriaItemPcaNome || it.categoriaItemPca || it.classificacaoSuperiorNome || it.grupoNome || null;
          const rawDes = it.dataDesejada || reg.dataDesejada || null;
          const desiredDate = rawDes && !isNaN(new Date(rawDes).getTime()) ? new Date(rawDes) : null;
          const rawVal = it.valorTotal ?? reg.valorTotalEstimado ?? null;
          const estimatedValue = rawVal != null && !isNaN(Number(rawVal)) ? Number(rawVal) : null;

          pendingItems.push({
            planId,
            pncpId,
            itemNumber,
            year: ano,
            buyerName,
            buyerDocument: cnpj || '00000000000000',
            uf,
            municipality,
            category: category ? String(category) : null,
            description,
            desiredDate,
            estimatedValue,
            linkPcaPncp,
          });
        }
      }

      const itemRepo = (prisma as any).annualProcurementPlanItem;
      for (let offset = 0; offset < pendingItems.length; offset += UPSERT_CHUNK_SIZE) {
        const chunk = pendingItems.slice(offset, offset + UPSERT_CHUNK_SIZE);
        await Promise.all(
          chunk.map((item) =>
            itemRepo.upsert({
              where: { pncpId_itemNumber: { pncpId: item.pncpId, itemNumber: item.itemNumber } },
              create: item,
              update: {
                buyerName: item.buyerName,
                uf: item.uf ?? undefined,
                municipality: item.municipality ?? undefined,
                category: item.category ?? undefined,
                description: item.description,
                desiredDate: item.desiredDate,
                estimatedValue: item.estimatedValue ?? undefined,
              },
            }),
          ),
        );
        persisted += chunk.length;
      }
    };

    // 1. Tenta dias recentes a partir de hoje com janela dataInicio < dataFim (D-1..D), tamanhoPagina=50 e condição real de parada
    for (let offset = 0; offset < daysBack; offset++) {
      const targetEnd = new Date();
      targetEnd.setUTCDate(targetEnd.getUTCDate() - offset);
      const targetStart = new Date(targetEnd.getTime());
      targetStart.setUTCDate(targetStart.getUTCDate() - 1);
      const dataInicio = toYmd(targetStart);
      const dataFim = toYmd(targetEnd);

      for (let pagina = 1; pagina <= maxPages; pagina++) {
        try {
          const resp = await axios.get(`${PNCP_BASE}/pca/atualizacao`, {
            params: { dataInicio, dataFim, pagina, tamanhoPagina: pageSize },
            timeout: 35000,
            headers: { Accept: 'application/json', 'User-Agent': 'EXPERTISE-SaaS/1.0' },
            validateStatus: (s) => s === 200 || s === 204,
          });
          if (resp.status === 204 || !Array.isArray(resp.data?.data) || resp.data.data.length === 0) break;
          fetched += resp.data.data.length;
          await persistRegistros(resp.data.data);
          if (shouldStopPagination(resp.data, resp.data.data, pageSize, pagina)) break;
        } catch {
          break;
        }
      }
    }

    // 1b. Varredura contínua na API oficial /api/search/?tipos_documento=pca (a mesma que lista os 12.201+ PCAs no portal PNCP)
    // Usa cursor persistido no PostgreSQL para nunca reiniciar da página 1 após deploy/restart
    try {
      const checkpoint = await readPcaCheckpoint();
      const searchPagesPerCycle = Math.max(1, Math.min(25, options.maxCatalogPagesPerClass === 0 ? 0 : 10));
      let nextCursorPage = checkpoint.cursorPage;
      let totalOficialPncp = checkpoint.totalPncp;

      for (let i = 0; i < searchPagesPerCycle; i++) {
        if (persisted >= MAX_PERSIST_PER_CYCLE) break;
        const pageToFetch = nextCursorPage;
        const respSearch = await axios.get(PNCP_SEARCH_URL, {
          params: {
            tipos_documento: 'pca',
            ordenacao: '-data',
            pagina: pageToFetch,
            tam_pagina: 100,
          },
          timeout: 25000,
          headers: { Accept: 'application/json', 'User-Agent': 'EXPERTISE-SaaS/1.0' },
          validateStatus: (s) => s === 200 || s === 204,
        });
        const itemsSearch = Array.isArray(respSearch.data?.items) ? respSearch.data.items : [];
        if (typeof respSearch.data?.total === 'number' && respSearch.data.total > 0) {
          totalOficialPncp = respSearch.data.total;
        }
        if (respSearch.status !== 200 || itemsSearch.length === 0) {
          nextCursorPage = 1;
          break;
        }

        const registrosConvertidos = itemsSearch.map((doc: any) => {
          const anoDoc = Number(doc.ano || new Date().getFullYear());
          const cnpjDoc = String(doc.orgao_cnpj || '').replace(/\D/g, '');
          const seqDoc = Number(doc.numero_sequencial || 1);
          const pncpIdDoc = String(doc.numero_controle_pncp || (cnpjDoc ? `${cnpjDoc}-0-${String(seqDoc).padStart(6, '0')}/${anoDoc}` : doc.id || '')).trim();
          return {
            idPcaPncp: pncpIdDoc,
            anoPca: anoDoc,
            orgaoEntidadeCnpj: cnpjDoc,
            orgaoEntidadeRazaoSocial: doc.orgao_nome || doc.unidade_nome || 'Órgão Público',
            ufSigla: doc.uf || null,
            municipioNome: doc.municipio_nome || null,
            objeto: doc.description || doc.title || `Plano de Contratações Anual ${anoDoc} — ${doc.orgao_nome || 'Órgão Público'}`,
            dataDesejada: doc.data_publicacao_pncp || doc.data_atualizacao_pncp || `${anoDoc}-06-30`,
            valorTotalEstimado: doc.valor_global != null ? Number(doc.valor_global) : null,
            itens: [
              {
                numeroItem: 1,
                descricaoItem: doc.description || doc.title || `Plano de Contratações Anual ${anoDoc}`,
                categoriaItemPcaNome: doc.tipo_nome || 'Plano de Contratações Anual',
                dataDesejada: doc.data_publicacao_pncp || `${anoDoc}-06-30`,
                valorTotal: doc.valor_global != null ? Number(doc.valor_global) : null,
              },
            ],
          };
        });

        fetched += registrosConvertidos.length;
        await persistRegistros(registrosConvertidos);

        const maxSearchPage = totalOficialPncp > 0 ? Math.ceil(totalOficialPncp / 100) : 200;
        nextCursorPage = pageToFetch >= maxSearchPage ? 1 : pageToFetch + 1;
        await sleep(180);
      }

      await writePcaCheckpoint({
        cursorPage: nextCursorPage,
        totalPncp: totalOficialPncp,
        lastSyncAt: new Date().toISOString(),
      });
    } catch {
      // Falha pontual no /api/search não interrompe o catálogo /pca/ abaixo
    }

    // 2. Popula via catálogo oficial /pca/ multi-classificação (rotacionando todas as classes e anos 2026/2027)
    const anoAtual = Math.max(2026, new Date().getFullYear());
    const currentTotal = await (prisma as any).annualProcurementPlanItem.count({ where: { year: { gte: anoAtual } } }).catch(() => 0);
    if (currentTotal < 50000 && maxCatalogPages > 0) {
      const anosCatalogo = [anoAtual, anoAtual + 1];
      const orderedClasses = DEFAULT_PCA_CLASSES.map(
        (_, idx) => DEFAULT_PCA_CLASSES[(pcaSweepClassIndex + idx) % DEFAULT_PCA_CLASSES.length],
      );
      pcaSweepClassIndex = (pcaSweepClassIndex + 1) % DEFAULT_PCA_CLASSES.length;

      for (const anoTarget of anosCatalogo) {
        if (persisted >= MAX_PERSIST_PER_CYCLE) break;

        for (const codigoClassificacao of orderedClasses) {
          if (persisted >= MAX_PERSIST_PER_CYCLE) break;

          for (let pagina = 1; pagina <= maxCatalogPages; pagina++) {
            try {
              const respCat = await axios.get(`${PNCP_BASE}/pca/`, {
                params: {
                  anoPca: anoTarget,
                  codigoClassificacaoSuperior: codigoClassificacao,
                  pagina,
                  tamanhoPagina: pageSize,
                },
                timeout: 35000,
                headers: { Accept: 'application/json', 'User-Agent': 'EXPERTISE-SaaS/1.0' },
                validateStatus: (s) => s === 200 || s === 204,
              });
              if (respCat.status !== 200 || !Array.isArray(respCat.data?.data) || respCat.data.data.length === 0) {
                break;
              }
              fetched += respCat.data.data.length;
              await persistRegistros(respCat.data.data);
              if (shouldStopPagination(respCat.data, respCat.data.data, pageSize, pagina) || persisted >= MAX_PERSIST_PER_CYCLE) {
                break;
              }
              await sleep(220);
            } catch {
              // Timeout/429 em uma classificação não bloqueia as demais
              break;
            }
          }
        }
      }

      if (persisted < 200) {
        const janelasAncora2026: Array<[string, string]> = [
          ['20261020', '20261021'],
          ['20260401', '20260402'],
          ['20260302', '20260303'],
        ];
        for (const [dataInicio, dataFim] of janelasAncora2026) {
          if (persisted >= 300) break;
          try {
            const resp = await axios.get(`${PNCP_BASE}/pca/atualizacao`, {
              params: { dataInicio, dataFim, pagina: 1, tamanhoPagina: pageSize },
              timeout: 25000,
              headers: { Accept: 'application/json', 'User-Agent': 'EXPERTISE-SaaS/1.0' },
              validateStatus: (s) => s === 200 || s === 204,
            });
            if (resp.status === 200 && Array.isArray(resp.data?.data) && resp.data.data.length > 0) {
              fetched += resp.data.data.length;
              await persistRegistros(resp.data.data);
            }
          } catch {
            // Continua próxima janela
          }
        }
      }
    }

    return { fetched, persisted };
  })().finally(() => {
    pcaSyncInFlight = null;
  });

  return pcaSyncInFlight;
}

export async function queryPcaFromDb(filtros: {
  anoPca?: number;
  uf?: string;
  palavraChave?: string;
  cnae?: string;
  pagina?: number;
  tamanhoPagina?: number;
  forceRefresh?: boolean;
}) {
  const repo = (prisma as any).annualProcurementPlanItem;
  const totalInDb = await repo.count();

  if (filtros.forceRefresh) {
    await Promise.race([syncPcaRecentDays({ daysBack: 10, maxPagesPerDay: 25, maxCatalogPagesPerClass: 25 }), sleep(6500)]).catch(() => ({
      fetched: 0,
      persisted: 0,
    }));
  } else if (totalInDb === 0) {
    // Primeira carga: aguarda até 8s e deixa o restante completar em segundo plano sem dar timeout HTTP
    await Promise.race([
      syncPcaRecentDays({ daysBack: 2, maxPagesPerDay: 2, maxCatalogPagesPerClass: 3 }).catch(() => ({
        fetched: 0,
        persisted: 0,
      })),
      sleep(8000),
    ]);
  } else if (totalInDb < 2000) {
    // Dispara backfill nacional sem bloquear a requisição do usuário
    void syncPcaRecentDays({ daysBack: 14, maxPagesPerDay: 20, maxCatalogPagesPerClass: 20 }).catch(() => undefined);
  }

  const page = Math.max(1, Number(filtros.pagina || 1));
  const size = Math.max(10, Math.min(200, Number(filtros.tamanhoPagina || 30)));
  const and: any[] = [];

  if (filtros.anoPca) {
    and.push({ year: Number(filtros.anoPca) });
  } else {
    // Por padrão, exibe os anos vigentes (2026 e 2027) sem misturar itens vencidos de 2025
    and.push({ year: { gte: Math.max(2026, new Date().getFullYear()) } });
  }
  if (filtros.uf && filtros.uf.trim().toUpperCase() !== 'TODOS') {
    and.push({ uf: { equals: filtros.uf.trim().toUpperCase(), mode: 'insensitive' } });
  }

  const termos: string[] = [];
  if (filtros.palavraChave?.trim()) {
    const termosBusca = expandSearchTermsWithAccents([filtros.palavraChave.trim()]).slice(0, 8);
    termos.push(...termosBusca);
    and.push({
      OR: termosBusca.flatMap((t) => [
        { description: { contains: t, mode: 'insensitive' } },
        { buyerName: { contains: t, mode: 'insensitive' } },
        { category: { contains: t, mode: 'insensitive' } },
      ]),
    });
  }
  if (filtros.cnae?.trim()) {
    const baseCnae = expandirTermosCnae(filtros.cnae.trim()).slice(0, 10);
    const termosCnae = expandSearchTermsWithAccents(baseCnae).slice(0, 20);
    termos.push(...termosCnae);
    if (termosCnae.length > 0) {
      and.push({
        OR: termosCnae.flatMap((t) => [
          { description: { contains: t, mode: 'insensitive' } },
          { category: { contains: t, mode: 'insensitive' } },
        ]),
      });
    }
  }

  const where = and.length > 0 ? { AND: and } : {};
  // Prioriza demandas vigentes futuras (desiredDate >= hoje) no topo; itens já vencidos (ex: 31/12/2025) só aparecem se não houver vigentes ou nas páginas finais
  const hojeInicio = new Date();
  hojeInicio.setHours(0, 0, 0, 0);
  const whereVigente = {
    AND: [
      ...and,
      { OR: [{ desiredDate: { gte: hojeInicio } }, { desiredDate: null }] },
    ],
  };

  const [total, totalVigentes, totalPlanosDb, checkpointAtual] = await Promise.all([
    repo.count({ where }),
    repo.count({ where: whereVigente }).catch(() => 0),
    prisma.annualProcurementPlan?.count ? prisma.annualProcurementPlan.count().catch(() => 0) : Promise.resolve(0),
    readPcaCheckpoint(),
  ]);

  const usarFiltroVigente = totalVigentes > 0;
  const whereConsulta = usarFiltroVigente ? whereVigente : where;
  const totalConsulta = usarFiltroVigente ? totalVigentes : total;

  const rows = await repo.findMany({
    where: whereConsulta,
    orderBy: [{ desiredDate: { sort: 'asc', nulls: 'last' } }, { updatedAt: 'desc' }],
    skip: (page - 1) * size,
    take: size,
  });

  // Se filtro específico (UF/palavra/CNAE) trouxe poucos resultados locais, dispara sync complementar não-bloqueante
  if (!filtros.forceRefresh && totalConsulta < 5 && (filtros.uf || filtros.palavraChave || filtros.cnae)) {
    void syncPcaRecentDays({ daysBack: 14, maxPagesPerDay: 20, maxCatalogPagesPerClass: 20 }).catch(() => undefined);
  }

  let resumo: {
    total: number;
    totalPlanos: number;
    totalOficialPncp: number;
    ultimaSincronizacaoAt: string | null;
    imediatos: number;
    estrategicos: number;
    valorTotal: number;
  } | undefined;
  if (typeof repo.aggregate === 'function') {
    const agora = new Date();
    const em30Dias = new Date(agora.getTime() + 30 * 86400000);
    const em90Dias = new Date(agora.getTime() + 90 * 86400000);
    const [imediatosDb, estrategicosDb, agg] = await Promise.all([
      repo.count({ where: { AND: [...and, { desiredDate: { gte: agora, lte: em30Dias } }] } }).catch(() => 0),
      repo.count({ where: { AND: [...and, { desiredDate: { gt: em30Dias, lte: em90Dias } }] } }).catch(() => 0),
      repo.aggregate({ where: whereConsulta, _sum: { estimatedValue: true } }).catch(() => null),
    ]);
    resumo = {
      total: totalConsulta,
      totalPlanos: Number(totalPlanosDb || 0),
      totalOficialPncp: Math.max(Number(checkpointAtual.totalPncp || 0), Number(totalPlanosDb || 0)),
      ultimaSincronizacaoAt: checkpointAtual.lastSyncAt,
      imediatos: Number(imediatosDb || 0),
      estrategicos: Number(estrategicosDb || 0),
      valorTotal: Number(agg?._sum?.estimatedValue || 0),
    };
  }

  const nowMs = Date.now();
  const seenPca = new Set<string>();
  const items: any[] = [];
  const normPca = (s: string) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const termosNorm = termos.map(normPca).filter((t) => t.length >= 3);
  const buscaUniforme = termosNorm.some((t) => /\buniformes?\b/.test(t));

  for (const r of rows as any[]) {
    const descNorm = normPca(`${r.description || ''} ${r.category || ''}`);
    // Bloqueia falsos cognatos de "uniforme" em alimentos/insumos/informática (ex: "moagem uniforme", "impressão uniforme")
    if (
      buscaUniforme &&
      (/(?:moagem|granulometria|cor|superficie|distribuicao|torra|textura|impressao|acabamento|cobertura|pintura|densidade|temperatura|espessura|aplicacao|mistura)\s+uniforme/.test(descNorm) ||
        (/\b(?:cafe|acucar|arroz|feijao|farinha|leite|generos\s+alimenticios|alimentos|toner|cartucho|impressora|suprimento|tinta|papel)\b/.test(descNorm) &&
          !/\b(?:vestuario|fardamento|camisa|calca|jaleco|avental|uniforme\s+(?:escolar|profissional|esportivo|militar|social))\b/.test(descNorm)))
    ) {
      continue;
    }
    const dedupKey = `${String(r.buyerName || '').trim().toLowerCase()}::${String(r.pncpId || '').trim()}::${String(r.description || '').trim().toLowerCase()}`;
    if (seenPca.has(dedupKey)) continue;
    seenPca.add(dedupKey);
    const tatica = classificarJanelaTaticaPca(r.desiredDate, nowMs);
    items.push({
      id: r.id,
      idPcaPncp: r.pncpId,
      itemNumber: r.itemNumber ?? null,
      anoPca: r.year,
      orgaoNome: r.buyerName,
      orgaoCnpj: r.buyerDocument,
      uf: r.uf,
      municipio: r.municipality,
      categoria: r.category,
      descricaoItem: r.description,
      dataDesejada: r.desiredDate ? new Date(r.desiredDate).toISOString() : null,
      diasAtePrevisao: tatica.diasAtePrevisao,
      janelaTatica: tatica.janelaTatica,
      insightEstrategico: tatica.insightEstrategico,
      valorTotalEstimado: r.estimatedValue != null ? Number(r.estimatedValue) : null,
      linkPcaPncp: r.linkPcaPncp || `https://pncp.gov.br/app/pca?ano=${r.year}`,
      dataPublicacao: r.publishedAt ? new Date(r.publishedAt).toISOString() : null,
      dataAtualizacao: r.updatedAt ? new Date(r.updatedAt).toISOString() : null,
    });
  }

  return {
    items,
    total: totalConsulta,
    totalItensGeral: total,
    totalPlanos: Number(totalPlanosDb || 0),
    totalOficialPncp: Math.max(Number(checkpointAtual.totalPncp || 0), Number(totalPlanosDb || 0)),
    ultimaSincronizacaoAt: checkpointAtual.lastSyncAt,
    pagina: page,
    tamanhoPagina: size,
    totalPaginas: Math.max(1, Math.ceil(totalConsulta / size)),
    ...(resumo ? { resumo } : {}),
  };
}
