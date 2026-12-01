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
  const tetoEditalInformado = Number(input.valorMaximoEdital || 0);
  // Trava anti-distorção: se a equipe/planilha montada cobrir menos de 50% do teto global do edital (ex.: lote parcial),
  // usa o valor calculado da própria planilha como base dos cenários para não fabricar lucros irreais (ex: 83%).
  const refEdital =
    tetoEditalInformado > 0 && precoGlobalTotal >= tetoEditalInformado * 0.5
      ? tetoEditalInformado
      : precoGlobalTotal;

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

function formatarCnpjUniversal(cnpj?: string): string {
  const d = String(cnpj || '').replace(/\D/g, '');
  if (d.length !== 14) return cnpj || 'Não informado';
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

function traduzirSituacaoUniversal(sit: string): string {
  switch (sit) {
    case 'SEGURA':
      return 'Faixa Segura — Margem Positiva';
    case 'GARANTIA_ADICIONAL':
      return 'Exige Garantia Adicional';
    case 'RISCO_INEXEQUIBILIDADE':
      return 'Risco de Inexequibilidade';
    default:
      return 'Prejuízo Operacional — Abaixo do Piso';
  }
}

function addCabecalhoUniversal(ws: ExcelJS.Worksheet, input: PlanilhaUniversalInput, titulo: string, colEnd: string) {
  const linhas = [
    `${input.empresaNome || 'Empresa Proponente'} — CNPJ: ${formatarCnpjUniversal(input.empresaCnpj)}`,
    `Órgão: ${input.orgao || 'Órgão Licitante'} | Edital: ${input.numeroEdital || 'Edital Oficial'}`,
    `Objeto: ${input.objeto || 'Contratação conforme Termo de Referência'}`,
    `${titulo} • Gerado em ${new Date().toLocaleDateString('pt-BR')}`,
  ];
  linhas.forEach((txt, i) => {
    const r = ws.addRow([txt]);
    ws.mergeCells(`A${i + 1}:${colEnd}${i + 1}`);
    r.getCell(1).font = i === 0 || i === 3 ? { bold: true, size: 11, color: { argb: 'FF0B192C' } } : { size: 9, color: { argb: 'FF334155' } };
    if (i === 3) r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  });
}

export async function gerarPlanilhaUniversalXlsx(input: PlanilhaUniversalInput): Promise<Buffer> {
  const res = simularPlanilhaUniversal(input);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Expertise Licitatória - Planilha Completa';
  const hdrFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B192C' } };
  const hdrFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };

  const lastMoRow = res.postosCalculados.length + 5;
  const totMoRow = lastMoRow + 1;

  const wsRes = wb.addWorksheet('Resumo & Lances');
  wsRes.columns = [{ width: 38 }, { width: 26 }, { width: 56 }];
  addCabecalhoUniversal(wsRes, input, 'RESUMO EXECUTIVO & ESTRATÉGIA DE LANCES', 'C');
  wsRes.addRow(['Indicador / Estratégia', 'Valor / Percentual', 'Nota Técnica e Fundamentação']).eachCell((c) => { c.fill = hdrFill; c.font = hdrFont; });
  wsRes.addRow(['Empresa Proponente', `${input.empresaNome} — CNPJ ${formatarCnpjUniversal(input.empresaCnpj)}`, 'Dados oficiais da licitante ativa']);
  wsRes.addRow(['Órgão / Edital', `${input.orgao} — ${input.numeroEdital}`, 'Identificação do certame licitatório']);
  wsRes.addRow(['Total de Funcionários Alocados', { formula: `'Composição Mão de Obra'!C${totMoRow}` }, 'Soma dos postos cadastrados na aba Composição Mão de Obra']);
  wsRes.addRow(['Prazo Contratual em Meses', input.prazoMeses, 'Período de execução adotado para cálculo global']);
  wsRes.addRow(['Valor Máximo Informado no Edital', input.valorMaximoEdital || res.precoGlobalTotal, 'Teto oficial do certame (Lei nº 14.133/2021)']).getCell(2).numFmt = 'R$ #,##0.00';
  wsRes.addRow(['Custo Direto Mensal', { formula: `SUMPRODUCT('Composição Mão de Obra'!C6:C${lastMoRow},'Composição Mão de Obra'!K6:K${lastMoRow})` }, 'Soma mensal de Remuneração + Encargos + Benefícios + Insumos (Mód. 1 a 5)']).getCell(2).numFmt = 'R$ #,##0.00';
  wsRes.addRow(['BDI / CITL Aplicado %', res.citlAplicadoPct / 100, 'Custos Indiretos + Tributos do Regime + Lucro (Módulo 6)']).getCell(2).numFmt = '0.00%';
  wsRes.addRow(['Valor Global Calculado da Equipe', { formula: `ROUND('Composição Mão de Obra'!N${totMoRow}*B9,2)` }, 'Total mensal da equipe com BDI multiplicado pelo prazo em meses']).getCell(2).numFmt = 'R$ #,##0.00';
  wsRes.addRow(['Lance Abertura Sugerido', res.estrategiaLances.valorAbertura, 'Valor inicial competitivo próximo ao teto calculado da proposta']).getCell(2).numFmt = 'R$ #,##0.00';
  wsRes.addRow(['Lance Alvo Sugerido', res.estrategiaLances.valorAlvo, 'Meta equilibrada preservando margem líquida saudável']).getCell(2).numFmt = 'R$ #,##0.00';
  wsRes.addRow(['Lance Limite — Piso Mínimo', res.estrategiaLances.valorLimiteWalkAway, 'Limite mínimo intransponível para não operar com prejuízo']).getCell(2).numFmt = 'R$ #,##0.00';
  if (input.valorMaximoEdital && input.valorMaximoEdital > 0 && res.precoGlobalTotal < input.valorMaximoEdital * 0.5) {
    const notaEscopo = wsRes.addRow([
      'Escopo da Simulação',
      'Composição Parcial de Equipe',
      `Esta planilha modela ${res.totalFuncionarios} posto(s) por ${input.prazoMeses} meses. Para igualar ao objeto global do edital, inclua todos os postos, materiais e BDI previstos no Termo de Referência.`,
    ]);
    notaEscopo.font = { italic: true, size: 9 };
  }

  const wsMo = wb.addWorksheet('Composição Mão de Obra');
  wsMo.columns = [
    { width: 28 }, { width: 10 }, { width: 10 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 },
    { width: 16 }, { width: 16 }, { width: 16 }, { width: 18 }, { width: 16 }, { width: 18 }, { width: 20 },
  ];
  addCabecalhoUniversal(wsMo, input, 'COMPOSIÇÃO ANALÍTICA DE CUSTOS E FORMAÇÃO DE PREÇOS', 'N');
  wsMo.addRow([
    'Cargo / Posto', 'CBO', 'Qtd. Func.', 'Mód. 1 Remuneração', 'Mód. 2.1 Férias/13º',
    'Mód. 2.2 Encargos', 'Mód. 2.3 Benefícios', 'Mód. 3 Rescisão', 'Mód. 4 Ausentes',
    'Mód. 5 Insumos', 'Custo Direto Unit.', 'Mód. 6 CITL/BDI', 'Preço Unit./Mês', 'Total Mensal Postos',
  ]).eachCell((c) => { c.fill = hdrFill; c.font = hdrFont; });

  res.postosCalculados.forEach((p, idx) => {
    const r = idx + 6;
    const row = wsMo.addRow([
      p.cargo, p.cbo, p.quantidadeFuncionarios,
      p.modulo1Remuneracao, p.modulo2_1Ferias13, p.modulo2_2EncargosSociais,
      p.modulo2_3Beneficios, p.modulo3Rescisao, p.modulo4ReposicaoAusente,
      p.modulo5Insumos, { formula: `SUM(D${r}:J${r})` }, p.citlValorUnitario,
      { formula: `K${r}+L${r}` }, { formula: `C${r}*M${r}` },
    ]);
    for (let c = 4; c <= 14; c++) row.getCell(c).numFmt = 'R$ #,##0.00';
  });

  const totMo = wsMo.addRow([
    'TOTAL MENSAL DA EQUIPE', '',
    { formula: `SUM(C6:C${lastMoRow})` },
    '', '', '', '', '', '', '', '', '', '',
    { formula: `SUM(N6:N${lastMoRow})` },
  ]);
  totMo.font = { bold: true };
  totMo.getCell(14).numFmt = 'R$ #,##0.00';

  const wsCen = wb.addWorksheet('Cenários de Lance');
  wsCen.columns = [{ width: 14 }, { width: 20 }, { width: 16 }, { width: 20 }, { width: 16 }, { width: 38 }];
  addCabecalhoUniversal(wsCen, input, 'SIMULAÇÃO DE CENÁRIOS DE DESCONTO & MARGEM LÍQUIDA', 'F');
  wsCen.addRow(['Desconto %', 'Valor da Proposta', '% sobre Base', 'Lucro Líquido Estimado', 'Margem Líquida %', 'Diagnóstico']).eachCell((c) => { c.fill = hdrFill; c.font = hdrFont; });
  res.cenariosDesconto.forEach((c) => {
    const row = wsCen.addRow([
      c.descontoPct / 100, c.valorProposta, c.percentualSobreOrcado / 100,
      c.lucroLiquidoEstimado, c.margemLiquidaPct / 100, traduzirSituacaoUniversal(c.situacao),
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