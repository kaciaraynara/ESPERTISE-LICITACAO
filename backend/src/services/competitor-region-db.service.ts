import { prisma } from '../database/prisma';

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
