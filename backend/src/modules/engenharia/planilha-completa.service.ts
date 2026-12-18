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

function addCabecalhoUniversal(
  ws: ExcelJS.Worksheet,
  input: PlanilhaUniversalInput,
  titulo: string,
  subtitulo: string,
  colEnd: string,
  totalCols: number,
) {
  const navy = 'FF0F172A';
  const orange = 'FFEA580C';
  const slateBg = 'FFF8FAFC';
  const borderLight = 'FFE2E8F0';
  const textDark = 'FF0F172A';
  const textMuted = 'FF475569';

  // Linha 1: Banner principal
  const r1 = ws.addRow([`EXPERTISE LICITATÓRIA  •  ${titulo}`]);
  ws.mergeCells(`A1:${colEnd}1`);
  r1.height = 30;
  const c1 = r1.getCell(1);
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  c1.font = { name: 'Calibri', bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Linha 2: Filete laranja de destaque + data
  const r2 = ws.addRow([`${subtitulo}  |  Gerado em ${new Date().toLocaleDateString('pt-BR')}`]);
  ws.mergeCells(`A2:${colEnd}2`);
  r2.height = 19;
  const c2 = r2.getCell(1);
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: orange } };
  c2.font = { name: 'Calibri', bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
  c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Linha 3: Empresa + CNPJ
  const r3 = ws.addRow([`Empresa: ${input.empresaNome || 'Empresa Proponente'}   |   CNPJ: ${formatarCnpjUniversal(input.empresaCnpj)}`]);
  ws.mergeCells(`A3:${colEnd}3`);
  r3.height = 21;
  const c3 = r3.getCell(1);
  c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: slateBg } };
  c3.font = { name: 'Calibri', bold: true, size: 10, color: { argb: textDark } };
  c3.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };

  // Linha 4: Orgao + Edital
  const r4 = ws.addRow([`Órgão: ${input.orgao || 'Órgão Licitante'}   |   Edital: ${input.numeroEdital || 'Edital Oficial'}`]);
  ws.mergeCells(`A4:${colEnd}4`);
  r4.height = 20;
  const c4 = r4.getCell(1);
  c4.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: slateBg } };
  c4.font = { name: 'Calibri', size: 9.5, color: { argb: textMuted } };
  c4.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };

  // Linha 5: Objeto com quebra de linha e altura dinamica
  const objetoTxt = `Objeto: ${input.objeto || 'Contratação conforme edital'}`;
  const r5 = ws.addRow([objetoTxt]);
  ws.mergeCells(`A5:${colEnd}5`);
  const approxCharsPerLine = Math.max(85, totalCols * 24);
  const estLines = Math.max(1, Math.ceil(objetoTxt.length / approxCharsPerLine));
  r5.height = Math.max(22, estLines * 15 + 8);
  const c5 = r5.getCell(1);
  c5.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: slateBg } };
  c5.font = { name: 'Calibri', size: 9, italic: true, color: { argb: textMuted } };
  c5.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };
  c5.border = { bottom: { style: 'thin', color: { argb: borderLight } } };

  // Linha 6: Espacador fino
  const r6 = ws.addRow([]);
  r6.height = 10;
}

function applyThinBorder(cell: ExcelJS.Cell, color = 'FFE2E8F0') {
  cell.border = {
    top: { style: 'thin', color: { argb: color } },
    bottom: { style: 'thin', color: { argb: color } },
    left: { style: 'thin', color: { argb: color } },
    right: { style: 'thin', color: { argb: color } },
  };
}

function configurePrintAndView(ws: ExcelJS.Worksheet, freezeRow: number, landscape = true) {
  ws.views = [{ showGridLines: false, state: 'frozen', ySplit: freezeRow }];
  ws.pageSetup = {
    orientation: landscape ? 'landscape' : 'portrait',
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };
}

export async function gerarPlanilhaUniversalXlsx(input: PlanilhaUniversalInput): Promise<Buffer> {
  const res = simularPlanilhaUniversal(input);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Expertise Licitatória';
  wb.created = new Date();
  wb.modified = new Date();

  const navy = 'FF0F172A';
  const zebra = 'FFF8FAFC';
  const white = 'FFFFFFFF';
  const borderLight = 'FFE2E8F0';
  const hdrFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  const hdrFont: Partial<ExcelJS.Font> = { name: 'Calibri', bold: true, color: { argb: white }, size: 10 };

  // Valores em cache para garantir que nada fique em branco no Modo de Exibicao Protegido do Excel
  const custoDiretoMensalCalc = res.postosCalculados.reduce((acc, p) => {
    const custoUnit =
      (Number(p.modulo1Remuneracao) || 0) +
      (Number(p.modulo2_1Ferias13) || 0) +
      (Number(p.modulo2_2EncargosSociais) || 0) +
      (Number(p.modulo2_3Beneficios) || 0) +
      (Number(p.modulo3Rescisao) || 0) +
      (Number(p.modulo4ReposicaoAusente) || 0) +
      (Number(p.modulo5Insumos) || 0);
    return acc + custoUnit * (Number(p.quantidadeFuncionarios) || 0);
  }, 0);
  const totalMensalComMargemCalc = res.postosCalculados.reduce((acc, p) => {
    const unit =
      (Number(p.modulo1Remuneracao) || 0) +
      (Number(p.modulo2_1Ferias13) || 0) +
      (Number(p.modulo2_2EncargosSociais) || 0) +
      (Number(p.modulo2_3Beneficios) || 0) +
      (Number(p.modulo3Rescisao) || 0) +
      (Number(p.modulo4ReposicaoAusente) || 0) +
      (Number(p.modulo5Insumos) || 0) +
      (Number(p.citlValorUnitario) || 0);
    return acc + unit * (Number(p.quantidadeFuncionarios) || 0);
  }, 0);
  const valorGlobalCalc = Number((totalMensalComMargemCalc * (Number(input.prazoMeses) || 1)).toFixed(2));
  const totalFuncsCalc = res.postosCalculados.reduce((acc, p) => acc + (Number(p.quantidadeFuncionarios) || 0), 0);

  // Linhas da aba Composição de Custos (cabecalho nas linhas 1..7, dados a partir da linha 8)
  const firstMoRow = 8;
  const lastMoRow = firstMoRow + Math.max(res.postosCalculados.length - 1, 0);
  const totMoRow = firstMoRow + res.postosCalculados.length;

  // =========================================================================
  // ABA 1: RESUMO & LANCES
  // =========================================================================
  const wsRes = wb.addWorksheet('Resumo & Lances', {
    properties: { tabColor: { argb: navy } },
  });
  wsRes.columns = [{ width: 34 }, { width: 26 }, { width: 58 }];
  addCabecalhoUniversal(
    wsRes,
    input,
    'RESUMO EXECUTIVO E ESTRATÉGIA DE LANCES',
    'Visão clara dos custos, margem e valores seguros para disputar',
    'C',
    3,
  );

  // Faixa de cartoes KPI (linhas 7 e 8)
  const kpiLbl = wsRes.addRow(['PESSOAS NA EQUIPE', 'PRAZO DO CONTRATO', 'VALOR GLOBAL CALCULADO']);
  kpiLbl.height = 17;
  const kpiVal = wsRes.addRow([
    totalFuncsCalc,
    `${input.prazoMeses} ${input.prazoMeses === 1 ? 'mês' : 'meses'}`,
    valorGlobalCalc,
  ]);
  kpiVal.height = 28;
  [1, 2, 3].forEach((col) => {
    const cl = kpiLbl.getCell(col);
    const cv = kpiVal.getCell(col);
    const bg = col === 3 ? 'FFFFF7ED' : 'FFF1F5F9';
    const accent = col === 3 ? 'FFEA580C' : 'FF334155';
    cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cl.font = { name: 'Calibri', bold: true, size: 8.5, color: { argb: 'FF64748B' } };
    cl.alignment = { vertical: 'bottom', horizontal: 'center' };
    cl.border = { top: { style: 'medium', color: { argb: accent } }, left: { style: 'thin', color: { argb: borderLight } }, right: { style: 'thin', color: { argb: borderLight } } };

    cv.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cv.font = { name: 'Calibri', bold: true, size: 13, color: { argb: col === 3 ? 'FF9A3412' : navy } };
    cv.alignment = { vertical: 'middle', horizontal: 'center' };
    cv.border = { bottom: { style: 'thin', color: { argb: borderLight } }, left: { style: 'thin', color: { argb: borderLight } }, right: { style: 'thin', color: { argb: borderLight } } };
  });
  kpiVal.getCell(1).numFmt = '#,##0';
  kpiVal.getCell(3).numFmt = 'R$ #,##0.00';

  wsRes.addRow([]).height = 10;

  // Cabecalho da tabela executiva (linha 10)
  const rHdr = wsRes.addRow(['Indicador', 'Valor', 'O que significa na prática']);
  rHdr.height = 24;
  rHdr.eachCell((c, col) => {
    c.fill = hdrFill;
    c.font = hdrFont;
    c.alignment = { vertical: 'middle', horizontal: col === 2 ? 'right' : 'left', indent: col === 2 ? 0 : 1 };
    applyThinBorder(c, navy);
  });

  const resumoLinhas: Array<{
    label: string;
    valor: ExcelJS.CellValue;
    nota: string;
    numFmt?: string;
    destaque?: 'aberto' | 'alvo' | 'piso' | 'normal';
  }> = [
    { label: 'Empresa', valor: input.empresaNome || 'Empresa Proponente', nota: `CNPJ: ${formatarCnpjUniversal(input.empresaCnpj)}` },
    { label: 'Órgão e edital', valor: `${input.orgao || 'Órgão'} — ${input.numeroEdital || 'S/N'}`, nota: 'Identificação do processo licitatório' },
    {
      label: 'Total de pessoas na equipe',
      valor: res.postosCalculados.length > 0 ? { formula: `'Composição de Custos'!C${totMoRow}`, result: totalFuncsCalc } : totalFuncsCalc,
      nota: 'Soma dos postos cadastrados na aba Composição de Custos',
      numFmt: '#,##0',
    },
    { label: 'Prazo do contrato em meses', valor: input.prazoMeses, nota: 'Período usado para multiplicar o custo mensal', numFmt: '#,##0' },
    { label: 'Teto informado no edital', valor: input.valorMaximoEdital || res.precoGlobalTotal, nota: 'Valor máximo oficial aceito pelo órgão', numFmt: 'R$ #,##0.00' },
    {
      label: 'Custo mensal direto',
      valor: res.postosCalculados.length > 0
        ? { formula: `SUMPRODUCT('Composição de Custos'!C${firstMoRow}:C${lastMoRow},'Composição de Custos'!K${firstMoRow}:K${lastMoRow})`, result: Number(custoDiretoMensalCalc.toFixed(2)) }
        : Number(custoDiretoMensalCalc.toFixed(2)),
      nota: 'Soma de salários, encargos, benefícios e materiais por mês',
      numFmt: 'R$ #,##0.00',
    },
    { label: 'Impostos, despesas e lucro', valor: res.citlAplicadoPct / 100, nota: 'Percentual aplicado sobre os custos diretos', numFmt: '0.00%' },
    {
      label: 'Valor global calculado',
      valor: res.postosCalculados.length > 0
        ? { formula: `ROUND('Composição de Custos'!N${totMoRow}*B14,2)`, result: valorGlobalCalc }
        : valorGlobalCalc,
      nota: 'Total mensal da equipe com margem multiplicado pelo prazo',
      numFmt: 'R$ #,##0.00',
    },
    { label: 'Lance inicial sugerido', valor: res.estrategiaLances.valorAbertura, nota: 'Valor competitivo para começar a disputa perto do teto', numFmt: 'R$ #,##0.00', destaque: 'aberto' },
    { label: 'Lance alvo recomendado', valor: res.estrategiaLances.valorAlvo, nota: 'Meta equilibrada mantendo boa margem de lucro', numFmt: 'R$ #,##0.00', destaque: 'alvo' },
    { label: 'Piso mínimo de segurança', valor: res.estrategiaLances.valorLimiteWalkAway, nota: 'Abaixo deste valor há risco de prejuízo', numFmt: 'R$ #,##0.00', destaque: 'piso' },
  ];

  resumoLinhas.forEach((item, i) => {
    const row = wsRes.addRow([item.label, item.valor, item.nota]);
    row.height = 23;
    let bg = i % 2 === 1 ? zebra : white;
    let valColor = navy;
    let isBold = item.destaque !== undefined;

    if (item.destaque === 'alvo') {
      bg = 'FFECFDF5';
      valColor = 'FF065F46';
    } else if (item.destaque === 'piso') {
      bg = 'FFFFFBEB';
      valColor = 'FF92400E';
    } else if (item.destaque === 'aberto') {
      bg = 'FFEFF6FF';
      valColor = 'FF1E3A8A';
    }

    row.eachCell((c, col) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      c.font = {
        name: 'Calibri',
        size: 10,
        bold: isBold || col === 1,
        color: { argb: col === 2 ? valColor : col === 3 ? 'FF475569' : navy },
      };
      c.alignment = {
        vertical: 'middle',
        horizontal: col === 2 ? 'right' : 'left',
        indent: col === 2 ? 0 : 1,
        wrapText: true,
      };
      applyThinBorder(c, borderLight);
    });
    if (item.numFmt) row.getCell(2).numFmt = item.numFmt;
  });

  if (input.valorMaximoEdital && input.valorMaximoEdital > 0 && res.precoGlobalTotal < input.valorMaximoEdital * 0.5) {
    wsRes.addRow([]).height = 8;
    const aviso = wsRes.addRow([
      'Atenção sobre o escopo',
      'Composição parcial',
      `Esta simulação cobre ${res.totalFuncionarios} posto(s) por ${input.prazoMeses} meses. Se o edital tiver mais itens, produtos ou equipes, adicione todos antes de fechar o preço final.`,
    ]);
    aviso.height = 34;
    aviso.eachCell((c, col) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
      c.font = { name: 'Calibri', size: 9.5, bold: col < 3, color: { argb: 'FF92400E' } };
      c.alignment = { vertical: 'middle', horizontal: col === 2 ? 'center' : 'left', wrapText: true, indent: 1 };
      applyThinBorder(c, 'FFFDE68A');
    });
  }

  configurePrintAndView(wsRes, 10, true);

  // =========================================================================
  // ABA 2: COMPOSIÇÃO DE CUSTOS
  // =========================================================================
  const wsMo = wb.addWorksheet('Composição de Custos', {
    properties: { tabColor: { argb: 'FFEA580C' } },
  });
  wsMo.columns = [
    { width: 28 }, { width: 11 }, { width: 11 }, { width: 16 }, { width: 15 }, { width: 15 }, { width: 15 },
    { width: 14 }, { width: 14 }, { width: 14 }, { width: 17 }, { width: 15 }, { width: 17 }, { width: 19 },
  ];
  addCabecalhoUniversal(
    wsMo,
    input,
    'COMPOSIÇÃO DETALHADA DE CUSTOS',
    'Todos os custos por posto de trabalho, mês a mês',
    'N',
    14,
  );

  const moHdr = wsMo.addRow([
    'Cargo / Posto', 'Código CBO', 'Quantidade', 'Salário base', 'Férias e 13º',
    'Encargos', 'Benefícios', 'Rescisão', 'Substituições',
    'Insumos', 'Custo direto unit.', 'Impostos e lucro', 'Preço por pessoa', 'Total mensal',
  ]);
  moHdr.height = 28;
  moHdr.eachCell((c, col) => {
    c.fill = hdrFill;
    c.font = hdrFont;
    c.alignment = { vertical: 'middle', horizontal: col >= 3 ? 'center' : 'left', wrapText: true };
    applyThinBorder(c, navy);
  });

  if (res.postosCalculados.length === 0) {
    const emptyRow = wsMo.addRow(['Nenhum posto cadastrado nesta simulação. Preencha na aba "Equipe e lances" para detalhar.']);
    wsMo.mergeCells(`A${firstMoRow}:N${firstMoRow}`);
    emptyRow.height = 26;
    emptyRow.getCell(1).font = { name: 'Calibri', italic: true, size: 10, color: { argb: 'FF64748B' } };
    emptyRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    emptyRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebra } };
    applyThinBorder(emptyRow.getCell(1), borderLight);
  } else {
    res.postosCalculados.forEach((p, idx) => {
      const r = firstMoRow + idx;
      const custoDirect =
        (Number(p.modulo1Remuneracao) || 0) +
        (Number(p.modulo2_1Ferias13) || 0) +
        (Number(p.modulo2_2EncargosSociais) || 0) +
        (Number(p.modulo2_3Beneficios) || 0) +
        (Number(p.modulo3Rescisao) || 0) +
        (Number(p.modulo4ReposicaoAusente) || 0) +
        (Number(p.modulo5Insumos) || 0);
      const precoUnit = custoDirect + (Number(p.citlValorUnitario) || 0);
      const totalPosto = precoUnit * (Number(p.quantidadeFuncionarios) || 0);

      const row = wsMo.addRow([
        p.cargo, p.cbo, p.quantidadeFuncionarios,
        p.modulo1Remuneracao, p.modulo2_1Ferias13, p.modulo2_2EncargosSociais,
        p.modulo2_3Beneficios, p.modulo3Rescisao, p.modulo4ReposicaoAusente,
        p.modulo5Insumos,
        { formula: `SUM(D${r}:J${r})`, result: Number(custoDirect.toFixed(2)) },
        p.citlValorUnitario,
        { formula: `K${r}+L${r}`, result: Number(precoUnit.toFixed(2)) },
        { formula: `C${r}*M${r}`, result: Number(totalPosto.toFixed(2)) },
      ]);
      row.height = 22;
      const bg = idx % 2 === 1 ? zebra : white;
      row.eachCell((c, col) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        c.font = { name: 'Calibri', size: 9.5, bold: col === 14 || col === 11, color: { argb: navy } };
        c.alignment = { vertical: 'middle', horizontal: col >= 4 ? 'right' : col >= 2 ? 'center' : 'left', wrapText: true };
        applyThinBorder(c, borderLight);
      });
      for (let col = 4; col <= 14; col++) row.getCell(col).numFmt = 'R$ #,##0.00';
      row.getCell(3).numFmt = '#,##0';
    });
  }

  const totMo = wsMo.addRow([
    'TOTAL MENSAL DA EQUIPE', '',
    res.postosCalculados.length > 0 ? { formula: `SUM(C${firstMoRow}:C${lastMoRow})`, result: totalFuncsCalc } : totalFuncsCalc,
    '', '', '', '', '', '', '', '', '', '',
    res.postosCalculados.length > 0 ? { formula: `SUM(N${firstMoRow}:N${lastMoRow})`, result: Number(totalMensalComMargemCalc.toFixed(2)) } : 0,
  ]);
  totMo.height = 26;
  totMo.eachCell((c, col) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    c.font = { name: 'Calibri', bold: true, size: 10, color: { argb: navy } };
    c.alignment = { vertical: 'middle', horizontal: col === 14 ? 'right' : col === 3 ? 'center' : 'left' };
    applyThinBorder(c, 'FFCBD5E1');
  });
  totMo.getCell(3).numFmt = '#,##0';
  totMo.getCell(14).numFmt = 'R$ #,##0.00';

  wsMo.autoFilter = { from: 'A7', to: 'N7' };
  configurePrintAndView(wsMo, 7, true);

  // =========================================================================
  // ABA 3: CENÁRIOS DE LANCE
  // =========================================================================
  const wsCen = wb.addWorksheet('Cenários de Lance', {
    properties: { tabColor: { argb: 'FF059669' } },
  });
  wsCen.columns = [{ width: 14 }, { width: 20 }, { width: 16 }, { width: 22 }, { width: 16 }, { width: 42 }];
  addCabecalhoUniversal(
    wsCen,
    input,
    'SIMULAÇÃO DE DESCONTOS E MARGEM DE LUCRO',
    'Compare quanto sobra no seu bolso em cada nível de desconto',
    'F',
    6,
  );

  const cenHdr = wsCen.addRow(['Desconto', 'Valor da proposta', 'Sobre a base', 'Lucro estimado', 'Margem líquida', 'Avaliação']);
  cenHdr.height = 25;
  cenHdr.eachCell((c, col) => {
    c.fill = hdrFill;
    c.font = hdrFont;
    c.alignment = { vertical: 'middle', horizontal: col === 6 ? 'left' : 'center', indent: col === 6 ? 1 : 0 };
    applyThinBorder(c, navy);
  });

  res.cenariosDesconto.forEach((c, idx) => {
    const row = wsCen.addRow([
      c.descontoPct / 100,
      c.valorProposta,
      c.percentualSobreOrcado / 100,
      c.lucroLiquidoEstimado,
      c.margemLiquidaPct / 100,
      traduzirSituacaoUniversal(c.situacao),
    ]);
    row.height = 22;
    const isNeg = c.lucroLiquidoEstimado < 0;
    const bg = isNeg ? 'FFFEF2F2' : idx % 2 === 1 ? zebra : white;
    row.eachCell((cell, col) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: col === 2 || isNeg,
        color: { argb: isNeg && col >= 4 ? 'FF991B1B' : navy },
      };
      cell.alignment = { vertical: 'middle', horizontal: col === 6 ? 'left' : 'right', indent: col === 6 ? 1 : 0, wrapText: true };
      applyThinBorder(cell, borderLight);
    });
    row.getCell(1).numFmt = '0.00%';
    row.getCell(2).numFmt = 'R$ #,##0.00';
    row.getCell(3).numFmt = '0.00%';
    row.getCell(4).numFmt = 'R$ #,##0.00';
    row.getCell(5).numFmt = '0.00%';
  });

  wsCen.autoFilter = { from: 'A7', to: 'F7' };
  configurePrintAndView(wsCen, 7, true);

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
