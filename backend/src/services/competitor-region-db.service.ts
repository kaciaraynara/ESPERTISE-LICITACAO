import { prisma } from '../database/prisma';
import { descobrirConcorrentesPorCnae, consultarCguCeisCnep } from './intelligence.service';
import { consultarContratosSantaQuiteria } from './municipal-contratos.service';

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
  cnpjBasico?: string | null;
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
  cep?: string | null;
  numero?: string | null;
  logradouro?: string | null;
  telefone?: string | null;
  email?: string | null;
  simplesOptante?: boolean | null;
  meiOptante?: boolean | null;
  sociosJson?: any;
  sancoesJson?: any;
  fontesConsultadas?: string[];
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

  const cepNorm = input.cep ? onlyDigits(input.cep).slice(0, 8) : undefined;
  const telNorm = input.telefone ? onlyDigits(input.telefone).slice(0, 13) : undefined;
  const emailNorm = input.email ? String(input.email).trim().toLowerCase() : undefined;
  const fontesMerged = Array.isArray(input.fontesConsultadas)
    ? Array.from(new Set([...(Array.isArray(existing?.fontesConsultadas) ? existing.fontesConsultadas : []), ...input.fontesConsultadas].filter(Boolean)))
    : undefined;

  const dataUpdate: any = {
    cnpjBasico: (input.cnpjBasico ? onlyDigits(input.cnpjBasico) : cnpj).slice(0, 8),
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
    ...(cepNorm && cepNorm.length === 8 ? { cep: cepNorm } : {}),
    ...(input.numero ? { numero: String(input.numero).trim().toUpperCase() } : {}),
    ...(input.logradouro ? { logradouro: String(input.logradouro).trim() } : {}),
    ...(telNorm && telNorm.length >= 8 ? { telefone: telNorm } : {}),
    ...(emailNorm && emailNorm.includes('@') ? { email: emailNorm } : {}),
    ...(typeof input.simplesOptante === 'boolean' ? { simplesOptante: input.simplesOptante } : {}),
    ...(typeof input.meiOptante === 'boolean' ? { meiOptante: input.meiOptante } : {}),
    ...(input.sociosJson ? { sociosJson: input.sociosJson } : {}),
    ...(input.sancoesJson ? { sancoesJson: input.sancoesJson } : {}),
    ...(fontesMerged && fontesMerged.length > 0 ? { fontesConsultadas: fontesMerged } : {}),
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
      cnpjBasico: p.cnpjBasico || String(p.cnpj || '').slice(0, 8),
      cep: p.cep || null,
      numero: p.numero || null,
      logradouro: p.logradouro || null,
      telefone: p.telefone || null,
      email: p.email || null,
      simplesOptante: typeof p.simplesOptante === 'boolean' ? p.simplesOptante : null,
      meiOptante: typeof p.meiOptante === 'boolean' ? p.meiOptante : null,
      temSancao: Boolean(
        p.sancoesJson &&
          (Number((p.sancoesJson as any)?.ceis?.length || 0) > 0 ||
            Number((p.sancoesJson as any)?.cnep?.length || 0) > 0 ||
            Number((p.sancoesJson as any)?.totalSancoes || 0) > 0 ||
            (p.sancoesJson as any)?.possuiSancao === true)
      ),
      fontesConsultadas: Array.isArray(p.fontesConsultadas) ? p.fontesConsultadas : [],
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

  // Alertas deterministicos e verificaveis entre concorrentes do mesmo recorte
  const alertasVinculos: Array<{
    tipo: 'MESMO_GRUPO' | 'SOCIO_COMUM' | 'MESMO_ENDERECO' | 'MESMO_CONTATO' | 'SANCAO_ATIVA';
    severidade: 'ALTA' | 'MEDIA';
    titulo: string;
    detalhe: string;
    cnpjs: string[];
    empresas: string[];
  }> = [];

  const normTexto = (v?: string | null) =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase();

  const porBasico = new Map<string, any[]>();
  const porSocio = new Map<string, { label: string; itens: any[] }>();
  const porEndereco = new Map<string, { label: string; itens: any[] }>();
  const porContato = new Map<string, { label: string; itens: any[] }>();
  const coberturaFontes: Record<string, number> = {};
  const panoramaUfMap = new Map<string, { uf: string; regiao: string | null; empresas: number; vitorias: number; participacoes: number; volume: number }>();

  for (const p of perfis) {
    const ufSig = String(p.uf || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(ufSig)) {
      const acc = panoramaUfMap.get(ufSig) || {
        uf: ufSig,
        regiao: p.regiao || ufParaRegiao(ufSig),
        empresas: 0,
        vitorias: 0,
        participacoes: 0,
        volume: 0,
      };
      acc.empresas += 1;
      acc.vitorias += Number(p.totalVitorias || 0);
      acc.participacoes += Number(p.totalParticipacoes || 0);
      acc.volume = Math.round((acc.volume + Number(p.valorTotalVencido || 0)) * 100) / 100;
      panoramaUfMap.set(ufSig, acc);
    }

    const fontes = Array.isArray(p.fontesConsultadas) ? p.fontesConsultadas : [];
    for (const f of fontes) {
      const k = String(f || '').trim().toUpperCase();
      if (k) coberturaFontes[k] = (coberturaFontes[k] || 0) + 1;
    }

    const basico = String(p.cnpjBasico || p.cnpj || '').replace(/\D/g, '').slice(0, 8);
    if (basico.length === 8) {
      const arr = porBasico.get(basico) || [];
      arr.push(p);
      porBasico.set(basico, arr);
    }

    if (Array.isArray(p.sociosJson)) {
      for (const s of p.sociosJson) {
        const nomeS = normTexto(s?.nome || s?.nome_socio);
        const docS = String(s?.cpfCnpj || s?.cnpj_cpf_do_socio || '').replace(/[^0-9*]/g, '');
        if (nomeS.length >= 6 && docS.length >= 6) {
          const chave = `${nomeS}|${docS}`;
          const cur = porSocio.get(chave) || { label: String(s?.nome || s?.nome_socio).trim(), itens: [] };
          if (!cur.itens.some((x) => x.cnpj === p.cnpj)) cur.itens.push(p);
          porSocio.set(chave, cur);
        }
      }
    }

    const cepD = String(p.cep || '').replace(/\D/g, '');
    const numD = normTexto(p.numero);
    if (cepD.length === 8 && numD && numD !== 'SN' && numD !== '0') {
      const chaveEnd = `${cepD}|${numD}`;
      const cur = porEndereco.get(chaveEnd) || { label: `CEP ${cepD.slice(0, 5)}-${cepD.slice(5)}, nº ${p.numero}`, itens: [] };
      cur.itens.push(p);
      porEndereco.set(chaveEnd, cur);
    }

    const telD = String(p.telefone || '').replace(/\D/g, '');
    if (telD.length >= 8) {
      const chaveTel = `TEL|${telD}`;
      const cur = porContato.get(chaveTel) || { label: `Telefone ${telD}`, itens: [] };
      cur.itens.push(p);
      porContato.set(chaveTel, cur);
    }
    const emailD = String(p.email || '').trim().toLowerCase();
    if (emailD.includes('@') && !emailD.endsWith('exemplo.com')) {
      const chaveMail = `EMAIL|${emailD}`;
      const cur = porContato.get(chaveMail) || { label: `E-mail ${emailD}`, itens: [] };
      cur.itens.push(p);
      porContato.set(chaveMail, cur);
    }

    const sanc = p.sancoesJson as any;
    const qtdSanc =
      Number(sanc?.ceis?.length || 0) +
      Number(sanc?.cnep?.length || 0) +
      Number(sanc?.totalSancoes || 0);
    if (qtdSanc > 0 || sanc?.possuiSancao === true) {
      alertasVinculos.push({
        tipo: 'SANCAO_ATIVA',
        severidade: 'ALTA',
        titulo: 'Empresa com registro de penalidade ou impedimento',
        detalhe: `${p.razaoSocial} apresenta registro(s) no cadastro oficial de sanções. Confira a vigência e a abrangência antes da disputa.`,
        cnpjs: [p.cnpj],
        empresas: [p.razaoSocial],
      });
    }
  }

  for (const [basico, grupo] of porBasico.entries()) {
    if (grupo.length > 1) {
      alertasVinculos.push({
        tipo: 'MESMO_GRUPO',
        severidade: 'ALTA',
        titulo: 'Matriz e filial(is) do mesmo grupo econômico',
        detalhe: `Compartilham a mesma raiz de CNPJ (${basico}) — devem ser analisadas em conjunto na disputa.`,
        cnpjs: grupo.map((g) => g.cnpj),
        empresas: grupo.map((g) => g.razaoSocial),
      });
    }
  }

  for (const [, info] of porSocio.entries()) {
    const basicos = new Set(info.itens.map((x) => String(x.cnpj).slice(0, 8)));
    if (basicos.size > 1) {
      alertasVinculos.push({
        tipo: 'SOCIO_COMUM',
        severidade: 'ALTA',
        titulo: `Sócio em comum: ${info.label}`,
        detalhe: 'Empresas distintas neste ramo compartilham o mesmo sócio (nome e faixa do documento conferidos).',
        cnpjs: info.itens.map((x) => x.cnpj),
        empresas: info.itens.map((x) => x.razaoSocial),
      });
    }
  }

  for (const [, info] of porEndereco.entries()) {
    const basicos = new Set(info.itens.map((x) => String(x.cnpj).slice(0, 8)));
    if (basicos.size > 1) {
      alertasVinculos.push({
        tipo: 'MESMO_ENDERECO',
        severidade: 'MEDIA',
        titulo: `Mesmo endereço comercial (${info.label})`,
        detalhe: 'CNPJs diferentes registrados no mesmo CEP e número — vale verificar eventual vínculo operacional.',
        cnpjs: info.itens.map((x) => x.cnpj),
        empresas: info.itens.map((x) => x.razaoSocial),
      });
    }
  }

  for (const [, info] of porContato.entries()) {
    const basicos = new Set(info.itens.map((x) => String(x.cnpj).slice(0, 8)));
    if (basicos.size > 1) {
      alertasVinculos.push({
        tipo: 'MESMO_CONTATO',
        severidade: 'MEDIA',
        titulo: `Contato compartilhado (${info.label})`,
        detalhe: 'Empresas distintas informam o mesmo telefone ou e-mail cadastral.',
        cnpjs: info.itens.map((x) => x.cnpj),
        empresas: info.itens.map((x) => x.razaoSocial),
      });
    }
  }

  const panoramaPorEstado = Array.from(panoramaUfMap.values()).sort(
    (a, b) => b.vitorias - a.vitorias || b.empresas - a.empresas
  );

  const limit = Math.min(100, Math.max(10, Number(params.limit || 50)));
  return {
    totalEncontrados: enriquecidos.length,
    mapaPorUf,
    panoramaPorEstado,
    alertasVinculos: alertasVinculos.slice(0, 30),
    coberturaFontes,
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


async function fetchRfbCompleta(cnpj14: string): Promise<Partial<UpsertCompetitorProfileInput> | null> {
  const urls = [
    `https://brasilapi.com.br/api/cnpj/v1/${cnpj14}`,
    `https://minhareceita.org/${cnpj14}`,
  ];
  for (const url of urls) {
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(3500), headers: { Accept: 'application/json' } });
      if (!resp.ok) continue;
      const d: any = await resp.json().catch(() => null);
      if (!d || !d.razao_social) continue;
      const cnaesSec = Array.isArray(d.cnaes_secundarios)
        ? d.cnaes_secundarios.map((x: any) => onlyDigits(String(x?.codigo || x || '')).slice(0, 7)).filter((c: string) => c.length >= 4)
        : [];
      const socios = Array.isArray(d.qsa)
        ? d.qsa.map((s: any) => ({
            nome: String(s?.nome_socio || s?.nome || '').trim(),
            cpfCnpj: String(s?.cnpj_cpf_do_socio || s?.cpf_cnpj_socio || '').trim(),
            qualificacao: String(s?.qualificacao_socio || '').trim(),
          })).filter((s: any) => s.nome)
        : undefined;
      return {
        cnpj: cnpj14,
        cnpjBasico: cnpj14.slice(0, 8),
        razaoSocial: String(d.razao_social).trim(),
        nomeFantasia: d.nome_fantasia ? String(d.nome_fantasia).trim() : null,
        uf: d.uf ? String(d.uf).trim().toUpperCase().slice(0, 2) : null,
        municipio: d.municipio ? String(d.municipio).trim() : null,
        cnaePrincipal: d.cnae_fiscal ? onlyDigits(String(d.cnae_fiscal)).slice(0, 7) : null,
        cnaeDescricao: d.cnae_fiscal_descricao ? String(d.cnae_fiscal_descricao).trim() : null,
        cnaesSecundarios: cnaesSec,
        porte: d.porte ? String(d.porte).trim() : null,
        capitalSocial: d.capital_social != null ? Number(d.capital_social) : null,
        dataAbertura: d.data_inicio_atividade ? String(d.data_inicio_atividade).trim() : null,
        situacaoCadastral: d.descricao_situacao_cadastral ? String(d.descricao_situacao_cadastral).trim() : null,
        cep: d.cep ? onlyDigits(String(d.cep)).slice(0, 8) : null,
        numero: d.numero ? String(d.numero).trim().toUpperCase() : null,
        logradouro: d.logradouro ? String(d.logradouro).trim() : null,
        telefone: d.ddd_telefone_1 ? onlyDigits(String(d.ddd_telefone_1)) : null,
        email: d.email ? String(d.email).trim().toLowerCase() : null,
        simplesOptante: typeof d.opcao_pelo_simples === 'boolean' ? d.opcao_pelo_simples : null,
        meiOptante: typeof d.opcao_pelo_mei === 'boolean' ? d.opcao_pelo_mei : null,
        sociosJson: socios,
        fontesConsultadas: ['RECEITA_FEDERAL'],
        rfbAtualizado: true,
      };
    } catch {
      // tenta proxima fonte
    }
  }
  return null;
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

    // Prioriza vencedores e participantes reais antes de cadastros sem historico
    const ordenados = [...descobertos].sort(
      (a: any, b: any) =>
        Number(b?.totalVitorias || 0) - Number(a?.totalVitorias || 0) ||
        Number(b?.totalParticipacoes || 0) - Number(a?.totalParticipacoes || 0)
    );
    const comHistorico = ordenados.filter(
      (c: any) => Number(c?.totalVitorias || 0) > 0 || Number(c?.totalParticipacoes || 0) > 0 || (Array.isArray(c?.historicoVitorias) && c.historicoVitorias.length > 0)
    );
    const candidatosFinais = (comHistorico.length >= 6 ? comHistorico : ordenados).slice(0, 35);

    for (const cand of candidatosFinais) {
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

      // Enriquecimento completo da Receita Federal + Sancoes apenas para os top vencedores sem ficha completa
      let rfbExtra: Partial<UpsertCompetitorProfileInput> = {};
      if (indexadosNestaExecucao < 12 && (participations.length > 0 || Number(cand?.totalVitorias || 0) > 0)) {
        const [rfbData, sancData] = await Promise.all([
          fetchRfbCompleta(cnpjCand).catch(() => null),
          consultarCguCeisCnep(cnpjCand).catch(() => null),
        ]);
        if (rfbData) rfbExtra = rfbData;
        if (sancData) {
          rfbExtra.sancoesJson = sancData;
          rfbExtra.fontesConsultadas = Array.from(new Set([...(rfbExtra.fontesConsultadas || []), 'PORTAL_TRANSPARENCIA']));
        }
      }

      await saveCompetitorParticipations(
        cnpjCand,
        rfbExtra.razaoSocial || cand.razaoSocial,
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
          fontesConsultadas: [String(cand?.origemAmostra || 'PNCP_COMPRASGOV_REAL')],
          ...rfbExtra,
        }
      );
      indexadosNestaExecucao += 1;
    }
  }

  if (ufNorm === 'CE' || params.regiao === 'Nordeste' || (!ufNorm && !params.regiao)) {
    const munContratos = await consultarContratosSantaQuiteria(undefined, { apenasUltimos12Meses: true, apenasContratosOriginais: true }).catch(() => []);
    const porCnpjMun = new Map<string, SaveParticipationInput[]>();
    for (const mc of (Array.isArray(munContratos) ? munContratos : []).slice(0, 60)) {
      const docMun = onlyDigits((mc as any)?.cnpj || (mc as any)?.cnpjContratado);
      if (docMun.length !== 14 || (ownCnpj && docMun === ownCnpj)) continue;
      const arr = porCnpjMun.get(docMun) || [];
      arr.push({
        orgaoNome: 'Prefeitura Municipal de Santa Quitéria - CE',
        ufOrgao: 'CE',
        municipioOrgao: 'SANTA QUITERIA',
        numeroContratoOuAta: (mc as any)?.numero || null,
        objeto: (mc as any)?.objeto || 'Contrato Municipal',
        cnaeRelacionado: cnaePrincipal,
        valorHomologado: Number((mc as any)?.valor || 0),
        dataEvento: (mc as any)?.dataAssinatura || (mc as any)?.data || null,
        venceu: true,
        fonte: 'PORTAL_MUNICIPAL_CE',
        urlOrigem: (mc as any)?.url || 'https://www.santaquiteria.ce.gov.br/contratos.php',
      });
      porCnpjMun.set(docMun, arr);
    }
    for (const [docMun, itemsMun] of Array.from(porCnpjMun.entries()).slice(0, 10)) {
      const rfbMun = await fetchRfbCompleta(docMun).catch(() => null);
      const cnaesMun = [rfbMun?.cnaePrincipal, ...(rfbMun?.cnaesSecundarios || [])].filter(Boolean);
      if (cnaesMun.length > 0 && !cnaesMun.some((c) => c === cnaePrincipal || cnaesSec.includes(String(c)))) {
        continue;
      }
      await saveCompetitorParticipations(docMun, rfbMun?.razaoSocial || null, itemsMun, {
        uf: 'CE',
        municipio: rfbMun?.municipio || 'SANTA QUITERIA',
        cnaePrincipal: rfbMun?.cnaePrincipal || cnaePrincipal,
        fontesConsultadas: ['PORTAL_MUNICIPAL_CE'],
        ...(rfbMun || {}),
      });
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
