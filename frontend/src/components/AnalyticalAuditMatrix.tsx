import React, { useState } from 'react';
import { ShieldCheck, AlertTriangle, XCircle, HelpCircle, ChevronDown, ChevronUp, FileCheck2 } from 'lucide-react';

export interface AnalyticalTestItem {
  testId: string;
  eixo: string;
  nomeTeste: string;
  status: 'CONFORME' | 'ALERTA' | 'CRITICO' | 'INCONCLUSIVO';
  tipoEpistemico: string;
  fundamentoLegal: string;
  evidenciaLiteral: string;
  referenciaDocumento: string;
  diagnostico: string;
  acaoRecomendada: string;
}

export interface AnalyticalReportData {
  noticeId: string;
  executadoEm: string;
  scoreRiscoGlobal: number;
  resumoContagem: {
    conforme: number;
    alerta: number;
    critico: number;
    inconclusivo: number;
  };
  testes: AnalyticalTestItem[];
}

interface Props {
  report: AnalyticalReportData | null | undefined;
}

const STATUS_STYLE: Record<
  AnalyticalTestItem['status'],
  { label: string; badge: string; border: string; Icon: React.ElementType }
> = {
  CONFORME: {
    label: 'Conforme',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    border: 'border-slate-200',
    Icon: ShieldCheck,
  },
  ALERTA: {
    label: 'Alerta',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    border: 'border-amber-200/80',
    Icon: AlertTriangle,
  },
  CRITICO: {
    label: 'Crítico',
    badge: 'bg-red-50 text-red-800 border-red-200',
    border: 'border-red-200',
    Icon: XCircle,
  },
  INCONCLUSIVO: {
    label: 'Inconclusivo',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
    border: 'border-slate-200',
    Icon: HelpCircle,
  },
};

export const AnalyticalAuditMatrix: React.FC<Props> = ({ report }) => {
  const [expandido, setExpandido] = useState(true);

  if (!report || !Array.isArray(report.testes) || report.testes.length === 0) {
    return null;
  }

  const { scoreRiscoGlobal, resumoContagem, testes } = report;
  const riskColor =
    scoreRiscoGlobal >= 50
      ? 'text-red-700 bg-red-50 border-red-200'
      : scoreRiscoGlobal >= 20
      ? 'text-amber-800 bg-amber-50 border-amber-200'
      : 'text-emerald-800 bg-emerald-50 border-emerald-200';

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div className="flex items-center gap-2.5">
          <FileCheck2 className="w-4 h-4 text-[#0B192C]" />
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0B192C]">
              Matriz de Testes Analíticos (Lei 14.133/2021)
            </h3>
            <p className="text-[11px] text-slate-500">
              Verificação sistemática por eixo jurídico, financeiro e de aderência cadastral
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold tabular-nums ${riskColor}`}>
            Risco Global: {scoreRiscoGlobal}/100
          </span>
          <span className="px-2 py-1 rounded-md bg-emerald-50 text-emerald-800 text-[11px] font-bold tabular-nums">
            {resumoContagem.conforme} Conformes
          </span>
          {resumoContagem.alerta > 0 && (
            <span className="px-2 py-1 rounded-md bg-amber-50 text-amber-800 text-[11px] font-bold tabular-nums">
              {resumoContagem.alerta} Alertas
            </span>
          )}
          {resumoContagem.critico > 0 && (
            <span className="px-2 py-1 rounded-md bg-red-50 text-red-800 text-[11px] font-bold tabular-nums">
              {resumoContagem.critico} Críticos
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpandido((v) => !v)}
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-[#0B192C] cursor-pointer"
            title={expandido ? 'Recolher testes' : 'Expandir testes'}
          >
            {expandido ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expandido && (
        <div className="p-4 grid md:grid-cols-2 gap-3">
          {testes.map((teste) => {
            const cfg = STATUS_STYLE[teste.status] || STATUS_STYLE.INCONCLUSIVO;
            const StatusIcon = cfg.Icon;
            return (
              <div
                key={teste.testId}
                className={`p-3.5 rounded-xl border bg-white space-y-2 ${cfg.border}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      {teste.testId} • {teste.eixo.replace(/_/g, ' ')}
                    </span>
                    <h4 className="text-xs font-extrabold text-[#0B192C] leading-snug">
                      {teste.nomeTeste}
                    </h4>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${cfg.badge}`}
                  >
                    <StatusIcon className="w-3 h-3" />
                    {cfg.label}
                  </span>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed">{teste.diagnostico}</p>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600">
                  <span className="font-bold text-slate-800 block mb-0.5">
                    Evidência ({teste.referenciaDocumento}):
                  </span>
                  <span className="italic">"{teste.evidenciaLiteral}"</span>
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-500">{teste.fundamentoLegal}</span>
                  <span className="font-bold text-[#EA580C]">{teste.acaoRecomendada}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
