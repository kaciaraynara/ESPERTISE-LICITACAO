import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Building2,
  ChevronDown,
  ChevronUp,
  MapPin,
  PlusCircle,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';

export interface ConcorrenteDescobertoItem {
  cnpj: string;
  razaoSocial: string;
  uf?: string | null;
  regiao?: string | null;
  municipio?: string | null;
  totalParticipacoes?: number;
  participouSemVencer?: boolean;
  taxaVitoriaPercentual?: number;
  recorrenciaMeses12m?: number;
  orgaosDistintos?: number;
  dominanciaSegmentoPercentual?: number;
  porte?: string | null;
  cnaePrincipal?: string | null;
  cnaeDescricao?: string | null;
  situacaoCadastral?: string;
  totalVitorias?: number;
  valorTotal?: number;
  origemAmostra?: string;
  scoreConcorrencia?: number;
  nivelConcorrencia?: 'MUITO_ALTO' | 'ALTO' | 'MODERADO' | 'BAIXO';
  perfilCompetitivo?: 'CONCORRENTE_DIRETO' | 'CONCORRENTE_POTENCIAL' | 'NOVO_ENTRANTE';
  criteriosScore?: {
    similaridadeObjeto: number;
    cnaeAtividade: number;
    historicoParticipacao: number;
    atuacaoGeografica: number;
    historicoVitorias: number;
  };
  ultimaVitoria?:
    | string
    | {
        data: string | null;
        orgao: string;
        objeto: string;
        valor: number;
      }
    | null;
  orgaosGanhos?: Array<
    | string
    | {
        orgao: string;
        totalVitorias?: number;
        valorTotal?: number;
        ultimaData?: string | null;
      }
  >;
  historicoVitorias?: Array<{
    data: string | null;
    orgao: string;
    objeto: string;
    valor: number;
  }>;
}

interface ConcorrentesRankingPanelProps {
  concorrentes: ConcorrenteDescobertoItem[];
  ufFiltro?: string;
  buscaFiltro?: string;
  onAuditarCnpj: (cnpj: string) => void;
  actionLabel?: string;
}

function formatCnpj(cnpj: string): string {
  const d = String(cnpj || '').replace(/\D/g, '');
  if (d.length !== 14) return cnpj;
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

function formatMoney(v?: number | null): string {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBr(dt?: string | null): string {
  if (!dt) return 'Data não informada';
  const m = String(dt).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(dt);
  if (Number.isNaN(d.getTime())) return String(dt);
  return d.toLocaleDateString('pt-BR');
}

function scoreBadgeStyle(score: number): { label: string; cls: string } {
  if (score >= 80) return { label: 'Muito Alto', cls: 'border-red-200 bg-red-50 text-red-700' };
  if (score >= 60) return { label: 'Alto', cls: 'border-orange-200 bg-orange-50 text-orange-700' };
  if (score >= 35) return { label: 'Moderado', cls: 'border-blue-200 bg-blue-50 text-blue-700' };
  return { label: 'Baixo / Entrante', cls: 'border-slate-200 bg-slate-100 text-slate-600' };
}

export function ConcorrentesRankingPanel({
  concorrentes,
  ufFiltro,
  buscaFiltro = '',
  onAuditarCnpj,
  actionLabel = 'Investigar Concorrente',
}: ConcorrentesRankingPanelProps) {
  const temComHistorico = concorrentes.some(
    (c) => Number(c.totalVitorias || 0) > 0 || Number(c.totalParticipacoes || 0) > 0
  );
  const [filtroPerfil, setFiltroPerfil] = useState<'COM_HISTORICO' | 'VITORIAS' | 'PARTICIPANTES' | 'TODOS'>(
    temComHistorico ? 'COM_HISTORICO' : 'TODOS'
  );

  useEffect(() => {
    const hasHist = concorrentes.some(
      (c) => Number(c.totalVitorias || 0) > 0 || Number(c.totalParticipacoes || 0) > 0
    );
    setFiltroPerfil(hasHist ? 'COM_HISTORICO' : 'TODOS');
  }, [concorrentes]);

  const [mostrarTodos, setMostrarTodos] = useState(false);
  const [expandidoCnpj, setExpandidoCnpj] = useState<Record<string, boolean>>({});

  const resumo = useMemo(() => {
    const total = concorrentes.length;
    const comVitorias = concorrentes.filter((c) => Number(c.totalVitorias || 0) > 0).length;
    const soParticipantes = concorrentes.filter(
      (c) => Number(c.totalVitorias || 0) === 0 && Number(c.totalParticipacoes || 0) > 0
    ).length;
    const comHistorico = comVitorias + soParticipantes;
    const naRegiao = ufFiltro
      ? concorrentes.filter((c) => String(c.uf || '').toUpperCase() === ufFiltro.toUpperCase()).length
      : total;
    const apenasCadastro = total - comHistorico;
    return { total, comVitorias, soParticipantes, comHistorico, naRegiao, apenasCadastro };
  }, [concorrentes, ufFiltro]);

  const filtrados = useMemo(() => {
    const q = buscaFiltro.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return concorrentes.filter((c) => {
      if (q) {
        const matchNome = String(c.razaoSocial || '').toLowerCase().includes(q);
        const matchCnpj = qDigits ? String(c.cnpj || '').includes(qDigits) : false;
        const matchOrgao = (c.orgaosGanhos || []).some((o) =>
          (typeof o === 'string' ? o : o.orgao).toLowerCase().includes(q)
        );
        if (!matchNome && !matchCnpj && !matchOrgao) return false;
      }
      const vit = Number(c.totalVitorias || 0);
      const part = Number(c.totalParticipacoes || 0);
      if (filtroPerfil === 'COM_HISTORICO') return vit > 0 || part > 0;
      if (filtroPerfil === 'VITORIAS') return vit > 0;
      if (filtroPerfil === 'PARTICIPANTES') return vit === 0 && part > 0;
      return true;
    });
  }, [concorrentes, buscaFiltro, filtroPerfil]);

  const visiveis = mostrarTodos ? filtrados : filtrados.slice(0, 12);

    if (concorrentes.length === 0) return null;

  return (
    <div className="space-y-4">
      {/* Indicadores Didaticos */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-blue-200/80 bg-white p-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Empresas encontradas</p>
          <p className="mt-1 text-xl font-black text-[#081C3A]">{resumo.total}</p>
          <p className="mt-0.5 text-[10px] text-slate-400">Total mapeado neste ramo</p>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-white p-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Com histórico real</p>
          <p className="mt-1 text-xl font-black text-emerald-700">{resumo.comHistorico}</p>
          <p className="mt-0.5 text-[10px] text-slate-400">Venceram ou participaram de disputas</p>
        </div>
        <div className="rounded-xl border border-orange-200/80 bg-white p-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {ufFiltro ? `Atuação em ${ufFiltro}` : 'Atuação regional'}
          </p>
          <p className="mt-1 text-xl font-black text-orange-600">{resumo.naRegiao}</p>
          <p className="mt-0.5 text-[10px] text-slate-400">Sediadas na região filtrada</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Sem histórico localizado</p>
          <p className="mt-1 text-xl font-black text-slate-700">{resumo.apenasCadastro}</p>
          <p className="mt-0.5 text-[10px] text-slate-400">Ativas no ramo, sem contratos achados</p>
        </div>
      </div>

      {/* Filtros de Perfil Didaticos */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'COM_HISTORICO', label: `Com histórico comprovado (${resumo.comHistorico})` },
            { id: 'VITORIAS', label: `Com vitórias (${resumo.comVitorias})` },
            { id: 'PARTICIPANTES', label: `Participaram sem vencer (${resumo.soParticipantes})` },
            { id: 'TODOS', label: `Todas do ramo (${resumo.total})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFiltroPerfil(tab.id as any)}
              className={`rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer ${
                filtroPerfil === tab.id
                  ? 'bg-[#081C3A] text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filtrados.length > 12 && (
          <button
            type="button"
            onClick={() => setMostrarTodos((v) => !v)}
            className="text-xs font-bold text-[#0070C0] hover:underline cursor-pointer"
          >
            {mostrarTodos ? 'Mostrar top 12' : `Ver todas as ${filtrados.length} empresas`}
          </button>
        )}
      </div>

            {/* Cards Ricos de Concorrentes */}
      <div className="grid gap-3 md:grid-cols-2">
        {visiveis.map((c) => {
          const score = Number(c.scoreConcorrencia || 0);
          const badge = scoreBadgeStyle(score);
          const aberto = Boolean(expandidoCnpj[c.cnpj]);
          const temHistorico = (c.historicoVitorias?.length || 0) > 0;
          const temOrgaos = (c.orgaosGanhos?.length || 0) > 0;

          return (
            <div
              key={c.cnpj}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-blue-300"
            >
              <div className="space-y-3">
                {/* Cabecalho + Score */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="truncate text-sm font-black text-[#081C3A]" title={c.razaoSocial}>
                      {c.razaoSocial}
                    </h4>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-mono font-semibold text-slate-700">{formatCnpj(c.cnpj)}</span>
                      {(c.municipio || c.uf) && (
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="h-3 w-3 text-slate-400" />
                          {[c.municipio, c.uf].filter(Boolean).join(' / ')}
                        </span>
                      )}
                      {c.porte && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          {c.porte}
                        </span>
                      )}
                      {Number(c.totalVitorias || 0) > 0 ? (
                        <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Com vitórias comprovadas
                        </span>
                      ) : Number(c.totalParticipacoes || 0) > 0 ? (
                        <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          Participou de disputas
                        </span>
                      ) : (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          Habilitada no mesmo ramo
                        </span>
                      )}
                    </div>
                    {(c.cnaePrincipal || c.cnaeDescricao) && (
                      <div className="mt-1 text-[10px] text-slate-600 truncate" title={`${c.cnaePrincipal || ''} ${c.cnaeDescricao || ''}`}>
                        Atividade: <strong>{c.cnaePrincipal || ''}</strong> {c.cnaeDescricao ? `— ${c.cnaeDescricao}` : ''}
                      </div>
                    )}
                  </div>

                  {c.scoreConcorrencia != null && (
                    <div className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-center ${badge.cls}`}>
                      <div className="text-base font-black leading-none">{score}</div>
                      <div className="mt-0.5 text-[9px] font-bold uppercase tracking-wider">{badge.label}</div>
                    </div>
                  )}
                </div>

                {/* Resumo de Vitorias e Ultima Vitoria */}
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                      <Award className="h-3.5 w-3.5 text-amber-600" />
                      {Number(c.totalVitorias || 0)} vitória(s) registrada(s)
                    </span>
                    {Number(c.valorTotal || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                        <TrendingUp className="h-3.5 w-3.5" />
                        {formatMoney(c.valorTotal)}
                      </span>
                    )}
                  </div>

                  {(c.totalParticipacoes != null ||
                    c.taxaVitoriaPercentual != null ||
                    c.recorrenciaMeses12m != null ||
                    c.dominanciaSegmentoPercentual != null) && (
                    <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5 border-t border-slate-200/70 pt-2 text-[10px]">
                      {c.totalParticipacoes != null && (
                        <div className="rounded bg-white px-2 py-1 border border-slate-100">
                          <span className="block text-slate-400">Participações</span>
                          <strong className="text-slate-800">{c.totalParticipacoes}</strong>
                        </div>
                      )}
                      {c.taxaVitoriaPercentual != null && (
                        <div className="rounded bg-white px-2 py-1 border border-slate-100">
                          <span className="block text-slate-400">Taxa de Vitória</span>
                          <strong className="text-emerald-700">{c.taxaVitoriaPercentual}%</strong>
                        </div>
                      )}
                      {c.recorrenciaMeses12m != null && (
                        <div className="rounded bg-white px-2 py-1 border border-slate-100">
                          <span className="block text-slate-400">Recorrência (12m)</span>
                          <strong className="text-[#081C3A]">{c.recorrenciaMeses12m} mês(es)</strong>
                        </div>
                      )}
                      {c.dominanciaSegmentoPercentual != null && (
                        <div className="rounded bg-white px-2 py-1 border border-slate-100">
                          <span className="block text-slate-400">Dominância</span>
                          <strong className="text-[#F97316]">{c.dominanciaSegmentoPercentual}%</strong>
                        </div>
                      )}
                    </div>
                  )}

                  {c.ultimaVitoria ? (
                    <div className="mt-2 border-t border-slate-200/70 pt-2 text-[11px] text-slate-600">
                      {typeof c.ultimaVitoria === 'string' ? (
                        <p className="font-bold text-slate-800">Última vitória: {formatDateBr(c.ultimaVitoria)}</p>
                      ) : (
                        <>
                          <p className="font-bold text-slate-800">
                            Última vitória: {formatDateBr(c.ultimaVitoria.data)} · {formatMoney(c.ultimaVitoria.valor)}
                          </p>
                          <p className="mt-0.5 font-medium text-slate-700">{c.ultimaVitoria.orgao}</p>
                          <p className="mt-0.5 line-clamp-2 text-slate-500">{c.ultimaVitoria.objeto}</p>
                        </>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {Number(c.totalParticipacoes || 0) > 0
                        ? `Esta empresa já competiu em ${c.totalParticipacoes} disputa(s) deste ramo, mas ainda não teve vitória registrada na amostra. Vale acompanhar de perto.`
                        : 'Empresa ativa neste mesmo ramo de atividade, porém sem contratos ou participações públicas localizadas até o momento.'}
                    </p>
                  )}
                </div>

                {/* Orgaos em que Ganhou */}
                {temOrgaos && (
                  <div>
                    <p className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-slate-700">
                      <Building2 className="h-3.5 w-3.5 text-[#0070C0]" />
                      Órgãos em que ganhou:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(c.orgaosGanhos || []).slice(0, 4).map((o, i) => {
                        const nomeOrg = typeof o === 'string' ? o : o.orgao;
                        const qtdOrg = typeof o === 'string' ? null : o.totalVitorias;
                        const valOrg = typeof o === 'string' ? 0 : Number(o.valorTotal || 0);
                        return (
                          <span
                            key={`org-${i}`}
                            className="rounded-lg border border-blue-100 bg-blue-50/70 px-2 py-0.5 text-[10px] font-semibold text-[#081C3A]"
                            title={qtdOrg != null ? `${nomeOrg} — ${qtdOrg} vitória(s) · ${formatMoney(valOrg)}` : nomeOrg}
                          >
                            {nomeOrg.slice(0, 34)} {qtdOrg != null ? `(${qtdOrg}x)` : ''}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Historico de Vitorias Expansivel */}
                {aberto && temHistorico && (
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-[11px]">
                    <p className="mb-1.5 font-bold text-slate-700">Histórico recente de vitórias:</p>
                    <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                      {(c.historicoVitorias || []).map((h, i) => (
                        <div key={`hist-${i}`} className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                          <div className="flex items-center justify-between gap-2 font-bold text-slate-800">
                            <span className="truncate">{h.orgao}</span>
                            <span className="shrink-0 text-emerald-700">{formatMoney(h.valor)}</span>
                          </div>
                          <p className="text-[10px] text-slate-500">
                            {formatDateBr(h.data)} · {h.objeto.slice(0, 90)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Rodape de acoes */}
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {temHistorico ? (
                  <button
                    type="button"
                    onClick={() => setExpandidoCnpj((prev) => ({ ...prev, [c.cnpj]: !prev[c.cnpj] }))}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-[#081C3A] cursor-pointer"
                  >
                    {aberto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    {aberto ? 'Ocultar histórico' : `Histórico (${c.historicoVitorias?.length})`}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Habilitação ativa no ramo
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onAuditarCnpj(c.cnpj)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#081C3A] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#0f2b56] cursor-pointer"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  {actionLabel}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
