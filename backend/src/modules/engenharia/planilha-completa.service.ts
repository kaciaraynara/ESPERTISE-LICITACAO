import ExcelJS from 'exceljs';
import { round2 } from './engenharia-engine.service';

export type SegmentoCnaePlanilha =
  | 'SERVICOS_MAO_DE_OBRA'
  | 'ENGENHARIA_OBRAS'
  | 'COMERCIO_PRODUTOS'
  | 'TI_SAAS_SERVICOS';

export type ModoArredondamento = 'ROUND' | 'TRUNC';

export interface PostoTrabalhoInput {
  cargo: string;
  cbo?: string;
  quantidadeFuncionarios: number;
  escala?: string;
  salarioBase: number;
  adicionalPericulosidadePct?: number;
  adicionalInsalubridadePct?: number;
  adicionalNoturnoValor?: number;
  intrajornadaValor?: number;
  valeTransporteDia?: number;
  diasUteisMes?: number;
  descontoVtLegalPct?: number;
  valeAlimentacaoDia?: number;
  cestaBasicaMes?: number;
  planoSaudeMes?: number;
  seguroVidaMes?: number;
  uniformesEpisMes?: number;
  materiaisEquipamentosMes?: number;
  regimeDesonerado?: boolean;
  ratFapPct?: number;
  sistemaSPct?: number;
}

export interface ModuloCitlInput {
  administracaoCentralPct: number;
  lucroDesejadoPct: number;
  lucroMinimoPct: number;
  issPct: number;
  pisPct: number;
  cofinsPct: number;
  cprbPct?: number;
  desonerado?: boolean;
}

export interface PlanilhaUniversalInput {
  segmento: SegmentoCnaePlanilha;
  modoArredondamento: ModoArredondamento;
  orgao: string;
  numeroEdital: string;
  objeto: string;
  empresaNome: string;
  empresaCnpj: string;
  valorMaximoEdital: number;
  prazoMeses: number;
  postos?: PostoTrabalhoInput[];
  citl: ModuloCitlInput;
  descontoAberturaPct?: number;
  descontoAlvoPct?: number;
}

export interface PostoCalculado {
  cargo: string;
  cbo: string;
  quantidadeFuncionarios: number;
  escala: string;
  modulo1Remuneracao: number;
  modulo2_1Ferias13: number;
  modulo2_2EncargosSociais: number;
  modulo2_3Beneficios: number;
  modulo3Rescisao: number;
  modulo4ReposicaoAusente: number;
  modulo5Insumos: number;
  custoDiretoUnitarioPosto: number;
  citlValorUnitario: number;
  precoMensalUnitarioPosto: number;
  precoMensalTotalPostos: number;
  precoGlobalContrato: number;
}

export interface CenarioDescontoUniversal {
  descontoPct: number;
  valorProposta: number;
  percentualSobreOrcado: number;
  garantiaAdicionalArt59: number;
  lucroLiquidoEstimado: number;
  margemLiquidaPct: number;
  situacao: 'SEGURA' | 'GARANTIA_ADICIONAL' | 'RISCO_INEXEQUIBILIDADE' | 'PREJUIZO';
}

export interface PlanilhaUniversalResultado {
  segmento: SegmentoCnaePlanilha;
  modoArredondamento: ModoArredondamento;
  citlAplicadoPct: number;
  citlMinimoPct: number;
  totalFuncionarios: number;
  custoDiretoMensalTotal: number;
  precoMensalTotal: number;
  precoGlobalTotal: number;
  postosCalculados: PostoCalculado[];
  estrategiaLances: {
    descontoAberturaPct: number;
    valorAbertura: number;
    descontoAlvoPct: number;
    valorAlvo: number;
    descontoLimitePct: number;
    valorLimiteWalkAway: number;
  };
  cenariosDesconto: CenarioDescontoUniversal[];
}

export function aplicarArredondamento(valor: number, modo: ModoArredondamento): number {
  const n = Number(valor || 0);
  if (modo === 'TRUNC') {
    return Math.trunc((n + 1e-9) * 100) / 100;
  }
  return round2(n);
}

export function calcularCitlPercentual(citl: ModuloCitlInput, usarLucroMinimo = false): number {
  const ac = Math.max(0, citl.administracaoCentralPct) / 100;
  const lucro = Math.max(0, usarLucroMinimo ? citl.lucroMinimoPct : citl.lucroDesejadoPct) / 100;
  const cprb = citl.desonerado ? Math.max(0, citl.cprbPct ?? 4.5) : 0;
  const tributos = (Math.max(0, citl.issPct) + Math.max(0, citl.pisPct) + Math.max(0, citl.cofinsPct) + cprb) / 100;
  if (tributos >= 0.95) throw new Error('Alíquota total de tributos inválida (>= 95%).');
  const fator = ((1 + ac) * (1 + lucro)) / (1 - tributos) - 1;
  return round2(fator * 100);
}

export function calcularPostoTrabalho(
  p: PostoTrabalhoInput,
  citlPct: number,
  prazoMeses: number,
  modo: ModoArredondamento,
): PostoCalculado {
  const qtd = Math.max(1, Math.round(Number(p.quantidadeFuncionarios) || 1));
  const sal = Math.max(0, Number(p.salarioBase) || 0);
  const pericul = aplicarArredondamento(sal * ((Number(p.adicionalPericulosidadePct) || 0) / 100), modo);
  const insalub = aplicarArredondamento(1518 * ((Number(p.adicionalInsalubridadePct) || 0) / 100), modo);
  const noturno = aplicarArredondamento(Number(p.adicionalNoturnoValor) || 0, modo);
  const intra = aplicarArredondamento(Number(p.intrajornadaValor) || 0, modo);

  const modulo1Remuneracao = aplicarArredondamento(sal + pericul + insalub + noturno + intra, modo);
  const modulo2_1Ferias13 = aplicarArredondamento(modulo1Remuneracao * 0.1944, modo);

  const inssPatronal = p.regimeDesonerado ? 0 : 20.0;
  const ratFap = Number(p.ratFapPct ?? 3.0);
  const sistemaS = Number(p.sistemaSPct ?? 5.8);
  const fgts = 8.0;
  const taxaEncargos = (inssPatronal + ratFap + sistemaS + fgts) / 100;
  const baseEncargos = modulo1Remuneracao + modulo2_1Ferias13;
  const modulo2_2EncargosSociais = aplicarArredondamento(baseEncargos * taxaEncargos, modo);

  const dias = Math.max(1, Number(p.diasUteisMes) || 22);
  const vtBruto = (Number(p.valeTransporteDia) || 0) * dias;
  const descontoVt = sal * ((Number(p.descontoVtLegalPct ?? 6)) / 100);
  const vtLiquido = Math.max(0, vtBruto - descontoVt);
  const vaLiquido = (Number(p.valeAlimentacaoDia) || 0) * dias;
  const modulo2_3Beneficios = aplicarArredondamento(
    vtLiquido + vaLiquido + (Number(p.cestaBasicaMes) || 0) + (Number(p.planoSaudeMes) || 0) + (Number(p.seguroVidaMes) || 0),
    modo,
  );

  const modulo3Rescisao = aplicarArredondamento(modulo1Remuneracao * 0.0486, modo);
  const modulo4ReposicaoAusente = aplicarArredondamento(modulo1Remuneracao * 0.0195, modo);
  const modulo5Insumos = aplicarArredondamento(
    (Number(p.uniformesEpisMes) || 0) + (Number(p.materiaisEquipamentosMes) || 0),
    modo,
  );

  const custoDiretoUnitarioPosto = aplicarArredondamento(
    modulo1Remuneracao +
      modulo2_1Ferias13 +
      modulo2_2EncargosSociais +
      modulo2_3Beneficios +
      modulo3Rescisao +
      modulo4ReposicaoAusente +
      modulo5Insumos,
    modo,
  );

  const citlValorUnitario = aplicarArredondamento(custoDiretoUnitarioPosto * (citlPct / 100), modo);
  const precoMensalUnitarioPosto = aplicarArredondamento(custoDiretoUnitarioPosto + citlValorUnitario, modo);
  const precoMensalTotalPostos = aplicarArredondamento(precoMensalUnitarioPosto * qtd, modo);
  const precoGlobalContrato = aplicarArredondamento(precoMensalTotalPostos * Math.max(1, prazoMeses), modo);

  return {
    cargo: p.cargo,
    cbo: p.cbo || '-',
    quantidadeFuncionarios: qtd,
    escala: p.escala || '44h semanais',
    modulo1Remuneracao,
    modulo2_1Ferias13,
    modulo2_2EncargosSociais,
    modulo2_3Beneficios,
    modulo3Rescisao,
    modulo4ReposicaoAusente,
    modulo5Insumos,
    custoDiretoUnitarioPosto,
    citlValorUnitario,
    precoMensalUnitarioPosto,
    precoMensalTotalPostos,
    precoGlobalContrato,
  };
}

export function simularPlanilhaUniversal(input: PlanilhaUniversalInput): PlanilhaUniversalResultado {
  const modo = input.modoArredondamento || 'ROUND';
  const prazoMeses = Math.max(1, Math.round(Number(input.prazoMeses) || 12));
  const citlAplicadoPct = calcularCitlPercentual(input.citl, false);
  const citlMinimoPct = calcularCitlPercentual(input.citl, true);

  const postosCalculados = (input.postos || []).map((p) => calcularPostoTrabalho(p, citlAplicadoPct, prazoMeses, modo));
  const totalFuncionarios = postosCalculados.reduce((s, p) => s + p.quantidadeFuncionarios, 0);
  const custoDiretoMensalTotal = aplicarArredondamento(
    postosCalculados.reduce((s, p) => s + p.custoDiretoUnitarioPosto * p.quantidadeFuncionarios, 0),
    modo,
  );
  const precoMensalTotal = aplicarArredondamento(
    postosCalculados.reduce((s, p) => s + p.precoMensalTotalPostos, 0),
    modo,
  );
  const precoGlobalTotal = aplicarArredondamento(precoMensalTotal * prazoMeses, modo);

  const custoGlobalDireto = aplicarArredondamento(custoDiretoMensalTotal * prazoMeses, modo);
  const precoMinimoWalkAway = aplicarArredondamento(custoGlobalDireto * (1 + citlMinimoPct / 100), modo);
  const refEdital = input.valorMaximoEdital > 0 ? input.valorMaximoEdital : precoGlobalTotal;

  const descontoLimitePct = refEdital > 0 ? round2(Math.max(0, (1 - precoMinimoWalkAway / refEdital) * 100)) : 0;
  const descontoAlvoPct =
    input.descontoAlvoPct !== undefined ? input.descontoAlvoPct : round2(descontoLimitePct * 0.8);
  const descontoAberturaPct =
    input.descontoAberturaPct !== undefined ? input.descontoAberturaPct : round2(descontoLimitePct * 0.25);

  const valorLimiteWalkAway = aplicarArredondamento(refEdital * (1 - descontoLimitePct / 100), modo);
  const valorAlvo = aplicarArredondamento(refEdital * (1 - descontoAlvoPct / 100), modo);
  const valorAbertura = aplicarArredondamento(refEdital * (1 - descontoAberturaPct / 100), modo);

  const tributosTotais =
    (input.citl.issPct + input.citl.pisPct + input.citl.cofinsPct + (input.citl.desonerado ? (input.citl.cprbPct ?? 4.5) : 0)) / 100;

  const faixas = [0, 2.5, 5, 10, 15, 20, 25];
  const cenariosDesconto: CenarioDescontoUniversal[] = faixas.map((d) => {
    const valProp = aplicarArredondamento(refEdital * (1 - d / 100), modo);
    const pctOrcado = refEdital > 0 ? round2((valProp / refEdital) * 100) : 100;
    const piso85 = round2(refEdital * 0.85);
    const garantiaAdic =
      input.segmento === 'ENGENHARIA_OBRAS' && valProp < piso85 ? round2(piso85 - valProp) : 0;
    const receitaLiquida = valProp * (1 - tributosTotais - Math.max(0, input.citl.administracaoCentralPct) / 100);
    const lucroLiq = round2(receitaLiquida - custoGlobalDireto);
    const margemPct = valProp > 0 ? round2((lucroLiq / valProp) * 100) : 0;

    let situacao: CenarioDescontoUniversal['situacao'] = 'SEGURA';
    if (lucroLiq <= 0) situacao = 'PREJUIZO';
    else if (pctOrcado < 75) situacao = 'RISCO_INEXEQUIBILIDADE';
    else if (input.segmento === 'ENGENHARIA_OBRAS' && pctOrcado < 85) situacao = 'GARANTIA_ADICIONAL';

    return {
      descontoPct: d,
      valorProposta: valProp,
      percentualSobreOrcado: pctOrcado,
      garantiaAdicionalArt59: garantiaAdic,
      lucroLiquidoEstimado: lucroLiq,
      margemLiquidaPct: margemPct,
      situacao,
    };
  });

  return {
    segmento: input.segmento,
    modoArredondamento: modo,
    citlAplicadoPct,
    citlMinimoPct,
    totalFuncionarios,
    custoDiretoMensalTotal,
    precoMensalTotal,
    precoGlobalTotal,
    postosCalculados,
    estrategiaLances: {
      descontoAberturaPct,
      valorAbertura,
      descontoAlvoPct,
      valorAlvo,
      descontoLimitePct,
      valorLimiteWalkAway,
    },
    cenariosDesconto,
  };
}

export async function gerarPlanilhaUniversalXlsx(input: PlanilhaUniversalInput): Promise<Buffer> {
  const res = simularPlanilhaUniversal(input);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Expertise Licitatória - Planilha Completa';
  const hdrFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B192C' } };
  const hdrFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };

  const wsRes = wb.addWorksheet('Resumo & Lances');
  wsRes.columns = [
    { header: 'Indicador / Estratégia', key: 'k', width: 44 },
    { header: 'Valor / Percentual', key: 'v', width: 24 },
  ];
  wsRes.getRow(1).eachCell((c) => { c.fill = hdrFill; c.font = hdrFont; });
  wsRes.addRow(['Empresa Proponente', `${input.empresaNome} (${input.empresaCnpj})`]);
  wsRes.addRow(['Órgão / Edital', `${input.orgao} — ${input.numeroEdital}`]);
  wsRes.addRow(['Total de Funcionários Alocados', res.totalFuncionarios]);
  wsRes.addRow(['Prazo Contratual (meses)', input.prazoMeses]);
  wsRes.addRow(['Custo Direto Mensal (Módulos 1 a 5)', res.custoDiretoMensalTotal]).getCell(2).numFmt = 'R$ #,##0.00';
  wsRes.addRow(['CITL / BDI Aplicado (%)', res.citlAplicadoPct / 100]).getCell(2).numFmt = '0.00%';
  wsRes.addRow(['Valor Global Calculado', res.precoGlobalTotal]).getCell(2).numFmt = 'R$ #,##0.00';
  wsRes.addRow(['Lance Abertura Sugerido', res.estrategiaLances.valorAbertura]).getCell(2).numFmt = 'R$ #,##0.00';
  wsRes.addRow(['Lance Alvo Sugerido', res.estrategiaLances.valorAlvo]).getCell(2).numFmt = 'R$ #,##0.00';
  wsRes.addRow(['Lance Limite (Piso Mínimo Inviolável)', res.estrategiaLances.valorLimiteWalkAway]).getCell(2).numFmt = 'R$ #,##0.00';

  const wsMo = wb.addWorksheet('Composição Mão de Obra (1-6)');
  wsMo.columns = [
    { header: 'Cargo / Posto', key: 'cargo', width: 28 },
    { header: 'CBO', key: 'cbo', width: 10 },
    { header: 'Qtd. Func.', key: 'qtd', width: 10 },
    { header: 'Mód. 1 Remuneração', key: 'm1', width: 18 },
    { header: 'Mód. 2.1 Férias/13º', key: 'm21', width: 18 },
    { header: 'Mód. 2.2 Encargos', key: 'm22', width: 18 },
    { header: 'Mód. 2.3 Benefícios', key: 'm23', width: 18 },
    { header: 'Mód. 3 Rescisão', key: 'm3', width: 16 },
    { header: 'Mód. 4 Ausentes', key: 'm4', width: 16 },
    { header: 'Mód. 5 Insumos', key: 'm5', width: 16 },
    { header: 'Custo Direto Unit.', key: 'cd', width: 18 },
    { header: 'Mód. 6 CITL/BDI', key: 'm6', width: 16 },
    { header: 'Preço Unit./Mês', key: 'pu', width: 18 },
    { header: 'Total Mensal Postos', key: 'tm', width: 20 },
  ];
  wsMo.getRow(1).eachCell((c) => { c.fill = hdrFill; c.font = hdrFont; });

  res.postosCalculados.forEach((p, idx) => {
    const r = idx + 2;
    const row = wsMo.addRow([
      p.cargo,
      p.cbo,
      p.quantidadeFuncionarios,
      p.modulo1Remuneracao,
      p.modulo2_1Ferias13,
      p.modulo2_2EncargosSociais,
      p.modulo2_3Beneficios,
      p.modulo3Rescisao,
      p.modulo4ReposicaoAusente,
      p.modulo5Insumos,
      { formula: `SUM(D${r}:J${r})` },
      p.citlValorUnitario,
      { formula: `K${r}+L${r}` },
      { formula: `C${r}*M${r}` },
    ]);
    for (let c = 4; c <= 14; c++) row.getCell(c).numFmt = 'R$ #,##0.00';
  });

  const wsCen = wb.addWorksheet('Cenários de Lance');
  wsCen.columns = [
    { header: 'Desconto (%)', key: 'd', width: 14 },
    { header: 'Valor da Proposta', key: 'v', width: 20 },
    { header: '% sobre Orçado', key: 'po', width: 16 },
    { header: 'Lucro Líquido Est.', key: 'l', width: 20 },
    { header: 'Margem Líq. (%)', key: 'm', width: 16 },
    { header: 'Situação', key: 's', width: 24 },
  ];
  wsCen.getRow(1).eachCell((c) => { c.fill = hdrFill; c.font = hdrFont; });
  res.cenariosDesconto.forEach((c) => {
    const row = wsCen.addRow([
      c.descontoPct / 100,
      c.valorProposta,
      c.percentualSobreOrcado / 100,
      c.lucroLiquidoEstimado,
      c.margemLiquidaPct / 100,
      c.situacao,
    ]);
    row.getCell(1).numFmt = '0.00%';
    row.getCell(2).numFmt = 'R$ #,##0.00';
    row.getCell(3).numFmt = '0.00%';
    row.getCell(4).numFmt = 'R$ #,##0.00';
    row.getCell(5).numFmt = '0.00%';
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}