import { useQuery } from '@tanstack/react-query';
import { Building2, CheckCircle2, Clock3, ExternalLink, Landmark, Loader2, ShieldAlert } from 'lucide-react';
import { capagApi } from '../services/api';

interface CapagSaudeFiscalCardProps {
  cnpj?: string;
  uf?: string;
  municipio?: string;
  orgao?: string;
}

interface CapagResponse {
  encontrado: boolean;
  ente: {
    codIbge: string;
    nome: string;
    uf: string;
    regiao: string;
    esfera: string;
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
  avisoTransparencia: string;
  linksOficiais: {
    capagPortal: string;
    capagDataset: string;
    siconfiEnte: string | null;
  };
}

export function CapagSaudeFiscalCard({ cnpj, uf, municipio, orgao }: CapagSaudeFiscalCardProps) {
  const queryMunicipio = municipio || orgao || '';
  const hasParams = Boolean(cnpj || queryMunicipio);

  const { data, isLoading } = useQuery<CapagResponse | null>({
    queryKey: ['capag-saude-fiscal', cnpj || '', uf || '', queryMunicipio],
    enabled: hasParams,
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const resp = await capagApi.consultar({
        cnpj: cnpj || undefined,
        uf: uf || undefined,
        municipio: queryMunicipio || undefined,
      });
      return resp?.data?.data ?? null;
    },
  });

  if (!hasParams) return null;

  const situacao = data?.saudeFiscalSiconfi?.situacao;
  const badge =
    situacao === 'EM_DIA'
      ? {
          label: 'Entregas fiscais em dia',
          classes: 'border-emerald-200 bg-emerald-50 text-emerald-700',
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        }
      : situacao === 'PARCIAL'
      ? {
          label: 'Entregas parciais',
          classes: 'border-amber-200 bg-amber-50 text-amber-700',
          icon: <Clock3 className="h-3.5 w-3.5" />,
        }
      : {
          label: 'Consulta recomendada',
          classes: 'border-slate-200 bg-slate-50 text-slate-600',
          icon: <ShieldAlert className="h-3.5 w-3.5" />,
        };

  return (
    <section className="rounded-[28px] border border-gray-100 bg-white p-5 shadow-sm shadow-[0_4px_20px_rgba(30,58,138,0.05)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-brand-blue">
            <Landmark className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-brand-blue">Saúde fiscal do órgão comprador</h2>
            <p className="text-xs text-slate-500">Dados oficiais do Tesouro Nacional (SICONFI / CAPAG)</p>
          </div>
        </div>

        {!isLoading && data?.encontrado && (
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${badge.classes}`}>
            {badge.icon}
            {badge.label}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-brand-blue" />
          Consultando situação fiscal no Tesouro Nacional...
        </div>
      ) : data?.encontrado && data.ente ? (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ente federativo</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Building2 className="h-3.5 w-3.5 text-brand-blue shrink-0" />
                <span className="truncate">{data.ente.nome} - {data.ente.uf}</span>
              </p>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Esfera / População</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {data.ente.esfera === 'MUNICIPAL' ? 'Municipal' : data.ente.esfera === 'ESTADUAL' ? 'Estadual' : data.ente.esfera}
                {data.ente.populacao ? ` • ${data.ente.populacao.toLocaleString('pt-BR')} hab.` : ''}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Entregas em {data.saudeFiscalSiconfi?.exercicioReferencia ?? new Date().getFullYear()}
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {data.saudeFiscalSiconfi?.totalEntregas ?? 0} registrada(s)
              </p>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Relatórios homologados</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {data.saudeFiscalSiconfi?.relatoriosHomologados ?? 0}
              </p>
            </div>
          </div>

          {data.saudeFiscalSiconfi?.resumo && (
            <p className="text-xs leading-5 text-slate-700">{data.saudeFiscalSiconfi.resumo}</p>
          )}

          <p className="rounded-2xl border border-blue-100 bg-blue-50/50 px-3.5 py-2.5 text-[11px] leading-5 text-slate-700">
            {data.avisoTransparencia}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={data.linksOficiais.capagPortal}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#081C3A] hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-white transition"
            >
              Consultar nota CAPAG oficial
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href={data.linksOficiais.capagDataset}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-[#081C3A] transition"
            >
              Dados abertos do Tesouro
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs leading-5 text-slate-600">
            {data?.avisoTransparencia ||
              'Você pode consultar diretamente a capacidade de pagamento oficial deste ente no portal do Tesouro Transparente.'}
          </p>
          <a
            href={data?.linksOficiais?.capagPortal || 'https://www.tesourotransparente.gov.br/temas/estados-e-municipios/capacidade-de-pagamento-capag'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-[#081C3A] transition shrink-0"
          >
            Abrir Tesouro Transparente
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </section>
  );
}
