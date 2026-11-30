import { round2 } from './engenharia-engine.service';

export type TipoIntervencaoAditivo = 'OBRA_NOVA' | 'REFORMA';

export interface MedicaoRegistrada {
  numero: number;
  dataMedicao: string;
  valorMedidoBruto: number;
  observacao?: string;
}

export interface AditivoRegistrado {
  descricao: string;
  tipo: 'ACRESCIMO' | 'SUPRESSAO';
  valor: number;
}

export interface PosObraInput {
  valorContratoInicial: number;
  tipoIntervencao: TipoIntervencaoAditivo;
  dataBaseOrcamento: string;
  dataReferenciaAtual?: string;
  indiceReajustePercentual?: number;
  retencaoContratualPercentual?: number;
  medicoes: MedicaoRegistrada[];
  aditivos: AditivoRegistrado[];
}

export interface PosObraResultado {
  valorContratoInicial: number;
  valorContratoAtualizado: number;
  limiteLegalAditivoPercentual: 25 | 50;
  limiteAcrescimoValor: number;
  totalAcrescimos: number;
  totalSupressoes: number;
  percentualAcrescimoAtual: number;
  saldoDisponivelAcrescimo: number;
  excedeLimiteAditivo: boolean;
  totalMedidoBruto: number;
  totalRetido: number;
  totalLiquidoFaturado: number;
  saldoContratualRestante: number;
  percentualExecucaoFisicaFinanceira: number;
  diasDesdeDataBase: number;
  direitoReajusteAnual: boolean;
  valorReajusteEstimadoSobreSaldo: number;
  alertasPosObra: string[];
}

export function calcularPosObraEngenharia(input: PosObraInput): PosObraResultado {
  const valorContratoInicial = round2(Math.max(0, Number(input.valorContratoInicial) || 0));
  const tipoIntervencao: TipoIntervencaoAditivo = input.tipoIntervencao === 'REFORMA' ? 'REFORMA' : 'OBRA_NOVA';
  const limiteLegalAditivoPercentual: 25 | 50 = tipoIntervencao === 'REFORMA' ? 50 : 25;
  const retencaoPct = Math.max(0, Math.min(50, Number(input.retencaoContratualPercentual) || 0));
  const indiceReajuste = Number(input.indiceReajustePercentual) || 0;

  // Regra TCU: acréscimos e supressões são apurados separadamente (sem compensação)
  let totalAcrescimos = 0;
  let totalSupressoes = 0;
  for (const ad of input.aditivos || []) {
    const val = round2(Math.max(0, Number(ad.valor) || 0));
    if (ad.tipo === 'SUPRESSAO') {
      totalSupressoes = round2(totalSupressoes + val);
    } else {
      totalAcrescimos = round2(totalAcrescimos + val);
    }
  }

  const limiteAcrescimoValor = round2(valorContratoInicial * (limiteLegalAditivoPercentual / 100));
  const percentualAcrescimoAtual = valorContratoInicial > 0 ? round2((totalAcrescimos / valorContratoInicial) * 100) : 0;
  const saldoDisponivelAcrescimo = round2(Math.max(0, limiteAcrescimoValor - totalAcrescimos));
  const excedeLimiteAditivo = totalAcrescimos > limiteAcrescimoValor;
  const valorContratoAtualizado = round2(Math.max(0, valorContratoInicial + totalAcrescimos - totalSupressoes));

  let totalMedidoBruto = 0;
  let totalRetido = 0;
  for (const m of input.medicoes || []) {
    const bruto = round2(Math.max(0, Number(m.valorMedidoBruto) || 0));
    const ret = round2(bruto * (retencaoPct / 100));
    totalMedidoBruto = round2(totalMedidoBruto + bruto);
    totalRetido = round2(totalRetido + ret);
  }
  const totalLiquidoFaturado = round2(totalMedidoBruto - totalRetido);
  const saldoContratualRestante = round2(Math.max(0, valorContratoAtualizado - totalMedidoBruto));
  const percentualExecucaoFisicaFinanceira =
    valorContratoAtualizado > 0 ? Math.min(100, round2((totalMedidoBruto / valorContratoAtualizado) * 100)) : 0;

  const dtBase = new Date(input.dataBaseOrcamento || new Date().toISOString().slice(0, 10));
  const dtRef = new Date(input.dataReferenciaAtual || new Date().toISOString().slice(0, 10));
  const diasDesdeDataBase = Number.isFinite(dtBase.getTime()) && Number.isFinite(dtRef.getTime())
    ? Math.max(0, Math.floor((dtRef.getTime() - dtBase.getTime()) / (1000 * 60 * 60 * 24)))
    : 0;
  const direitoReajusteAnual = diasDesdeDataBase >= 365;
  const valorReajusteEstimadoSobreSaldo =
    direitoReajusteAnual && indiceReajuste > 0 ? round2(saldoContratualRestante * (indiceReajuste / 100)) : 0;

  const alertasPosObra: string[] = [];
  if (excedeLimiteAditivo) {
    alertasPosObra.push(
      `ALERTA LEGAL (Art. 125 da Lei 14.133/2021): Acréscimos somam ${percentualAcrescimoAtual}% e ultrapassam o limite de ${limiteLegalAditivoPercentual}% (sem compensação com supressões).`,
    );
  }
  if (direitoReajusteAnual) {
    alertasPosObra.push(
      `Anualidade atingida (${diasDesdeDataBase} dias da data-base): direito a reajuste sobre o saldo a executar (${round2(valorReajusteEstimadoSobreSaldo).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}).`,
    );
  }

  return {
    valorContratoInicial,
    valorContratoAtualizado,
    limiteLegalAditivoPercentual,
    limiteAcrescimoValor,
    totalAcrescimos,
    totalSupressoes,
    percentualAcrescimoAtual,
    saldoDisponivelAcrescimo,
    excedeLimiteAditivo,
    totalMedidoBruto,
    totalRetido,
    totalLiquidoFaturado,
    saldoContratualRestante,
    percentualExecucaoFisicaFinanceira,
    diasDesdeDataBase,
    direitoReajusteAnual,
    valorReajusteEstimadoSobreSaldo,
    alertasPosObra,
  };
}