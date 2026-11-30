import { round2 } from './engenharia-engine.service';

export type PerfilAvancoCronograma = 'CURVA_S' | 'LINEAR';

export interface CronogramaInput {
  custoDiretoTotal: number;
  precoTotalComBdi: number;
  prazoMeses: number;
  perfil?: PerfilAvancoCronograma;
  prazoRecebimentoDias?: number;
  retencaoContratualPercentual?: number;
}

export interface ParcelaCronograma {
  mes: number;
  percentualMes: number;
  percentualAcumulado: number;
  desembolsoCustoMes: number;
  faturamentoPrevistoMes: number;
  faturamentoAcumulado: number;
  recebimentoLiquidoMes: number;
  saldoCaixaAcumulado: number;
}

export interface CronogramaResultado {
  prazoMeses: number;
  perfil: PerfilAvancoCronograma;
  exposicaoMaximaCaixa: number;
  saldoFinalCaixa: number;
  totalRetencaoAcumulada: number;
  parcelas: ParcelaCronograma[];
}

function gerarPesosNormalizados(prazoMeses: number, perfil: PerfilAvancoCronograma): number[] {
  const n = Math.max(1, Math.min(60, Math.round(prazoMeses)));
  if (perfil === 'LINEAR' || n <= 2) {
    const base = round2(100 / n);
    const pesos = Array(n).fill(base);
    const diff = round2(100 - pesos.reduce((a, b) => a + b, 0));
    pesos[n - 1] = round2(pesos[n - 1] + diff);
    return pesos;
  }

  // Distribuição em sino (Curva S clássica de engenharia: arranque suave, pico intermediário e desmobilização)
  const brutos: number[] = [];
  for (let i = 1; i <= n; i++) {
    const t = (i - 0.5) / n;
    const peso = Math.sin(Math.PI * t) + 0.25;
    brutos.push(peso);
  }
  const somaBrutos = brutos.reduce((a, b) => a + b, 0);
  const pesos = brutos.map((b) => round2((b / somaBrutos) * 100));
  const diff = round2(100 - pesos.reduce((a, b) => a + b, 0));
  pesos[n - 1] = round2(pesos[n - 1] + diff);
  return pesos;
}

export function gerarCronogramaFisicoFinanceiro(input: CronogramaInput): CronogramaResultado {
  const prazoMeses = Math.max(1, Math.min(60, Math.round(Number(input.prazoMeses) || 6)));
  const perfil: PerfilAvancoCronograma = input.perfil === 'LINEAR' ? 'LINEAR' : 'CURVA_S';
  const custoTotal = round2(Math.max(0, Number(input.custoDiretoTotal) || 0));
  const precoTotal = round2(Math.max(0, Number(input.precoTotalComBdi) || 0));
  const retencaoPct = Math.max(0, Math.min(50, Number(input.retencaoContratualPercentual) || 0));
  const defasagemMeses = Math.max(0, Math.round((Number(input.prazoRecebimentoDias) || 30) / 30));

  const pesos = gerarPesosNormalizados(prazoMeses, perfil);
  const faturamentos: number[] = [];
  const desembolsos: number[] = [];

  for (let i = 0; i < prazoMeses; i++) {
    const fator = pesos[i] / 100;
    faturamentos.push(round2(precoTotal * fator));
    desembolsos.push(round2(custoTotal * fator));
  }

  // Ajuste de centavos na última parcela para fechamento exato até R$ 0,00
  const diffFat = round2(precoTotal - faturamentos.reduce((a, b) => a + b, 0));
  faturamentos[prazoMeses - 1] = round2(faturamentos[prazoMeses - 1] + diffFat);

  const diffDes = round2(custoTotal - desembolsos.reduce((a, b) => a + b, 0));
  desembolsos[prazoMeses - 1] = round2(desembolsos[prazoMeses - 1] + diffDes);

  const parcelas: ParcelaCronograma[] = [];
  let pctAcum = 0;
  let fatAcum = 0;
  let caixaAcum = 0;
  let exposicaoMaximaCaixa = 0;
  let totalRetencaoAcumulada = 0;

  for (let i = 0; i < prazoMeses; i++) {
    pctAcum = round2(pctAcum + pesos[i]);
    fatAcum = round2(fatAcum + faturamentos[i]);

    const idxReceb = i - defasagemMeses;
    let recebimentoLiquidoMes = 0;
    if (idxReceb >= 0) {
      const bruto = faturamentos[idxReceb];
      const ret = round2(bruto * (retencaoPct / 100));
      totalRetencaoAcumulada = round2(totalRetencaoAcumulada + ret);
      recebimentoLiquidoMes = round2(bruto - ret);
    }

    caixaAcum = round2(caixaAcum + recebimentoLiquidoMes - desembolsos[i]);
    if (caixaAcum < exposicaoMaximaCaixa) {
      exposicaoMaximaCaixa = caixaAcum;
    }

    parcelas.push({
      mes: i + 1,
      percentualMes: pesos[i],
      percentualAcumulado: i === prazoMeses - 1 ? 100 : pctAcum,
      desembolsoCustoMes: desembolsos[i],
      faturamentoPrevistoMes: faturamentos[i],
      faturamentoAcumulado: fatAcum,
      recebimentoLiquidoMes,
      saldoCaixaAcumulado: caixaAcum,
    });
  }

  return {
    prazoMeses,
    perfil,
    exposicaoMaximaCaixa: round2(Math.abs(exposicaoMaximaCaixa)),
    saldoFinalCaixa: caixaAcum,
    totalRetencaoAcumulada,
    parcelas,
  };
}