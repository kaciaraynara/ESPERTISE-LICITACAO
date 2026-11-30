import {
  ItemPlanilhaCalculado,
  ParametrosBdiInput,
  ResultadoBdiTcu,
  SimulacaoEngenhariaInput,
  SimulacaoEngenhariaResultado,
  TermometroLanceEngenharia,
  TipoObraBdi,
} from './engenharia.types';

export const FAIXAS_BDI_TCU: Record<TipoObraBdi, { min: number; medio: number; max: number }> = {
  EDIFICIOS: { min: 20.34, medio: 22.12, max: 25.0 },
  RODOVIAS_FERROVIAS: { min: 19.6, medio: 20.97, max: 24.23 },
  SANEAMENTO_REDES: { min: 20.76, medio: 24.18, max: 26.44 },
  MANUTENCAO_PREDIAL: { min: 20.34, medio: 22.12, max: 25.0 },
  MERO_FORNECIMENTO: { min: 11.1, medio: 14.02, max: 16.8 },
};

function fmtBrl(v: number): string {
  return round2(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
function fmtPct(v: number): string {
  return `${round2(v).toFixed(2).replace('.', ',')}%`;
}

export function round2(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function round4(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 10000) / 10000;
}

export function calcularBdiTcu(params: ParametrosBdiInput): ResultadoBdiTcu {
  const acSgR = (Math.max(0, params.administracaoCentral) + Math.max(0, params.seguroGarantia) + Math.max(0, params.risco)) / 100;
  const df = Math.max(0, params.despesasFinanceiras) / 100;
  const lucro = Math.max(0, params.lucro) / 100;
  const cprb = params.desonerado ? Math.max(0, params.cprb ?? 4.5) : 0;
  const tributosPct = Math.max(0, params.iss) + Math.max(0, params.pis) + Math.max(0, params.cofins) + cprb;
  const t = tributosPct / 100;

  if (t >= 0.95) {
    throw new Error('Soma dos tributos no BDI inválida (>= 95%).');
  }

  const bdiDecimal = ((1 + acSgR) * (1 + df) * (1 + lucro)) / (1 - t) - 1;
  const bdiPercentual = round2(bdiDecimal * 100);
  const faixaTcu = FAIXAS_BDI_TCU[params.tipoObra] || FAIXAS_BDI_TCU.EDIFICIOS;

  let statusTcu: ResultadoBdiTcu['statusTcu'] = 'DENTRO_FAIXA_TCU';
  let alertaTcu = `BDI de ${fmtPct(bdiPercentual)} dentro da faixa referencial do Acórdão 2622/2013-TCU (${fmtPct(faixaTcu.min)} a ${fmtPct(faixaTcu.max)}).`;

  if (bdiPercentual < faixaTcu.min) {
    statusTcu = 'ABAIXO_1_QUARTIL';
    alertaTcu = `BDI de ${fmtPct(bdiPercentual)} abaixo do 1º quartil do TCU (${fmtPct(faixaTcu.min)}). Verifique se a margem suporta custos indiretos e tributos.`;
  } else if (bdiPercentual > faixaTcu.max) {
    statusTcu = 'ACIMA_3_QUARTIL';
    alertaTcu = `BDI de ${fmtPct(bdiPercentual)} acima do 3º quartil do TCU (${fmtPct(faixaTcu.max)}). Requer justificativa técnica expressa para evitar questionamento ou glosa.`;
  }

  return {
    bdiPercentual,
    tributosTotaisPercentual: round2(tributosPct),
    faixaTcu,
    statusTcu,
    alertaTcu,
  };
}

export function simularOrcamentoEngenharia(input: SimulacaoEngenhariaInput): SimulacaoEngenhariaResultado {
  const bdiObra = calcularBdiTcu(input.bdiObra);
  const bdiDifParams: ParametrosBdiInput = input.bdiDiferenciado || {
    tipoObra: 'MERO_FORNECIMENTO',
    administracaoCentral: 3.45,
    seguroGarantia: 0.48,
    risco: 0.85,
    despesasFinanceiras: 0.85,
    lucro: 5.11,
    iss: 0,
    pis: input.bdiObra.pis,
    cofins: input.bdiObra.cofins,
    cprb: input.bdiObra.cprb,
    desonerado: input.bdiObra.desonerado,
  };
  const bdiDiferenciado = calcularBdiTcu(bdiDifParams);

  const bdiDesonerado = calcularBdiTcu({ ...input.bdiObra, desonerado: true, cprb: input.bdiObra.cprb ?? 4.5 });
  const bdiNaoDesonerado = calcularBdiTcu({ ...input.bdiObra, desonerado: false, cprb: 0 });

  const descontoFator =
    input.percentualDesconto !== undefined && input.percentualDesconto > 0
      ? Math.max(0.01, 1 - input.percentualDesconto / 100)
      : 1;

  let custoDiretoTotal = 0;
  let precoTotalComBdi = 0;

  const preliminares = input.itens.map((it, _idx) => {
    const tipoItem = it.tipoItem || 'SERVICO_OBRA';
    const bdiPct = tipoItem === 'FORNECIMENTO_EQUIPAMENTO' ? bdiDiferenciado.bdiPercentual : bdiObra.bdiPercentual;
    const qtd = Math.max(0, Number(it.quantidade) || 0);
    const custoUnit = round2(Math.max(0, Number(it.custoUnitario) || 0));
    const custoTotalSemBdi = round2(qtd * custoUnit);
    const precoUnitarioComBdi = round2(custoUnit * (1 + bdiPct / 100) * descontoFator);
    const precoTotalComBdiItem = round2(qtd * precoUnitarioComBdi);

    custoDiretoTotal = round2(custoDiretoTotal + custoTotalSemBdi);
    precoTotalComBdi = round2(precoTotalComBdi + precoTotalComBdiItem);

    return {
      ...it,
      tipoItem,
      quantidade: qtd,
      custoUnitario: custoUnit,
      bdiAplicadoPercentual: bdiPct,
      custoTotalSemBdi,
      precoUnitarioComBdi,
      precoTotalComBdi: precoTotalComBdiItem,
      participacaoPercentual: 0,
      participacaoAcumuladaPercentual: 0,
      classeAbc: 'C' as 'A' | 'B' | 'C',
      _idx,
    };
  });

  const ordenados = [...preliminares].sort((a, b) => b.precoTotalComBdi - a.precoTotalComBdi);
  let acumulado = 0;
  let itensA = 0;
  let valorA = 0;
  let itensB = 0;
  let valorB = 0;
  let itensC = 0;
  let valorC = 0;

  const curvaAbc: ItemPlanilhaCalculado[] = ordenados.map((it) => {
    const part = precoTotalComBdi > 0 ? round4((it.precoTotalComBdi / precoTotalComBdi) * 100) : 0;
    const acumAnterior = acumulado;
    acumulado = round4(acumulado + part);

    let classeAbc: 'A' | 'B' | 'C' = 'C';
    if (acumAnterior < 80) {
      classeAbc = 'A';
      itensA += 1;
      valorA = round2(valorA + it.precoTotalComBdi);
    } else if (acumAnterior < 95) {
      classeAbc = 'B';
      itensB += 1;
      valorB = round2(valorB + it.precoTotalComBdi);
    } else {
      classeAbc = 'C';
      itensC += 1;
      valorC = round2(valorC + it.precoTotalComBdi);
    }

    return {
      ...it,
      participacaoPercentual: round2(part),
      participacaoAcumuladaPercentual: Math.min(100, round2(acumulado)),
      classeAbc,
      _idx: (it as any)._idx,
    };
  });

  const stripIdx = ({ _idx, ...rest }: any): ItemPlanilhaCalculado => rest;
  const mapaAbc = new Map(curvaAbc.map((c: any) => [c._idx, stripIdx(c)]));
  const itensCalculados = preliminares.map((p: any) => mapaAbc.get(p._idx) || stripIdx(p));
  const curvaAbcLimpa = curvaAbc.map((c: any) => stripIdx(c));

  const valorReferencia = round2(input.valorOrcadoOrgao && input.valorOrcadoOrgao > 0 ? input.valorOrcadoOrgao : precoTotalComBdi);
  const valorProposta = round2(
    input.valorPropostaSimulada && input.valorPropostaSimulada > 0 ? input.valorPropostaSimulada : precoTotalComBdi,
  );
  const descontoRealPct =
    valorReferencia > 0 ? round2(((valorReferencia - valorProposta) / valorReferencia) * 100) : 0;

  const limiteSeguro85 = round2(valorReferencia * 0.85);
  const limiteInexequivel75 = round2(valorReferencia * 0.75);
  const retencaoPct = Math.max(0, Number(input.retencaoContratualPercentual) || 0);
  const retencaoContratualValor = round2(valorProposta * (retencaoPct / 100));

  let termometro: TermometroLanceEngenharia;
  if (input.tipoLicitacao === 'PUBLICA_14133') {
    const garantiaAdicionalExigida = valorProposta < limiteSeguro85 ? round2(limiteSeguro85 - valorProposta) : 0;
    if (valorProposta < limiteInexequivel75) {
      termometro = {
        valorReferencia,
        valorProposta,
        descontoPercentual: descontoRealPct,
        limiteSeguro85,
        limiteInexequivel75,
        garantiaAdicionalExigida,
        retencaoContratualValor,
        zonaRisco: 'INEXEQUIBILIDADE_PRESUMIDA_75',
        diagnostico: `CRÍTICO (Art. 59, § 4º e § 5º da Lei 14.133/2021): Proposta abaixo de 75% do orçamento oficial (${fmtBrl(limiteInexequivel75)}). Presunção de inexequibilidade exigindo comprovação técnica e Garantia Adicional de ${fmtBrl(garantiaAdicionalExigida)}.`,
      };
    } else if (valorProposta < limiteSeguro85) {
      termometro = {
        valorReferencia,
        valorProposta,
        descontoPercentual: descontoRealPct,
        limiteSeguro85,
        limiteInexequivel75,
        garantiaAdicionalExigida,
        retencaoContratualValor,
        zonaRisco: 'GARANTIA_ADICIONAL_85',
        diagnostico: `ATENÇÃO (Art. 59, § 5º da Lei 14.133/2021): Proposta entre 75% e 84,99% do orçamento. Exige Garantia Adicional obrigatória de ${fmtBrl(garantiaAdicionalExigida)} (diferença até 85%).`,
      };
    } else {
      termometro = {
        valorReferencia,
        valorProposta,
        descontoPercentual: descontoRealPct,
        limiteSeguro85,
        limiteInexequivel75,
        garantiaAdicionalExigida: 0,
        retencaoContratualValor,
        zonaRisco: 'FAIXA_SEGURA',
        diagnostico: `FAIXA SEGURA: Proposta igual ou superior a 85% do orçamento de referência (${fmtBrl(limiteSeguro85)}), sem exigência de Garantia Adicional.`,
      };
    }
  } else {
    const prazoDias = Math.max(0, Number(input.prazoRecebimentoDias) || 30);
    termometro = {
      valorReferencia,
      valorProposta,
      descontoPercentual: descontoRealPct,
      limiteSeguro85,
      limiteInexequivel75,
      garantiaAdicionalExigida: 0,
      retencaoContratualValor,
      zonaRisco: retencaoPct > 0 || prazoDias > 45 ? 'MARGEM_PRIVADA_ATENCAO' : 'FAIXA_SEGURA',
      diagnostico: `Obra Privada: Prazo de recebimento de ${prazoDias} dias e retenção contratual de ${fmtBrl(retencaoContratualValor)} (${retencaoPct}%). Verifique o impacto no capital de giro antes de fechar o contrato.`,
    };
  }

  const bdiMedioPonderadoPercentual =
    custoDiretoTotal > 0 ? round2(((precoTotalComBdi - custoDiretoTotal) / custoDiretoTotal) * 100) : bdiObra.bdiPercentual;

  const alertasTecnicos: string[] = [bdiObra.alertaTcu];
  if (preliminares.some((p) => p.tipoItem === 'FORNECIMENTO_EQUIPAMENTO')) {
    alertasTecnicos.push(
      `Aplicado BDI Diferenciado de ${fmtPct(bdiDiferenciado.bdiPercentual)} sobre itens de mero fornecimento/equipamentos (Acórdão 2622/2013-TCU).`,
    );
  }
  if (bdiObra.statusTcu !== 'DENTRO_FAIXA_TCU') {
    alertasTecnicos.push('Revise os parâmetros de Administração Central, Risco e Lucro para enquadramento no TCU.');
  }

  return {
    nomeObra: input.nomeObra,
    tipoLicitacao: input.tipoLicitacao,
    regimeTributario: input.regimeTributario,
    bdiObra,
    bdiDiferenciado,
    custoDiretoTotal,
    precoTotalComBdi,
    bdiMedioPonderadoPercentual,
    itensCalculados,
    curvaAbc: curvaAbcLimpa,
    resumoAbc: {
      itensA,
      percentualValorA: precoTotalComBdi > 0 ? round2((valorA / precoTotalComBdi) * 100) : 0,
      itensB,
      percentualValorB: precoTotalComBdi > 0 ? round2((valorB / precoTotalComBdi) * 100) : 0,
      itensC,
      percentualValorC: precoTotalComBdi > 0 ? round2((valorC / precoTotalComBdi) * 100) : 0,
    },
    termometro,
    comparativoDesoneracao: {
      bdiDesoneradoPercentual: bdiDesonerado.bdiPercentual,
      bdiNaoDesoneradoPercentual: bdiNaoDesonerado.bdiPercentual,
      diferencaPontosPercentuais: round2(bdiDesonerado.bdiPercentual - bdiNaoDesonerado.bdiPercentual),
    },
    alertasTecnicos,
  };
}