import React, { useMemo, useState } from 'react';
import { MapPin, Building2, Trophy, X } from 'lucide-react';

export interface MapaUfItem {
  uf: string;
  totalEmpresas: number;
  totalVitorias: number;
  totalParticipacoes?: number;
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
  titulo?: string;
  subtitulo?: string;
}

const UFS_COORD: Record<string, { nome: string; regiao: string; x: number; y: number }> = {
  RR: { nome: 'Roraima', regiao: 'Norte', x: 165, y: 42 },
  AP: { nome: 'Amapá', regiao: 'Norte', x: 258, y: 48 },
  AM: { nome: 'Amazonas', regiao: 'Norte', x: 118, y: 112 },
  PA: { nome: 'Pará', regiao: 'Norte', x: 250, y: 120 },
  AC: { nome: 'Acre', regiao: 'Norte', x: 60, y: 158 },
  RO: { nome: 'Rondônia', regiao: 'Norte', x: 138, y: 185 },
  TO: { nome: 'Tocantins', regiao: 'Norte', x: 286, y: 185 },
  MA: { nome: 'Maranhão', regiao: 'Nordeste', x: 325, y: 128 },
  PI: { nome: 'Piauí', regiao: 'Nordeste', x: 356, y: 158 },
  CE: { nome: 'Ceará', regiao: 'Nordeste', x: 396, y: 126 },
  RN: { nome: 'Rio Grande do Norte', regiao: 'Nordeste', x: 432, y: 138 },
  PB: { nome: 'Paraíba', regiao: 'Nordeste', x: 434, y: 158 },
  PE: { nome: 'Pernambuco', regiao: 'Nordeste', x: 416, y: 174 },
  AL: { nome: 'Alagoas', regiao: 'Nordeste', x: 428, y: 192 },
  SE: { nome: 'Sergipe', regiao: 'Nordeste', x: 414, y: 206 },
  BA: { nome: 'Bahia', regiao: 'Nordeste', x: 365, y: 222 },
  MT: { nome: 'Mato Grosso', regiao: 'Centro-Oeste', x: 215, y: 225 },
  GO: { nome: 'Goiás', regiao: 'Centro-Oeste', x: 284, y: 254 },
  DF: { nome: 'Distrito Federal', regiao: 'Centro-Oeste', x: 304, y: 244 },
  MS: { nome: 'Mato Grosso do Sul', regiao: 'Centro-Oeste', x: 226, y: 296 },
  MG: { nome: 'Minas Gerais', regiao: 'Sudeste', x: 334, y: 286 },
  ES: { nome: 'Espírito Santo', regiao: 'Sudeste', x: 382, y: 294 },
  RJ: { nome: 'Rio de Janeiro', regiao: 'Sudeste', x: 366, y: 328 },
  SP: { nome: 'São Paulo', regiao: 'Sudeste', x: 296, y: 324 },
  PR: { nome: 'Paraná', regiao: 'Sul', x: 266, y: 356 },
  SC: { nome: 'Santa Catarina', regiao: 'Sul', x: 280, y: 384 },
  RS: { nome: 'Rio Grande do Sul', regiao: 'Sul', x: 250, y: 416 },
};

function formatMoeda(val: number): string {
  return Number(val || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export const BrasilConcorrentesMap: React.FC<BrasilConcorrentesMapProps> = ({
  dadosPorUf,
  ufSelecionada,
  ufEdital,
  onSelectUf,
  titulo = 'Mapa Interativo de Concorrentes por Região',
  subtitulo = 'Cada bola representa as empresas concorrentes encontradas no estado. Clique em uma bola para filtrar a região.',
}) => {
  const [ufHover, setUfHover] = useState<string | null>(null);

  const mapaDados = useMemo(() => {
    const m = new Map<string, MapaUfItem>();
    for (const item of dadosPorUf || []) {
      const code = String(item?.uf || '').trim().toUpperCase();
      if (UFS_COORD[code]) m.set(code, item);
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

  const ufAtiva = (ufHover || ufSelecionada || ufEdital || '').toUpperCase();
  const detalheUf = ufAtiva ? mapaDados.get(ufAtiva) : undefined;
  const infoCoord = ufAtiva ? UFS_COORD[ufAtiva] : undefined;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-[#081C3A] flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#FF6600]" />
            {titulo}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">{subtitulo}</p>
        </div>

        {ufSelecionada && onSelectUf && (
          <button
            type="button"
            onClick={() => onSelectUf('')}
            className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-bold text-[#C2410C] hover:bg-orange-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Filtro ativo: {ufSelecionada} (Limpar)
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-center">
        <div className="lg:col-span-7 relative rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <svg
            viewBox="0 0 490 460"
            className="w-full h-auto max-h-[360px] select-none"
            role="img"
            aria-label="Mapa interativo do Brasil com concorrentes por estado"
          >
            {/* Contorno estilizado do territorio brasileiro */}
            <path
              d="M 135 28 L 200 32 L 268 38 L 312 95 L 395 112 L 448 135 L 445 182 L 395 245 L 385 315 L 325 352 L 295 392 L 252 442 L 222 418 L 235 375 L 205 322 L 195 275 L 155 215 L 105 198 L 48 175 L 55 130 L 92 75 Z"
              fill="#E2E8F0"
              fillOpacity={0.55}
              stroke="#CBD5E1"
              strokeWidth={2}
              strokeLinejoin="round"
            />

            {/* Divisores sutis de regioes */}
            <line x1="185" y1="55" x2="295" y2="210" stroke="#CBD5E1" strokeDasharray="4 4" strokeWidth={1} />
            <line x1="295" y1="210" x2="405" y2="225" stroke="#CBD5E1" strokeDasharray="4 4" strokeWidth={1} />
            <line x1="215" y1="335" x2="345" y2="345" stroke="#CBD5E1" strokeDasharray="4 4" strokeWidth={1} />

            {Object.entries(UFS_COORD).map(([uf, coord]) => {
              const dado = mapaDados.get(uf);
              const qtd = dado?.totalEmpresas || 0;
              const isSelected = ufSelecionada?.toUpperCase() === uf;
              const isEdital = ufEdital?.toUpperCase() === uf;
              const isHovered = ufHover === uf;

              const raio = qtd > 0
                ? Math.max(10, Math.min(26, 9 + Math.round((qtd / maxEmpresas) * 16)))
                : 6;

              const fill = isSelected
                ? '#FF6600'
                : isEdital && qtd > 0
                  ? '#EA580C'
                  : qtd > 0
                    ? '#0070C0'
                    : '#94A3B8';

              return (
                <g
                  key={uf}
                  transform={`translate(${coord.x}, ${coord.y})`}
                  onMouseEnter={() => setUfHover(uf)}
                  onMouseLeave={() => setUfHover((prev) => (prev === uf ? null : prev))}
                  onClick={() => {
                    if (!onSelectUf) return;
                    onSelectUf(isSelected ? '' : uf);
                  }}
                  className={onSelectUf ? 'cursor-pointer' : ''}
                >
                  {(isSelected || isEdital || isHovered) && qtd > 0 && (
                    <circle
                      r={raio + 5}
                      fill={isSelected || isEdital ? '#FF6600' : '#0070C0'}
                      fillOpacity={0.22}
                    />
                  )}
                  <circle
                    r={raio}
                    fill={fill}
                    fillOpacity={qtd > 0 ? 0.9 : 0.4}
                    stroke="#FFFFFF"
                    strokeWidth={isSelected || isHovered ? 2.5 : 1.5}
                  />
                  <text
                    textAnchor="middle"
                    dy={qtd > 0 ? '-1' : '3'}
                    fill="#FFFFFF"
                    fontSize={qtd > 0 ? '9' : '7.5'}
                    fontWeight="800"
                  >
                    {uf}
                  </text>
                  {qtd > 0 && (
                    <text
                      textAnchor="middle"
                      dy="9"
                      fill="#FFFFFF"
                      fontSize="8"
                      fontWeight="700"
                    >
                      {qtd}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-[#0070C0]" /> Estados com concorrentes (tamanho = quantidade)
            </span>
            {ufEdital && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-[#EA580C]" /> Região do edital ({ufEdital})
              </span>
            )}
          </div>
        </div>

        {/* Painel de detalhes da UF selecionada / em foco */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3 min-h-[240px]">
          {infoCoord && detalheUf ? (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#0070C0]">
                    Região {infoCoord.regiao}
                  </span>
                  <h4 className="text-base font-extrabold text-[#081C3A]">
                    {infoCoord.nome} ({detalheUf.uf})
                  </h4>
                </div>
                {onSelectUf && (
                  <button
                    type="button"
                    onClick={() => onSelectUf(ufSelecionada === detalheUf.uf ? '' : detalheUf.uf)}
                    className="rounded-lg bg-[#081C3A] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0f2d5e] cursor-pointer"
                  >
                    {ufSelecionada === detalheUf.uf ? 'Ver todos' : 'Filtrar estado'}
                  </button>
                )}
              </div>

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

              <div className="text-xs text-slate-600">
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
                  <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                    {detalheUf.empresas.map((emp) => (
                      <div key={emp.cnpj} className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-[11px]">
                        <div className="font-bold text-[#081C3A] truncate">{emp.razaoSocial}</div>
                        <div className="text-slate-500">
                          {emp.municipio ? `${emp.municipio} • ` : ''}{emp.totalVitorias} vitória(s) • {formatMoeda(emp.valorTotal)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col justify-center h-full space-y-2 py-4">
              <div className="text-xs font-bold text-[#081C3A]">
                Distribuição Nacional ({dadosPorUf.length} estado(s) com atuação)
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Passe o mouse ou clique em qualquer bola azul/laranja no mapa ao lado para ver as empresas concorrentes, cidades e volume contratado naquela região.
              </p>
              {dadosPorUf.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2">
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
