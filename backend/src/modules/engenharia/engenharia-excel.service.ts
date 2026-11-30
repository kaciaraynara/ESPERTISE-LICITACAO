import ExcelJS from 'exceljs';
import { SimulacaoEngenhariaInput } from './engenharia.types';
import { simularOrcamentoEngenharia } from './engenharia-engine.service';
import { gerarCronogramaFisicoFinanceiro } from './engenharia-cronograma.service';

export async function gerarPlanilhaEngenhariaXlsx(input: SimulacaoEngenhariaInput & { prazoMeses?: number; perfilCronograma?: 'CURVA_S' | 'LINEAR' }): Promise<Buffer> {
  const resultado = simularOrcamentoEngenharia(input);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Expertise Licitatória - Módulo Engenharia';
  wb.created = new Date();

  const headerFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B192C' } };
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };

  const wsBdi = wb.addWorksheet('Composição de BDI (TCU)');
  wsBdi.columns = [
    { header: 'Componente (Acórdão 2622/2013-TCU)', key: 'comp', width: 42 },
    { header: 'BDI Obra (%)', key: 'obra', width: 18 },
    { header: 'BDI Diferenciado (%)', key: 'dif', width: 22 },
  ];
  wsBdi.getRow(1).eachCell((c) => { c.fill = headerFill; c.font = headerFont; });

  const bdiDif = input.bdiDiferenciado || {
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

  const bdiRows = [
    ['Administração Central (AC)', input.bdiObra.administracaoCentral / 100, bdiDif.administracaoCentral / 100],
    ['Seguro e Garantia (S+G)', input.bdiObra.seguroGarantia / 100, bdiDif.seguroGarantia / 100],
    ['Risco (R)', input.bdiObra.risco / 100, bdiDif.risco / 100],
    ['Despesas Financeiras (DF)', input.bdiObra.despesasFinanceiras / 100, bdiDif.despesasFinanceiras / 100],
    ['Lucro (L)', input.bdiObra.lucro / 100, bdiDif.lucro / 100],
    ['ISS', input.bdiObra.iss / 100, bdiDif.iss / 100],
    ['PIS', input.bdiObra.pis / 100, bdiDif.pis / 100],
    ['COFINS', input.bdiObra.cofins / 100, bdiDif.cofins / 100],
    ['CPRB (Desoneração)', (input.bdiObra.desonerado ? (input.bdiObra.cprb ?? 4.5) : 0) / 100, (bdiDif.desonerado ? (bdiDif.cprb ?? 4.5) : 0) / 100],
  ];
  bdiRows.forEach((r) => {
    const row = wsBdi.addRow(r);
    row.getCell(2).numFmt = '0.00%';
    row.getCell(3).numFmt = '0.00%';
  });

  const totalTributosRow = wsBdi.addRow(['Total Tributos (T)', { formula: 'SUM(B7:B10)' }, { formula: 'SUM(C7:C10)' }]);
  totalTributosRow.font = { bold: true };
  totalTributosRow.getCell(2).numFmt = '0.00%';
  totalTributosRow.getCell(3).numFmt = '0.00%';

  const bdiFinalRow = wsBdi.addRow([
    'BDI FINAL CALCULADO (Fórmula TCU)',
    { formula: 'ROUND((((1+B2+B3+B4)*(1+B5)*(1+B6))/(1-B11))-1,4)' },
    { formula: 'ROUND((((1+C2+C3+C4)*(1+C5)*(1+C6))/(1-C11))-1,4)' },
  ]);
  bdiFinalRow.font = { bold: true, size: 11 };
  bdiFinalRow.getCell(2).numFmt = '0.00%';
  bdiFinalRow.getCell(3).numFmt = '0.00%';

  const descPct = input.percentualDesconto && input.percentualDesconto > 0 ? input.percentualDesconto / 100 : 0;
  const descRow = wsBdi.addRow(['Desconto Global Aplicado na Proposta (%)', descPct, descPct]);
  descRow.getCell(2).numFmt = '0.00%';
  descRow.getCell(3).numFmt = '0.00%';

  const wsPlan = wb.addWorksheet('Planilha Orçamentária');
  wsPlan.columns = [
    { header: 'Item', key: 'item', width: 10 },
    { header: 'Código', key: 'codigo', width: 16 },
    { header: 'Fonte', key: 'fonte', width: 10 },
    { header: 'Descrição dos Serviços', key: 'descricao', width: 46 },
    { header: 'Unid.', key: 'unidade', width: 8 },
    { header: 'Qtd.', key: 'quantidade', width: 12 },
    { header: 'Custo Unit. (s/ BDI)', key: 'custoUnit', width: 18 },
    { header: 'BDI (%)', key: 'bdi', width: 12 },
    { header: 'Preço Unit. (c/ BDI)', key: 'precoUnit', width: 18 },
    { header: 'Total (c/ BDI)', key: 'total', width: 18 },
  ];
  wsPlan.getRow(1).eachCell((c) => { c.fill = headerFill; c.font = headerFont; });

  const planRowByIndex = new Map<number, number>();
  resultado.itensCalculados.forEach((it, idx) => {
    const r = idx + 2;
    planRowByIndex.set(idx, r);
    const bdiRef = it.tipoItem === 'FORNECIMENTO_EQUIPAMENTO' ? "'Composição de BDI (TCU)'!$C$12" : "'Composição de BDI (TCU)'!$B$12";
    const row = wsPlan.addRow([
      it.item,
      it.codigo || '-',
      it.fonte || 'SINAPI',
      it.descricao,
      it.unidade,
      it.quantidade,
      it.custoUnitario,
      { formula: bdiRef },
      { formula: `ROUND(G${r}*(1+H${r})*(1-'Composição de BDI (TCU)'!$B$13),2)` },
      { formula: `ROUND(F${r}*I${r},2)` },
    ]);
    row.getCell(6).numFmt = '#,##0.00';
    row.getCell(7).numFmt = 'R$ #,##0.00';
    row.getCell(8).numFmt = '0.00%';
    row.getCell(9).numFmt = 'R$ #,##0.00';
    row.getCell(10).numFmt = 'R$ #,##0.00';
  });

  const lastDataRow = resultado.itensCalculados.length + 1;
  const totRow = wsPlan.addRow([
    '',
    '',
    '',
    'TOTAL GERAL DA PROPOSTA (Arredondamento TCU)',
    '',
    '',
    '',
    '',
    '',
    { formula: lastDataRow >= 2 ? `SUM(J2:J${lastDataRow})` : '0' },
  ]);
  totRow.font = { bold: true };
  totRow.getCell(10).numFmt = 'R$ #,##0.00';
  const totalPlanRowNum = lastDataRow + 1;

  const wsAbc = wb.addWorksheet('Curva ABC & Termômetro');
  wsAbc.columns = [
    { header: 'Item', key: 'item', width: 10 },
    { header: 'Descrição', key: 'desc', width: 44 },
    { header: 'Total (R$)', key: 'total', width: 18 },
    { header: 'Peso (%)', key: 'peso', width: 12 },
    { header: 'Acumulado (%)', key: 'acum', width: 15 },
    { header: 'Classe ABC', key: 'classe', width: 12 },
  ];
  wsAbc.getRow(1).eachCell((c) => { c.fill = headerFill; c.font = headerFont; });

  const sortedIndices = resultado.itensCalculados
    .map((it, idx) => ({ it, idx }))
    .sort((a, b) => b.it.precoTotalComBdi - a.it.precoTotalComBdi);

  sortedIndices.forEach(({ it, idx }, abcPos) => {
    const abcRow = abcPos + 2;
    const origRow = planRowByIndex.get(idx) || 2;
    const acumFormula = abcRow === 2 ? `D2` : `E${abcRow - 1}+D${abcRow}`;
    const row = wsAbc.addRow([
      it.item,
      it.descricao,
      { formula: `'Planilha Orçamentária'!J${origRow}` },
      { formula: `'Planilha Orçamentária'!$J$${totalPlanRowNum}>0?C${abcRow}/'Planilha Orçamentária'!$J$${totalPlanRowNum}:0` },
      { formula: acumFormula },
      it.classeAbc,
    ]);
    row.getCell(3).numFmt = 'R$ #,##0.00';
    row.getCell(4).numFmt = '0.00%';
    row.getCell(5).numFmt = '0.00%';
  });

  wsAbc.addRow([]);
  wsAbc.addRow(['INDICADORES DE RISCO (LEI Nº 14.133/2021)', '', 'Valor (R$)', 'Diagnóstico']);
  const r85 = wsAbc.addRow(['Limite Seguro (85% do Orçamento)', '', resultado.termometro.limiteSeguro85, 'Abaixo exige Garantia Adicional (Art. 59, § 5º)']);
  const r75 = wsAbc.addRow(['Piso de Inexequibilidade (75% do Orçamento)', '', resultado.termometro.limiteInexequivel75, 'Abaixo presume inexequibilidade (Art. 59, § 4º)']);
  const rGar = wsAbc.addRow(['Garantia Adicional Simulada', '', resultado.termometro.garantiaAdicionalExigida, resultado.termometro.zonaRisco]);
  [r85, r75, rGar].forEach((r) => { r.getCell(3).numFmt = 'R$ #,##0.00'; });

  const cron = gerarCronogramaFisicoFinanceiro({
    custoDiretoTotal: resultado.custoDiretoTotal,
    precoTotalComBdi: resultado.precoTotalComBdi,
    prazoMeses: input.prazoMeses || 6,
    perfil: input.perfilCronograma || 'CURVA_S',
    prazoRecebimentoDias: input.prazoRecebimentoDias,
    retencaoContratualPercentual: input.retencaoContratualPercentual,
  });

  const wsCron = wb.addWorksheet('Cronograma Físico-Financeiro');
  wsCron.columns = [
    { header: 'Mês', key: 'mes', width: 10 },
    { header: 'Avanço (%)', key: 'pct', width: 14 },
    { header: 'Acumulado (%)', key: 'acum', width: 16 },
    { header: 'Medição / Faturamento (R$)', key: 'fat', width: 26 },
    { header: 'Desembolso Custo (R$)', key: 'des', width: 22 },
    { header: 'Saldo Caixa Acum. (R$)', key: 'caixa', width: 22 },
  ];
  wsCron.getRow(1).eachCell((c) => { c.fill = headerFill; c.font = headerFont; });

  cron.parcelas.forEach((p, idx) => {
    const r = idx + 2;
    const row = wsCron.addRow([
      `Mês ${p.mes}`,
      p.percentualMes / 100,
      { formula: r === 2 ? 'B2' : `C${r - 1}+B${r}` },
      { formula: `ROUND('Planilha Orçamentária'!$J$${totalPlanRowNum}*B${r},2)` },
      p.desembolsoCustoMes,
      p.saldoCaixaAcumulado,
    ]);
    row.getCell(2).numFmt = '0.00%';
    row.getCell(3).numFmt = '0.00%';
    row.getCell(4).numFmt = 'R$ #,##0.00';
    row.getCell(5).numFmt = 'R$ #,##0.00';
    row.getCell(6).numFmt = 'R$ #,##0.00';
  });

  const lastCron = cron.parcelas.length + 1;
  const totCron = wsCron.addRow([
    'TOTAL',
    { formula: `SUM(B2:B${lastCron})` },
    '',
    { formula: `SUM(D2:D${lastCron})` },
    { formula: `SUM(E2:E${lastCron})` },
    '',
  ]);
  totCron.font = { bold: true };
  totCron.getCell(2).numFmt = '0.00%';
  totCron.getCell(4).numFmt = 'R$ #,##0.00';
  totCron.getCell(5).numFmt = 'R$ #,##0.00';

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}