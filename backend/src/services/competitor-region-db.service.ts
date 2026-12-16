import { prisma } from '../database/prisma';
import { descobrirConcorrentesPorCnae } from './intelligence.service';

const UF_REGIAO_MAP: Record<string, string> = {
  AC: 'Norte', AM: 'Norte', AP: 'Norte', PA: 'Norte', RO: 'Norte', RR: 'Norte', TO: 'Norte',
  AL: 'Nordeste', BA: 'Nordeste', CE: 'Nordeste', MA: 'Nordeste', PB: 'Nordeste',
  PE: 'Nordeste', PI: 'Nordeste', RN: 'Nordeste', SE: 'Nordeste',
  DF: 'Centro-Oeste', GO: 'Centro-Oeste', MS: 'Centro-Oeste', MT: 'Centro-Oeste',
  ES: 'Sudeste', MG: 'Sudeste', RJ: 'Sudeste', SP: 'Sudeste',
  PR: 'Sul', RS: 'Sul', SC: 'Sul',
};

export function ufParaRegiao(uf?: string | null): string | null {
  const sig = String(uf || '').trim().toUpperCase();
  return UF_REGIAO_MAP[sig] || null;
}

function onlyDigits(v?: string | null): string {
  return String(v || '').replace(/\D/g, '');
}

function isPlaceholderName(name?: string | null): boolean {
  const s = String(name || '').trim();
  if (!s) return true;
  return /^(CNPJ\s|Empresa\s+\d|Fornecedor\s|Vencedor|Participante)/i.test(s);
}

export interface UpsertCompetitorProfileInput {
  cnpj: string;
  razaoSocial?: string | null;
  nomeFantasia?: string | null;
  uf?: string | null;
  municipio?: string | null;
  cnaePrincipal?: string | null;
  cnaeDescricao?: string | null;
  cnaesSecundarios?: string[];
  porte?: string | null;
  capitalSocial?: number | null;
  dataAbertura?: string | null;
  situacaoCadastral?: string | null;
  sociosJson?: any;
  rfbAtualizado?: boolean;
}

export async function upsertCompetitorProfile(input: UpsertCompetitorProfileInput) {
  const cnpj = onlyDigits(input.cnpj);
  if (cnpj.length !== 14) return null;

  const repo = (prisma as any).competitorProfile;
  if (!repo) return null;

  const existing = await repo.findUnique({ where: { cnpj } }).catch(() => null);
  const ufNorm = input.uf ? String(input.uf).trim().toUpperCase().slice(0, 2) : undefined;
  const regiaoNorm = ufNorm ? ufParaRegiao(ufNorm) : undefined;
  const cnaePrincNorm = input.cnaePrincipal ? onlyDigits(input.cnaePrincipal).slice(0, 7) || undefined : undefined;
  const cnaesSecNorm = Array.isArray(input.cnaesSecundarios)
    ? Array.from(new Set(input.cnaesSecundarios.map((c) => onlyDigits(c).slice(0, 7)).filter((c) => c.length >= 4)))
    : undefined;

  const razaoValida =
    input.razaoSocial && !isPlaceholderName(input.razaoSocial)
      ? String(input.razaoSocial).trim()
      : existing?.razaoSocial && !isPlaceholderName(existing.razaoSocial)
        ? existing.razaoSocial
        : String(input.razaoSocial || `CNPJ ${cnpj}`).trim();

  const dataUpdate: any = {
    razaoSocial: razaoValida,
    ...(input.nomeFantasia ? { nomeFantasia: String(input.nomeFantasia).trim() } : {}),
    ...(ufNorm && /^[A-Z]{2}$/.test(ufNorm) ? { uf: ufNorm, regiao: regiaoNorm } : {}),
    ...(input.municipio ? { municipio: String(input.municipio).trim() } : {}),
    ...(cnaePrincNorm ? { cnaePrincipal: cnaePrincNorm } : {}),
    ...(input.cnaeDescricao ? { cnaeDescricao: String(input.cnaeDescricao).trim() } : {}),
    ...(cnaesSecNorm && cnaesSecNorm.length > 0 ? { cnaesSecundarios: cnaesSecNorm } : {}),
    ...(input.porte ? { porte: String(input.porte).trim() } : {}),
    ...(input.capitalSocial != null && Number.isFinite(Number(input.capitalSocial))
      ? { capitalSocial: Number(input.capitalSocial) }
      : {}),
    ...(input.dataAbertura ? { dataAbertura: String(input.dataAbertura).trim() } : {}),
    ...(input.situacaoCadastral ? { situacaoCadastral: String(input.situacaoCadastral).trim() } : {}),
    ...(input.sociosJson ? { sociosJson: input.sociosJson } : {}),
    ...(input.rfbAtualizado ? { rfbAtualizadoEm: new Date() } : {}),
  };

  return repo.upsert({
    where: { cnpj },
    create: {
      cnpj,
      ...dataUpdate,
    },
    update: dataUpdate,
  });
}

export interface SaveParticipationInput {
  cnpjOrgao?: string | null;
  orgaoNome: string;
  ufOrgao?: string | null;
  municipioOrgao?: string | null;
  numeroContratoOuAta?: string | null;
  modalidade?: string | null;
  objeto?: string | null;
  cnaeRelacionado?: string | null;
  valorEstimado?: number | null;
  valorHomologado?: number | null;
  descontoPercentual?: number | null;
  dataEvento?: string | Date | null;
  venceu?: boolean;
  fonte: string;
  urlOrigem?: string | null;
}

export async function saveCompetitorParticipations(
  cnpjFornecedor: string,
  razaoSocial: string | null | undefined,
  items: SaveParticipationInput[],
  profileExtras?: Partial<UpsertCompetitorProfileInput>
) {
  const cnpj = onlyDigits(cnpjFornecedor);
  if (cnpj.length !== 14) return;

  const profile = await upsertCompetitorProfile({
    cnpj,
    razaoSocial,
    ...profileExtras,
  });
  if (!profile) return;

  const partRepo = (prisma as any).competitorParticipation;
  const profRepo = (prisma as any).competitorProfile;
  if (!partRepo || !profRepo) return;

  for (const it of items) {
    const dt = it.dataEvento ? new Date(it.dataEvento) : null;
    const validDt = dt && !Number.isNaN(dt.getTime()) ? dt : null;
    const ano = validDt ? validDt.getFullYear() : null;
    const ufOrg = it.ufOrgao ? String(it.ufOrgao).trim().toUpperCase().slice(0, 2) : null;
    const regOrg = ufOrg ? ufParaRegiao(ufOrg) : null;
    const numKey = String(it.numeroContratoOuAta || it.objeto || 'SN')
      .trim()
      .toUpperCase()
      .slice(0, 60);
    const orgKey = onlyDigits(it.cnpjOrgao) || String(it.orgaoNome || 'ORGAO').trim().toUpperCase().slice(0, 40);
    const dedupKey = `${cnpj}|${orgKey}|${numKey}|${ano || 0}|${String(it.fonte).toUpperCase()}`;

    await partRepo
      .upsert({
        where: { dedupKey },
        create: {
          competitorId: profile.id,
          cnpjFornecedor: cnpj,
          cnpjOrgao: onlyDigits(it.cnpjOrgao) || null,
          orgaoNome: String(it.orgaoNome || 'Órgão Público').trim(),
          ufOrgao: ufOrg,
          municipioOrgao: it.municipioOrgao ? String(it.municipioOrgao).trim() : null,
          regiaoOrgao: regOrg,
          numeroContratoOuAta: it.numeroContratoOuAta ? String(it.numeroContratoOuAta).trim() : null,
          ano,
          modalidade: it.modalidade ? String(it.modalidade).trim() : null,
          objeto: it.objeto ? String(it.objeto).trim() : null,
          cnaeRelacionado: it.cnaeRelacionado ? onlyDigits(it.cnaeRelacionado).slice(0, 7) || null : null,
          valorEstimado: it.valorEstimado != null ? Number(it.valorEstimado) : null,
          valorHomologado: Number(it.valorHomologado || 0),
          descontoPercentual: it.descontoPercentual != null ? Number(it.descontoPercentual) : null,
          dataEvento: validDt,
          venceu: it.venceu !== false,
          fonte: String(it.fonte).toUpperCase(),
          urlOrigem: it.urlOrigem ? String(it.urlOrigem).trim() : null,
          dedupKey,
        },
        update: {
          valorHomologado: Number(it.valorHomologado || 0),
          ...(it.urlOrigem ? { urlOrigem: String(it.urlOrigem).trim() } : {}),
        },
      })
      .catch(() => undefined);
  }

  const [totalParticipacoes, aggVitorias] = await Promise.all([
    partRepo.count({ where: { competitorId: profile.id } }).catch(() => 0),
    partRepo
      .aggregate({
        where: { competitorId: profile.id, venceu: true },
        _count: { id: true },
        _sum: { valorHomologado: true },
        _max: { dataEvento: true },
      })
      .catch(() => null),
  ]);

  await profRepo
    .update({
      where: { id: profile.id },
      data: {
        totalParticipacoes,
        totalVitorias: Number(aggVitorias?._count?.id || 0),
        valorTotalVencido: Number(aggVitorias?._sum?.valorHomologado || 0),
        ultimaVitoriaEm: aggVitorias?._max?.dataEvento || null,
      },
    })
    .catch(() => undefined);
}

export async function queryCompetitorsByRegionAndCnae(params: {
  regiao?: string;
  uf?: string;
  municipio?: string;
  cnae?: string;
  cnaesSecundarios?: string[];
  apenasComVitorias?: boolean;
  limit?: number;
}) {
  const repo = (prisma as any).competitorProfile;
  if (!repo) return [];

  const and: any[] = [];
  if (params.regiao && params.regiao !== 'BRASIL') {
    and.push({ regiao: params.regiao });
  }
  if (params.uf && params.uf.length === 2) {
    and.push({ uf: params.uf.toUpperCase() });
  }
  if (params.municipio?.trim()) {
    and.push({ municipio: { contains: params.municipio.trim(), mode: 'insensitive' } });
  }
  const cnaes = [params.cnae, ...(params.cnaesSecundarios || [])]
    .map((c) => onlyDigits(c).slice(0, 7))
    .filter((c) => c.length >= 4);
  if (cnaes.length > 0) {
    and.push({
      OR: [
        { cnaePrincipal: { in: cnaes } },
        { cnaesSecundarios: { hasSome: cnaes } },
      ],
    });
  }
  if (params.apenasComVitorias) {
    and.push({ totalVitorias: { gt: 0 } });
  }

  return repo.findMany({
    where: and.length > 0 ? { AND: and } : {},
    include: {
      participations: {
        orderBy: { dataEvento: 'desc' },
        take: 15,
      },
    },
    orderBy: [{ totalVitorias: 'desc' }, { valorTotalVencido: 'desc' }, { updatedAt: 'desc' }],
    take: Math.min(100, Math.max(10, params.limit || 40)),
  });
}

const REGIAO_UFS_MAP: Record<string, string[]> = {
  Norte: ['PA', 'AM', 'TO', 'RO', 'AP', 'AC', 'RR'],
  Nordeste: ['CE', 'PE', 'BA', 'RN', 'PB', 'MA', 'PI', 'AL', 'SE'],
  'Centro-Oeste': ['GO', 'DF', 'MT', 'MS'],
  Sudeste: ['SP', 'MG', 'RJ', 'ES'],
  Sul: ['PR', 'RS', 'SC'],
};

export function regiaoParaUfs(regiao?: string | null): string[] {
  const key = String(regiao || '').trim();
  return REGIAO_UFS_MAP[key] || [];
}

export interface MetricasEstrategicas {
  totalParticipacoes: number;
  totalVitorias: number;
  taxaVitoriaPercentual: number;
  recorrenciaMeses12m: number;
  orgaosDistintos: number;
  dominanciaSegmentoPercentual: number;
  valorTotalVencido: number;
}

export function calcularMetricasEstrategicas(
  participations: any[],
  fallbackParticipacoes: number,
  fallbackVitorias: number,
  fallbackValor: number,
  valorTotalSegmento: number
): MetricasEstrategicas {
  const lista = Array.isArray(participations) ? participations : [];
  const totalParticipacoes = Math.max(lista.length, Number(fallbackParticipacoes || 0));
  const vitoriasLista = lista.filter((p) => p?.venceu !== false);
  const totalVitorias = Math.max(vitoriasLista.length, Number(fallbackVitorias || 0));

  const taxaVitoriaPercentual =
    totalParticipacoes > 0
      ? Math.min(100, Math.round((totalVitorias / totalParticipacoes) * 1000) / 10)
      : 0;

  const limite12m = new Date();
  limite12m.setMonth(limite12m.getMonth() - 12);
  const mesesAtivos = new Set<string>();
  const orgaosSet = new Set<string>();

  for (const p of lista) {
    const org = String(p?.cnpjOrgao || p?.orgaoNome || '').trim().toUpperCase();
    if (org) orgaosSet.add(org);
    if (p?.dataEvento) {
      const dt = new Date(p.dataEvento);
      if (!Number.isNaN(dt.getTime()) && dt >= limite12m) {
        const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        mesesAtivos.add(ym);
      }
    }
  }

  const somaLista = vitoriasLista.reduce((acc, p) => acc + Number(p?.valorHomologado || 0), 0);
  const valorTotalVencido = Math.round(Math.max(somaLista, Number(fallbackValor || 0)) * 100) / 100;

  const dominanciaSegmentoPercentual =
    valorTotalSegmento > 0
      ? Math.min(100, Math.round((valorTotalVencido / valorTotalSegmento) * 1000) / 10)
      : 0;

  return {
    totalParticipacoes,
    totalVitorias,
    taxaVitoriaPercentual,
    recorrenciaMeses12m: mesesAtivos.size,
    orgaosDistintos: orgaosSet.size,
    dominanciaSegmentoPercentual,
    valorTotalVencido,
  };
}

export async function consultarInteligenciaRegional(params: {
  regiao?: string;
  uf?: string;
  municipio?: string;
  cnae?: string;
  cnaesSecundarios?: string[];
  apenasComVitorias?: boolean;
  ordenarPor?: 'vitorias' | 'participacoes' | 'recorrencia' | 'volume';
  limit?: number;
}) {
  const repo = (prisma as any).competitorProfile;
  if (!repo) {
    return {
      totalEncontrados: 0,
      resumoRegional: {
        totalConcorrentes: 0,
        totalParticipacoes: 0,
        totalVitorias: 0,
        valorTotalSegmento: 0,
        ufsPresentes: [] as string[],
        regioesPresentes: [] as string[],
      },
      concorrentes: [] as any[],
    };
  }

  const and: any[] = [];
  if (params.regiao && params.regiao !== 'BRASIL') {
    and.push({ regiao: params.regiao });
  }
  if (params.uf && params.uf.trim().length === 2) {
    and.push({ uf: params.uf.trim().toUpperCase() });
  }
  if (params.municipio?.trim()) {
    and.push({ municipio: { contains: params.municipio.trim(), mode: 'insensitive' } });
  }

  const cnaes = [params.cnae, ...(params.cnaesSecundarios || [])]
    .map((c) => onlyDigits(c).slice(0, 7))
    .filter((c) => c.length >= 4);
  if (cnaes.length > 0) {
    and.push({
      OR: [
        { cnaePrincipal: { in: cnaes } },
        { cnaesSecundarios: { hasSome: cnaes } },
      ],
    });
  }
  if (params.apenasComVitorias) {
    and.push({ totalVitorias: { gt: 0 } });
  }

  const perfis = await repo.findMany({
    where: and.length > 0 ? { AND: and } : {},
    include: {
      participations: {
        orderBy: { dataEvento: 'desc' },
        take: 40,
      },
    },
    orderBy: [{ totalVitorias: 'desc' }, { valorTotalVencido: 'desc' }, { updatedAt: 'desc' }],
    take: 250,
  });

  const valorTotalSegmento = perfis.reduce(
    (acc: number, p: any) => acc + Number(p.valorTotalVencido || 0),
    0
  );

  const ufsSet = new Set<string>();
  const regioesSet = new Set<string>();
  let somaParticipacoes = 0;
  let somaVitorias = 0;

  const enriquecidos = perfis.map((p: any) => {
    if (p.uf) ufsSet.add(String(p.uf));
    if (p.regiao) regioesSet.add(String(p.regiao));

    const metricas = calcularMetricasEstrategicas(
      p.participations || [],
      Number(p.totalParticipacoes || 0),
      Number(p.totalVitorias || 0),
      Number(p.valorTotalVencido || 0),
      valorTotalSegmento
    );

    somaParticipacoes += metricas.totalParticipacoes;
    somaVitorias += metricas.totalVitorias;

    const orgaosGanhos = Array.from(
      new Set(
        (p.participations || [])
          .filter((x: any) => x?.venceu !== false && x?.orgaoNome)
          .map((x: any) => String(x.orgaoNome))
      )
    ).slice(0, 4);

    const historicoVitorias = (p.participations || []).slice(0, 8).map((x: any) => ({
      orgao: x.orgaoNome,
      uf: x.ufOrgao || p.uf || null,
      municipio: x.municipioOrgao || p.municipio || null,
      objeto: x.objeto || x.numeroContratoOuAta || 'Contrato/Ata pública',
      valor: Number(x.valorHomologado || 0),
      data: x.dataEvento ? new Date(x.dataEvento).toISOString().slice(0, 10) : null,
      fonte: x.fonte,
      urlOrigem: x.urlOrigem || null,
    }));

    return {
      cnpj: p.cnpj,
      razaoSocial: p.razaoSocial,
      nomeFantasia: p.nomeFantasia,
      uf: p.uf,
      regiao: p.regiao,
      municipio: p.municipio,
      cnaePrincipal: p.cnaePrincipal,
      cnaeDescricao: p.cnaeDescricao,
      cnaesSecundarios: p.cnaesSecundarios || [],
      porte: p.porte,
      capitalSocial: p.capitalSocial != null ? Number(p.capitalSocial) : null,
      dataAbertura: p.dataAbertura,
      situacaoCadastral: p.situacaoCadastral,
      totalParticipacoes: metricas.totalParticipacoes,
      totalVitorias: metricas.totalVitorias,
      taxaVitoriaPercentual: metricas.taxaVitoriaPercentual,
      recorrenciaMeses12m: metricas.recorrenciaMeses12m,
      orgaosDistintos: metricas.orgaosDistintos,
      dominanciaSegmentoPercentual: metricas.dominanciaSegmentoPercentual,
      valorTotal: metricas.valorTotalVencido,
      ultimaVitoria: p.ultimaVitoriaEm ? new Date(p.ultimaVitoriaEm).toISOString().slice(0, 10) : null,
      orgaosGanhos,
      historicoVitorias,
      origemAmostra: metricas.totalVitorias > 0 ? 'PNCP_COMPRASGOV_REAL' : 'SICAF_CADASTRO',
    };
  });

  const ord = params.ordenarPor || 'vitorias';
  enriquecidos.sort((a: any, b: any) => {
    if (ord === 'participacoes') return b.totalParticipacoes - a.totalParticipacoes || b.totalVitorias - a.totalVitorias;
    if (ord === 'recorrencia') return b.recorrenciaMeses12m - a.recorrenciaMeses12m || b.totalVitorias - a.totalVitorias;
    if (ord === 'volume') return b.valorTotal - a.valorTotal || b.totalVitorias - a.totalVitorias;
    return b.totalVitorias - a.totalVitorias || b.valorTotal - a.valorTotal;
  });

  // Mapa nacional por UF (mantem todos os estados visiveis mesmo quando uma UF esta filtrada)
  const andMapa: any[] = [];
  if (cnaes.length > 0) {
    andMapa.push({
      OR: [
        { cnaePrincipal: { in: cnaes } },
        { cnaesSecundarios: { hasSome: cnaes } },
      ],
    });
  }
  if (params.apenasComVitorias) {
    andMapa.push({ totalVitorias: { gt: 0 } });
  }
  const perfisMapa = await repo.findMany({
    where: andMapa.length > 0 ? { AND: andMapa } : {},
    select: {
      cnpj: true,
      razaoSocial: true,
      uf: true,
      municipio: true,
      totalVitorias: true,
      totalParticipacoes: true,
      valorTotalVencido: true,
    },
    orderBy: [{ totalVitorias: 'desc' }, { valorTotalVencido: 'desc' }],
    take: 600,
  }).catch(() => []);

  const mapaUfAcc = new Map<string, any>();
  for (const pm of perfisMapa) {
    const ufSig = String(pm?.uf || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(ufSig)) continue;
    const prev = mapaUfAcc.get(ufSig) || {
      uf: ufSig,
      totalEmpresas: 0,
      totalVitorias: 0,
      totalParticipacoes: 0,
      valorTotal: 0,
      principaisCidades: [] as string[],
      empresas: [] as any[],
    };
    prev.totalEmpresas += 1;
    prev.totalVitorias += Number(pm?.totalVitorias || 0);
    prev.totalParticipacoes += Number(pm?.totalParticipacoes || 0);
    prev.valorTotal = Math.round((prev.valorTotal + Number(pm?.valorTotalVencido || 0)) * 100) / 100;
    if (pm?.municipio && !prev.principaisCidades.includes(pm.municipio) && prev.principaisCidades.length < 5) {
      prev.principaisCidades.push(pm.municipio);
    }
    if (prev.empresas.length < 8) {
      prev.empresas.push({
        cnpj: pm.cnpj,
        razaoSocial: pm.razaoSocial,
        municipio: pm.municipio || null,
        totalVitorias: Number(pm?.totalVitorias || 0),
        valorTotal: Number(pm?.valorTotalVencido || 0),
      });
    }
    mapaUfAcc.set(ufSig, prev);
  }
  const mapaPorUf = Array.from(mapaUfAcc.values()).sort(
    (a, b) => b.totalVitorias - a.totalVitorias || b.totalEmpresas - a.totalEmpresas
  );

  const limit = Math.min(100, Math.max(10, Number(params.limit || 50)));
  return {
    totalEncontrados: enriquecidos.length,
    mapaPorUf,
    resumoRegional: {
      totalConcorrentes: enriquecidos.length,
      totalParticipacoes: somaParticipacoes,
      totalVitorias: somaVitorias,
      valorTotalSegmento: Math.round(valorTotalSegmento * 100) / 100,
      ufsPresentes: Array.from(ufsSet).sort(),
      regioesPresentes: Array.from(regioesSet).sort(),
    },
    concorrentes: enriquecidos.slice(0, limit),
  };
}

export async function indexarRegiaoPorCnae(params: {
  regiao?: string;
  uf?: string;
  municipio?: string;
  cnae: string;
  cnaesSecundarios?: string[];
  ownCnpj?: string;
  ordenarPor?: 'vitorias' | 'participacoes' | 'recorrencia' | 'volume';
  limit?: number;
}) {
  const cnaePrincipal = onlyDigits(params.cnae).slice(0, 7);
  if (cnaePrincipal.length !== 7) {
    throw new Error('Informe um CNAE principal válido com 7 dígitos para indexação regional.');
  }

  const cnaesSec = (params.cnaesSecundarios || [])
    .map((c) => onlyDigits(c).slice(0, 7))
    .filter((c) => c.length === 7 && c !== cnaePrincipal);

  const ufNorm = params.uf ? params.uf.trim().toUpperCase().slice(0, 2) : '';
  let ufsAlvo: Array<string | undefined> = [];

  if (ufNorm && /^[A-Z]{2}$/.test(ufNorm)) {
    ufsAlvo = [ufNorm, undefined];
  } else if (params.regiao && params.regiao !== 'BRASIL') {
    ufsAlvo = regiaoParaUfs(params.regiao).slice(0, 3);
  } else {
    ufsAlvo = [undefined];
  }

  const ownCnpj = onlyDigits(params.ownCnpj);
  let indexadosNestaExecucao = 0;

  for (const ufItem of ufsAlvo) {
    const descobertos = await descobrirConcorrentesPorCnae(
      cnaePrincipal,
      ufItem,
      Boolean(ufItem),
      cnaesSec
    ).catch(() => []);

    for (const cand of descobertos) {
      const cnpjCand = onlyDigits(cand?.cnpj);
      if (cnpjCand.length !== 14 || (ownCnpj && cnpjCand === ownCnpj)) continue;

      const hist = Array.isArray(cand.historicoVitorias) ? cand.historicoVitorias : [];
      const participations: SaveParticipationInput[] = hist.map((h: any) => ({
        orgaoNome: String(h?.orgao || cand?.orgaosGanhos?.[0] || 'Órgão Público'),
        ufOrgao: cand?.uf || ufItem || null,
        municipioOrgao: cand?.municipio || null,
        objeto: h?.objeto ? String(h.objeto) : null,
        cnaeRelacionado: cnaePrincipal,
        valorHomologado: Number(h?.valor || 0),
        dataEvento: h?.data || cand?.ultimaVitoria || null,
        venceu: true,
        fonte: String(cand?.origemAmostra || 'PNCP_COMPRASGOV_REAL'),
        urlOrigem: h?.urlOrigem || null,
      }));

      await saveCompetitorParticipations(
        cnpjCand,
        cand.razaoSocial,
        participations,
        {
          uf: cand.uf || ufItem || null,
          municipio: cand.municipio || null,
          cnaePrincipal: cand.cnaePrincipal || cnaePrincipal,
          cnaesSecundarios: Array.isArray(cand.cnaesSecundarios) && cand.cnaesSecundarios.length > 0
            ? cand.cnaesSecundarios
            : [cnaePrincipal, ...cnaesSec],
          porte: cand.porte || null,
          capitalSocial: cand.capitalSocial ?? null,
          dataAbertura: cand.dataAbertura || null,
          situacaoCadastral: cand.situacaoCadastral || null,
          rfbAtualizado: true,
        }
      );
      indexadosNestaExecucao += 1;
    }
  }

  const consulta = await consultarInteligenciaRegional({
    regiao: params.regiao,
    uf: ufNorm || undefined,
    municipio: params.municipio,
    cnae: cnaePrincipal,
    cnaesSecundarios: cnaesSec,
    ordenarPor: params.ordenarPor,
    limit: params.limit,
  });

  return {
    indexadosNestaExecucao,
    ufsConsultadas: ufsAlvo.filter(Boolean),
    cnaeConsultado: cnaePrincipal,
    ...consulta,
  };
}
