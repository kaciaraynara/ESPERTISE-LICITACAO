import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, ExternalLink, Gavel, Loader2, ShieldCheck, Users } from 'lucide-react';
import api from '../services/api';

interface PregoeiroItem {
  nome: string;
  cargo: string;
  origem: 'EDITAL_PDF' | 'ATA_PDF' | 'TCE_ESTADUAL';
  detalhe?: string;
}

interface ParticipanteItem {
  cnpj: string | null;
  razaoSocial: string;
  municipio?: string | null;
  uf?: string | null;
  papel: 'VENCEDOR' | 'PARTICIPANTE_ATA' | 'PARTICIPANTE_TCE';
  origem: string;
}

interface InteligenciaResponse {
  pregoeiros: PregoeiroItem[];
  equipeApoio: PregoeiroItem[];
  participantes: ParticipanteItem[];
  fontesConsultadas: string[];
  tce: {
    uf: string;
    orgaoTce: string;
    possuiApiAberta: boolean;
    portalUrl: string;
    observacao: string;
  };
  resumoTransparente: string;
}

interface EditalInteligenciaPanelProps {
  numeroControlePNCP?: string;
  numeroEdital?: string;
  orgao?: string;
  municipio?: string;
  uf?: string;
  dataAbertura?: string;
  compact?: boolean;
}

function formatCnpjDisplay(cnpj?: string | null): string {
  const d = String(cnpj || '').replace(/\D/g, '');
  if (d.length !== 14) return cnpj || '';
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

function labelPapel(papel: ParticipanteItem['papel']): { text: string; cls: string } {
  if (papel === 'VENCEDOR') {
    return { text: 'Vencedor', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (papel === 'PARTICIPANTE_ATA') {
    return { text: 'Em Ata', cls: 'bg-blue-50 text-blue-700 border-blue-200' };
  }
  return { text: 'Registrado no TCE', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
}

export function EditalInteligenciaPanel({
  numeroControlePNCP,
  numeroEdital,
  orgao,
  municipio,
  uf,
  dataAbertura,
  compact = false,
}: EditalInteligenciaPanelProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<InteligenciaResponse | null>(null);
  const [mostrarTodos, setMostrarTodos] = useState(false);

  useEffect(() => {
    if (!numeroControlePNCP && !municipio && !orgao) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .get('/concorrentes/inteligencia-edital', {
        params: {
          numeroControlePNCP,
          numeroEdital,
          orgao,
          municipio,
          uf,
          dataAbertura,
        },
      })
      .then((res) => {
        if (!cancelled && res.data?.success && res.data?.data) {
          setData(res.data.data);
        }
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [numeroControlePNCP, numeroEdital, orgao, municipio, uf, dataAbertura]);

  if (!numeroControlePNCP && !municipio && !orgao) return null;

  const participantesVisiveis = mostrarTodos
    ? data?.participantes || []
    : (data?.participantes || []).slice(0, compact ? 4 : 6);

  return (
    <section className={`rounded-[28px] border border-gray-100 bg-white ${compact ? 'p-4' : 'p-6'} shadow-sm`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
            <Gavel className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-brand-blue">
              Quem Conduz e Participantes (PNCP &amp; Tribunal de Contas)
            </h2>
            <p className="text-xs text-slate-500">
              {loading
                ? 'Consultando documentos oficiais do edital e base pública do Tribunal de Contas...'
                : data?.tce.observacao || 'Dados extraídos exclusivamente de fontes oficiais.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.tce && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                data.tce.possuiApiAberta
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {data.tce.possuiApiAberta ? `PNCP + ${data.tce.orgaoTce}` : `PNCP · ${data.tce.orgaoTce}`}
            </span>
          )}
          {data?.tce?.portalUrl && (
            <a
              href={data.tce.portalUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-blue hover:bg-slate-50"
            >
              <span>Portal {data.tce.orgaoTce}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs font-medium text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-brand-blue" />
          Buscando pregoeiro, comissão e fornecedores em fontes oficiais...
        </div>
      ) : !data ? (
        <p className="py-4 text-xs text-slate-500">
          Não foi possível consultar os detalhes complementares neste momento.
        </p>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* Coluna 1: Pregoeiro e Comissão */}
          <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <div className="mb-3 flex items-center gap-2">
              <Building2 className="h-4 w-4 text-brand-blue" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-blue">
                Pregoeiro e Comissão Responsável
              </h3>
            </div>

            {data.pregoeiros.length === 0 && data.equipeApoio.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-600">
                Nenhum nome de pregoeiro ou agente foi identificado nos arquivos digitais publicados para este edital até o momento.
              </p>
            ) : (
              <div className="space-y-2">
                {data.pregoeiros.map((p, idx) => (
                  <div key={`preg-${idx}`} className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                    <p className="text-xs font-bold text-slate-900">{p.nome}</p>
                    <p className="text-[11px] text-slate-600">
                      {p.cargo} {p.detalhe ? `· ${p.detalhe}` : ''}
                    </p>
                  </div>
                ))}
                {data.equipeApoio.slice(0, compact ? 3 : 6).map((e, idx) => (
                  <div key={`eq-${idx}`} className="rounded-xl border border-slate-100 bg-white/80 px-3 py-1.5">
                    <p className="text-xs font-semibold text-slate-800">{e.nome}</p>
                    <p className="text-[11px] text-slate-500">
                      {e.cargo} {e.detalhe ? `· ${e.detalhe}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Coluna 2: Participantes e Vencedores */}
          <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-brand-blue" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-brand-blue">
                  Participantes e Fornecedores ({data.participantes.length})
                </h3>
              </div>
              {data.participantes.length > (compact ? 4 : 6) && (
                <button
                  type="button"
                  onClick={() => setMostrarTodos((v) => !v)}
                  className="text-[11px] font-bold text-brand-blue hover:underline cursor-pointer"
                >
                  {mostrarTodos ? 'Ver menos' : `Ver todos (${data.participantes.length})`}
                </button>
              )}
            </div>

            {participantesVisiveis.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-600">
                Ainda não há ata, resultado homologado ou participantes publicados para esta disputa.
              </p>
            ) : (
              <div className="space-y-2">
                {participantesVisiveis.map((part, idx) => {
                  const badge = labelPapel(part.papel);
                  return (
                    <div
                      key={`part-${part.cnpj || idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900" title={part.razaoSocial}>
                          {part.razaoSocial}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {part.cnpj ? formatCnpjDisplay(part.cnpj) : 'CNPJ não informado'}
                          {part.municipio || part.uf
                            ? ` · ${[part.municipio, part.uf].filter(Boolean).join('/')}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                          {badge.text}
                        </span>
                        {part.cnpj && (
                          <Link
                            to={`/fornecedor/historico-concorrentes?busca=${encodeURIComponent(part.cnpj)}`}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-brand-blue hover:bg-slate-50"
                          >
                            Dossiê
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
