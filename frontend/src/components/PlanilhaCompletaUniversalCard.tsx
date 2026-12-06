import React, { useState } from 'react';
import toast from 'react-hot-toast';
import api from '@/services/api';

interface Props {
  segmento: 'SERVICOS_MAO_DE_OBRA' | 'ENGENHARIA_OBRAS' | 'COMERCIO_PRODUTOS' | 'TI_SAAS_SERVICOS';
  orgao: string;
  numeroEdital: string;
  objeto: string;
  empresaNome: string;
  empresaCnpj: string;
  valorMaximoEdital: number;
  regimeTributario?: string;
}

export const PlanilhaCompletaUniversalCard: React.FC<Props> = ({
  segmento,
  orgao,
  numeroEdital,
  objeto,
  empresaNome,
  empresaCnpj,
  valorMaximoEdital,
  regimeTributario,
}) => {
  const [modoArredondamento, setModoArredondamento] = useState<'ROUND' | 'TRUNC'>('ROUND');
  const [prazoMeses, setPrazoMeses] = useState<number>(12);
  const [issPct, setIssPct] = useState<number>(3);
  const [lucroDesejadoPct, setLucroDesejadoPct] = useState<number>(8);
  const [lucroMinimoPct, setLucroMinimoPct] = useState<number>(3);
  const [postos, setPostos] = useState<any[]>([
    {
      cargo: 'Profissional / Operador Alocado',
      cbo: '',
      quantidadeFuncionarios: 4,
      escala: '44h semanais',
      salarioBase: 1650,
      adicionalPericulosidadePct: 0,
      adicionalInsalubridadePct: 0,
      valeTransporteDia: 10,
      valeAlimentacaoDia: 26,
      uniformesEpisMes: 65,
      materiaisEquipamentosMes: 100,
    },
  ]);
  const [resultado, setResultado] = useState<any>(null);
  const [calculando, setCalculando] = useState(false);

  const fmt = (v: number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const fmtPct = (v: number) => `${Number(v || 0).toFixed(2).replace('.', ',')}%`;

  const isSimples = String(regimeTributario || '').toUpperCase().includes('SIMPLES');
  const payload = () => ({
    segmento,
    modoArredondamento,
    orgao: orgao || 'Órgão Licitante',
    numeroEdital: numeroEdital || 'Edital Oficial',
    objeto: objeto || 'Contratação de Serviços / Fornecimento',
    empresaNome: empresaNome || 'Empresa Licitante',
    empresaCnpj: empresaCnpj || '',
    valorMaximoEdital: Number(valorMaximoEdital) || 0,
    prazoMeses,
    postos,
    citl: {
      administracaoCentralPct: 4.0,
      lucroDesejadoPct,
      lucroMinimoPct,
      issPct: isSimples ? Math.max(issPct, 6.0) : issPct,
      pisPct: isSimples ? 0 : 0.65,
      cofinsPct: isSimples ? 0 : 3.0,
      desonerado: false,
    },
  });

  const calcular = async () => {
    setCalculando(true);
    try {
      const resp = await api.post('/engenharia/planilha-completa/simular', payload());
      setResultado(resp.data?.data || null);
      toast.success('Planilha completa (Módulos 1–6) e cenários de lance calculados!');
    } catch {
      toast.error('Não foi possível calcular a planilha completa.');
    } finally {
      setCalculando(false);
    }
  };

  const baixarExcel = async () => {
    try {
      const resp = await api.post('/engenharia/planilha-completa/exportar-xlsx', payload(), { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([resp.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Planilha_Completa_Licitacao.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Planilha Excel (.xlsx) exportada com fórmulas abertas!');
    } catch {
      toast.error('Erro ao baixar a planilha Excel.');
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Planilha Completa por Nº de Funcionários (Módulos 1–6) & Cenários de Lance</h2>
          <p className="text-xs text-slate-500">
            Calcula Remuneração, Férias/13º, Encargos (INSS/RAT/FGTS), VT/VA, Rescisão, Ausentes, Insumos, BDI/CITL e gera Excel com estratégia Abertura, Alvo e Limite.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={modoArredondamento} onChange={(e) => setModoArredondamento(e.target.value as any)} className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold">
            <option value="ROUND">Arredondamento Padrão TCU — 2 Casas</option>
            <option value="TRUNC">Truncamento do Edital — 2 Casas</option>
          </select>
          <button onClick={calcular} disabled={calculando} className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 disabled:opacity-60">
            {calculando ? 'Calculando...' : 'Calcular Planilha & Lances'}
          </button>
          <button onClick={baixarExcel} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
            Baixar Excel (.xlsx)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="font-semibold text-slate-600">Prazo Contrato (meses)</label>
          <input type="number" min={1} max={60} value={prazoMeses} onChange={(e) => setPrazoMeses(Number(e.target.value) || 12)} className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-1.5" />
        </div>
        <div>
          <label className="font-semibold text-slate-600">ISS Municipal (%)</label>
          <input type="number" step="0.1" value={issPct} onChange={(e) => setIssPct(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-1.5" />
        </div>
        <div>
          <label className="font-semibold text-slate-600">Lucro Alvo (%)</label>
          <input type="number" step="0.5" value={lucroDesejadoPct} onChange={(e) => setLucroDesejadoPct(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-1.5" />
        </div>
        <div>
          <label className="font-semibold text-slate-600">Lucro Mínimo Limite (%)</label>
          <input type="number" step="0.5" value={lucroMinimoPct} onChange={(e) => setLucroMinimoPct(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-1.5" />
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800">Cargos e Quantidade de Funcionários</span>
          <button
            type="button"
            onClick={() => setPostos((p) => [...p, { cargo: '', cbo: '', quantidadeFuncionarios: 1, escala: '44h semanais', salarioBase: 1650, adicionalPericulosidadePct: 0, adicionalInsalubridadePct: 0, valeTransporteDia: 10, valeAlimentacaoDia: 26, uniformesEpisMes: 60, materiaisEquipamentosMes: 0 }])}
            className="text-xs font-semibold text-orange-600"
          >
            + Adicionar Cargo
          </button>
        </div>
        {postos.map((p, i) => (
          <div key={i} className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
            <input placeholder="Cargo / Posto" value={p.cargo} onChange={(e) => setPostos((prev) => prev.map((x, idx) => idx === i ? { ...x, cargo: e.target.value } : x))} className="md:col-span-2 rounded-lg border border-slate-300 px-2 py-1.5" />
            <input type="number" title="Qtd. Funcionários" placeholder="Qtd. Func." value={p.quantidadeFuncionarios} onChange={(e) => setPostos((prev) => prev.map((x, idx) => idx === i ? { ...x, quantidadeFuncionarios: Number(e.target.value) } : x))} className="rounded-lg border border-slate-300 px-2 py-1.5" />
            <input type="number" title="Salário-Base (R$)" placeholder="Salário (R$)" value={p.salarioBase} onChange={(e) => setPostos((prev) => prev.map((x, idx) => idx === i ? { ...x, salarioBase: Number(e.target.value) } : x))} className="rounded-lg border border-slate-300 px-2 py-1.5" />
            <input type="number" title="Vale-Alimentação/dia" placeholder="VA/dia" value={p.valeAlimentacaoDia} onChange={(e) => setPostos((prev) => prev.map((x, idx) => idx === i ? { ...x, valeAlimentacaoDia: Number(e.target.value) } : x))} className="rounded-lg border border-slate-300 px-2 py-1.5" />
            <input type="number" title="Uniformes/EPIs/mês" placeholder="EPI/mês" value={p.uniformesEpisMes} onChange={(e) => setPostos((prev) => prev.map((x, idx) => idx === i ? { ...x, uniformesEpisMes: Number(e.target.value) } : x))} className="rounded-lg border border-slate-300 px-2 py-1.5" />
          </div>
        ))}
      </div>

      {resultado && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-slate-500">Equipe ({resultado.totalFuncionarios} func.) / Mês</div>
              <div className="text-base font-bold text-slate-900 mt-0.5">{fmt(resultado.precoMensalTotal)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-slate-500">Lance Abertura ({fmtPct(resultado.estrategiaLances.descontoAberturaPct)})</div>
              <div className="text-base font-bold text-slate-900 mt-0.5">{fmt(resultado.estrategiaLances.valorAbertura)}</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-emerald-700">Lance Alvo ({fmtPct(resultado.estrategiaLances.descontoAlvoPct)})</div>
              <div className="text-base font-bold text-emerald-900 mt-0.5">{fmt(resultado.estrategiaLances.valorAlvo)}</div>
            </div>
            <div className="p-3 rounded-xl bg-orange-50 border border-orange-200">
              <div className="text-orange-700">Piso Limite ({fmtPct(resultado.estrategiaLances.descontoLimitePct)})</div>
              <div className="text-base font-bold text-orange-900 mt-0.5">{fmt(resultado.estrategiaLances.valorLimiteWalkAway)}</div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2">Desconto</th>
                  <th className="py-2">Valor Proposta</th>
                  <th className="py-2">% Orçado</th>
                  <th className="py-2">Lucro Líquido Est.</th>
                  <th className="py-2">Margem Líq.</th>
                  <th className="py-2">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {resultado.cenariosDesconto.map((c: any) => (
                  <tr key={c.descontoPct}>
                    <td className="py-1.5 font-semibold">{fmtPct(c.descontoPct)}</td>
                    <td className="py-1.5 font-semibold text-slate-900">{fmt(c.valorProposta)}</td>
                    <td className="py-1.5">{fmtPct(c.percentualSobreOrcado)}</td>
                    <td className={`py-1.5 font-semibold ${c.lucroLiquidoEstimado <= 0 ? 'text-red-600' : 'text-emerald-700'}`}>{fmt(c.lucroLiquidoEstimado)}</td>
                    <td className="py-1.5">{fmtPct(c.margemLiquidaPct)}</td>
                    <td className="py-1.5">
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${c.situacao === 'SEGURA' ? 'bg-emerald-100 text-emerald-800' : c.situacao === 'PREJUIZO' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
                        {c.situacao === 'SEGURA' ? 'Segura' : c.situacao === 'PREJUIZO' ? 'Prejuízo' : c.situacao === 'GARANTIA_ADICIONAL' ? 'Garantia Adicional (85%)' : 'Risco Inexequibilidade'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};