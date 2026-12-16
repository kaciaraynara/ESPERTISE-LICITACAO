import React, { useMemo, useState } from 'react';
import brazilMap from '@svg-maps/brazil';
import { MapPin, Building2, Trophy, Filter, RotateCcw } from 'lucide-react';

export interface MapaUfItem {
  uf: string;
  totalEmpresas: number;
  totalVitorias: number;
  valorTotal: number;
  principaisCidades?: string[];
  empresas?: Array<{
    cnpj: string;
    razaoSocial: string;
    municipio?: string | null;
    totalVitorias: number;
    valorTotal: number;
  }>;
}

interface BrasilConcorrentesMapProps {
  dadosPorUf: MapaUfItem[];
  ufSelecionada?: string;
  ufEdital?: string;
  onSelectUf?: (uf: string) => void;
}

const REGIAO_BY_UF: Record<string, string> = {
  AC: 'Norte', AM: 'Norte', AP: 'Norte', PA: 'Norte', RO: 'Norte', RR: 'Norte', TO: 'Norte',
  AL: 'Nordeste', BA: 'Nordeste', CE: 'Nordeste', MA: 'Nordeste', PB: 'Nordeste',
  PE: 'Nordeste', PI: 'Nordeste', RN: 'Nordeste', SE: 'Nordeste',
  DF: 'Centro-Oeste', GO: 'Centro-Oeste', MS: 'Centro-Oeste', MT: 'Centro-Oeste',
  ES: 'Sudeste', MG: 'Sudeste', RJ: 'Sudeste', SP: 'Sudeste',
  PR: 'Sul', RS: 'Sul', SC: 'Sul',
};

const LABEL_POS: Record<string, { x: number; y: number }> = {
  RR: { x: 228, y: 58 },
  AP: { x: 356, y: 62 },
  AM: { x: 165, y: 145 },
  PA: { x: 342, y: 155 },
  MA: { x: 438, y: 165 },
  CE: { x: 518, y: 168 },
  RN: { x: 562, y: 185 },
  PB: { x: 566, y: 206 },
  PE: { x: 552, y: 224 },
  AL: { x: 564, y: 244 },
  SE: { x: 552, y: 262 },
  PI: { x: 472, y: 198 },
  TO: { x: 392, y: 238 },
  AC: { x: 64, y: 215 },
  RO: { x: 175, y: 245 },
  MT: { x: 278, y: 280 },
  BA: { x: 486, y: 282 },
  GO: { x: 365, y: 335 },
  DF: { x: 395, y: 325 },
  MG: { x: 446, y: 382 },
  ES: { x: 510, y: 398 },
  MS: { x: 285, y: 395 },
  SP: { x: 388, y: 442 },
  RJ: { x: 472, y: 442 },
  PR: { x: 348, y: 488 },
  SC: { x: 362, y: 530 },
  RS: { x: 326, y: 580 },
};

function formatMoeda(v: number): string {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const BrasilConcorrentesMap: React.FC<BrasilConcorrentesMapProps> = ({
  dadosPorUf,
  ufSelecionada,
  ufEdital,
  onSelectUf,
}) => {
  const [hoverUf, setHoverUf] = useState<string | null>(null);

  const mapaPorSigla = useMemo(() => {
    const m = new Map<string, MapaUfItem>();
    for (const item of dadosPorUf || []) {
      const uf = String(item?.uf || '').trim().toUpperCase();
      if (uf.length === 2) m.set(uf, item);
    }
    return m;
  }, [dadosPorUf]);

  const maxEmpresas = useMemo(() => {
    let max = 1;
    for (const item of dadosPorUf || []) {
      if (item.totalEmpresas > max) max = item.totalEmpresas;
    }
    return max;
  }, [dadosPorUf]);

  const ufAtiva = useMemo(() => {
    const h = hoverUf?.toUpperCase();
    if (h && mapaPorSigla.has(h)) return h;
    const sel = ufSelecionada?.toUpperCase();
    if (sel && mapaPorSigla.has(sel)) return sel;
    const ed = ufEdital?.toUpperCase();
    if (ed && mapaPorSigla.has(ed)) return ed;
    return dadosPorUf?.[0]?.uf?.toUpperCase() || 'SP';
  }, [hoverUf, ufSelecionada, ufEdital, dadosPorUf, mapaPorSigla]);

  const detalheUf = mapaPorSigla.get(ufAtiva);
  const ufNome = useMemo(() => {
    const found = brazilMap.locations.find((l) => l.id.toUpperCase() === ufAtiva);
    return found?.name || ufAtiva;
  }, [ufAtiva]);

  const getFillColor = (uf: string, dado?: MapaUfItem) => {
    const isSel = uf === (ufSelecionada || '').toUpperCase();
    const isEdital = uf === (ufEdital || '').toUpperCase();
    const isHover = uf === (hoverUf || '').toUpperCase();

    if (isSel) return '#081C3A';
    if (!dado || dado.totalEmpresas === 0) {
      return isHover ? '#CBD5E1' : '#E2E8F0';
    }
    if (isEdital) return isHover ? '#C2410C' : '#EA580C';

    const ratio = dado.totalEmpresas / maxEmpresas;
    if (ratio >= 0.7) return '#1D4ED8';
    if (ratio >= 0.35) return '#3B82F6';
    return '#93C5FD';
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h4 className="text-sm font-extrabold text-[#081C3A] flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#FF6600]" />
            Mapa Geográfico de Concorrentes no Brasil
          </h4>
          <p className="text-xs text-slate-500">
            Passe o mouse ou clique em qualquer estado para ver empresas, vitórias e volume contratado.
          </p>
        </div>
        {ufSelecionada && onSelectUf && (
          <button
            type="button"
            onClick={() => onSelectUf('')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Ver Brasil inteiro
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 pt-3 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7">
          <div className="relative rounded-xl border border-slate-200 bg-gradient-to-b from-sky-50/50 to-slate-50 p-3">
            <svg
              viewBox={brazilMap.viewBox}
              className="w-full max-h-[380px] select-none"
              role="img"
              aria-label="Mapa interativo do Brasil por estado"
            >
              {brazilMap.locations.map((loc) => {
                const uf = loc.id.toUpperCase();
                const dado = mapaPorSigla.get(uf);
                const isHover = hoverUf === uf;
                const isSel = ufSelecionada?.toUpperCase() === uf;
                return (
                  <path
                    key={uf}
                    d={loc.path}
                    fill={getFillColor(uf, dado)}
                    stroke={isSel || isHover ? '#081C3A' : '#FFFFFF'}
                    strokeWidth={isSel || isHover ? 2 : 1.1}
                    className="transition-colors duration-150 cursor-pointer"
                    onMouseEnter={() => setHoverUf(uf)}
                    onMouseLeave={() => setHoverUf(null)}
                    onClick={() => onSelectUf && onSelectUf(uf)}
                  >
                    <title>
                      {loc.name} ({uf}): {dado ? `${dado.totalEmpresas} empresa(s), ${dado.totalVitorias} vitória(s)` : 'Sem registros'}
                    </title>
                  </path>
                );
              })}

              {brazilMap.locations.map((loc) => {
                const uf = loc.id.toUpperCase();
                const pos = LABEL_POS[uf];
                if (!pos) return null;
                const dado = mapaPorSigla.get(uf);
                const temDados = Boolean(dado && dado.totalEmpresas > 0);
                const isSel = ufSelecionada?.toUpperCase() === uf;
                const isEdital = uf === (ufEdital || '').toUpperCase();
                const textoClaro = isSel || (temDados && (isEdital || (dado!.totalEmpresas / maxEmpresas) >= 0.35));

                return (
                  <g
                    key={`lbl-${uf}`}
                    className="pointer-events-none"
                  >
                    <text
                      x={pos.x}
                      y={pos.y}
                      textAnchor="middle"
                      fontSize={temDados ? 11 : 9}
                      fontWeight={temDados ? 800 : 600}
                      fill={textoClaro ? '#FFFFFF' : '#334155'}
                    >
                      {uf}
                    </text>
                    {temDados && (
                      <text
                        x={pos.x}
                        y={pos.y + 12}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={800}
                        fill={textoClaro ? '#FEF08A' : '#0F172A'}
                      >
                        {dado!.totalEmpresas}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-[#3B82F6]" /> Estados com concorrentes
            </span>
            {ufEdital && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-[#EA580C]" /> Estado da empresa/edital ({ufEdital.toUpperCase()})
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-[#081C3A]" /> Estado selecionado
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 min-h-[280px]">
          <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Região {REGIAO_BY_UF[ufAtiva] || 'Brasil'}
              </span>
              <h5 className="text-base font-extrabold text-[#081C3A]">
                {ufNome} ({ufAtiva})
              </h5>
            </div>
            {onSelectUf && (
              <button
                type="button"
                onClick={() => onSelectUf(ufAtiva)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#081C3A] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Filter className="h-3 w-3" /> Filtrar estado
              </button>
            )}
          </div>

          {detalheUf ? (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                  <div className="text-slate-500 flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5 text-[#0070C0]" /> Empresas
                  </div>
                  <div className="mt-0.5 text-base font-extrabold text-[#081C3A]">
                    {detalheUf.totalEmpresas}
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                  <div className="text-slate-500 flex items-center gap-1">
                    <Trophy className="h-3.5 w-3.5 text-[#FF6600]" /> Vitórias
                  </div>
                  <div className="mt-0.5 text-base font-extrabold text-[#081C3A]">
                    {detalheUf.totalVitorias}
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-700">
                <strong>Volume contratado:</strong> {formatMoeda(detalheUf.valorTotal)}
              </div>

              {detalheUf.principaisCidades && detalheUf.principaisCidades.length > 0 && (
                <div className="text-xs text-slate-600">
                  <strong>Cidades:</strong> {detalheUf.principaisCidades.join(', ')}
                </div>
              )}

              {detalheUf.empresas && detalheUf.empresas.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold uppercase text-slate-500">
                    Principais concorrentes neste estado:
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                    {detalheUf.empresas.map((emp) => (
                      <div
                        key={emp.cnpj}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <div className="font-bold text-slate-800 truncate">{emp.razaoSocial}</div>
                        <div className="text-[11px] text-slate-500">
                          {emp.municipio || ufAtiva} · {emp.totalVitorias} vitória(s) · {formatMoeda(emp.valorTotal)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-2 py-2 text-xs text-slate-500">
              <p>Nenhum concorrente mapeado para {ufNome} ({ufAtiva}) na amostra atual.</p>
              {dadosPorUf.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {dadosPorUf.slice(0, 8).map((item) => (
                    <button
                      key={item.uf}
                      type="button"
                      onClick={() => onSelectUf && onSelectUf(item.uf)}
                      className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#0070C0] hover:bg-blue-100 cursor-pointer"
                    >
                      {item.uf}: {item.totalEmpresas}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
