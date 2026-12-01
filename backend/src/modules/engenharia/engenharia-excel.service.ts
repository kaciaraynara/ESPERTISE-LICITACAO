import ExcelJS from 'exceljs';
import { SimulacaoEngenhariaInput } from './engenharia.types';
import { simularOrcamentoEngenharia } from './engenharia-engine.service';

function formatarCnpjMask(cnpj?: string): string {
  const d = String(cnpj || '').replace(/\D/g, '');
  if (d.length !== 14) return cnpj || 'Não informado';
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

function traduzirZonaRisco(zona: string): string {
  switch (zona) {
    case 'FAIXA_SEGURA':
      return 'Faixa Segura (>= 85% do Orçamento — Sem Garantia Adicional)';
    case 'GARANTIA_ADICIONAL_85':
      return 'Atenção: Entre 75% e 84,99% — Exige Garantia Adicional (Art. 59, § 5º)';
    case 'INEXEQUIBILIDADE_PRESUMIDA_75':
      return 'Crítico: Abaixo de 75% — Risco de Inexequibilidade + Garantia Adicional (Art. 59, §§ 4º e 5º)';
    default:
      return 'Obra Privada — Avaliar Capital de Giro e Retenção Contratual';
  }
}

function adicionarCabecalhoInstitucional(
  ws: ExcelJS.Worksheet,
  input: SimulacaoEngenhariaInput,
  tituloAba: string,
  colSpanEndLetter: string,
) {
  const emp = `${input.empresaNome || 'Empresa Proponente'} — CNPJ: ${formatarCnpjMask(input.empresaCnpj)}`;
  const end = input.empresaEndereco ? `Endereço: ${input.empresaEndereco}` : `Regime Tributário: ${input.regimeTributario.replace(/_/g, ' ')}`;
  const ed = `Órgão: ${input.orgao || 'Órgão Licitante'} | Edital: ${input.numeroEdital || input.nomeObra}`;
  const obj = `Objeto: ${input.objeto || input.nomeObra}`;
  const tit = `${tituloAba} • Data: ${new Date().toLocaleDateString('pt-BR')}`;

  [emp, end, ed, obj, tit].forEach((txt, idx) => {
    const row = ws.addRow([txt]);
    ws.mergeCells(`A${idx + 1}:${colSpanEndLetter}${idx + 1}`);
    row.getCell(1).font = idx === 0 || idx === 4 ? { bold: true, size: 11, color: { argb: 'FF0B192C' } } : { size: 9, color: { argb: 'FF334155' } };
    if (idx === 4) {
      row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    }
  });
}

export async function gerarPlanilhaEngenhariaXlsx(
  input: SimulacaoEngenhariaInput & { prazoMeses?: number; perfilCronograma?: 'CURVA_S' | 'LINEAR' },
): Promise<Buffer> {
  const resultado = simularOrcamentoEngenharia(input);
  const { gerarCronogramaFisicoFinanceiro } = await import('./engenharia-cronograma.service');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Expertise Licitatória - Módulo Engenharia';
  wb.created = new Date();

  const headerFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B192C' } };
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };

  // === ABA 1: COMPOSIÇÃO DE BDI (TCU) ===
  const wsBdi = wb.addWorksheet('Composição de BDI (TCU)');
  wsBdi.columns = [{ width: 44 }, { width: 20 }, { width: 22 }];
  adicionarCabecalhoInstitucional(wsBdi, input, 'COMPOSIÇÃO ANALÍTICA DE BDI (ACÓRDÃO Nº 2622/2013 - TCU)', 'C');

  const hdrBdi = wsBdi.addRow(['Componente (Acórdão 2622/2013-TCU)', 'BDI Obra (%)', 'BDI Diferenciado (%)']);
  hdrBdi.eachCell((c) => { c.fill = headerFill; c.font = headerFont; });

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

  // Linhas 7 a 15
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

  // Linha 16: Total Tributos
  const totalTributosRow = wsBdi.addRow(['Total Tributos (T)', { formula: 'SUM(B12:B15)' }, { formula: 'SUM(C12:C15)' }]);
  totalTributosRow.font = { bold: true };
  totalTributosRow.getCell(2).numFmt = '0.00%';
  totalTributosRow.getCell(3).numFmt = '0.00%';

  // Linha 17: BDI Final
  const bdiFinalRow = wsBdi.addRow([
    'BDI FINAL CALCULADO (Fórmula TCU)',
    { formula: 'ROUND((((1+B7+B8+B9)*(1+B10)*(1+B11))/(1-B16))-1,4)' },
    { formula: 'ROUND((((1+C7+C8+C9)*(1+C10)*(1+C11))/(1-C16))-1,4)' },
  ]);
  bdiFinalRow.font = { bold: true, size: 11 };
  bdiFinalRow.getCell(2).numFmt = '0.00%';
  bdiFinalRow.getCell(3).numFmt = '0.00%';

  // Linha 18: Desconto Global
  const descPct = input.percentualDesconto && input.percentualDesconto > 0 ? input.percentualDesconto / 100 : 0;
  const descRow = wsBdi.addRow(['Desconto Global Aplicado na Proposta (%)', descPct, descPct]);
  descRow.getCell(2).numFmt = '0.00%';
  descRow.getCell(3).numFmt = '0.00%';

  // === ABA 2: PLANILHA ORÇAMENTÁRIA ===
  const wsPlan = wb.addWorksheet('Planilha Orçamentária');
  wsPlan.columns = [
    { width: 10 }, { width: 16 }, { width: 10 }, { width: 46 }, { width: 8 },
    { width: 12 }, { width: 18 }, { width: 12 }, { width: 18 }, { width: 18 },
  ];
  adicionarCabecalhoInstitucional(wsPlan, input, 'PLANILHA ORÇAMENTÁRIA SINTÉTICA — PROPOSTA COMERCIAL', 'J');

  const hdrPlan = wsPlan.addRow([
    'Item', 'Código', 'Fonte', 'Descrição dos Serviços', 'Unid.',
    'Qtd.', 'Custo Unit. (s/ BDI)', 'BDI (%)', 'Preço Unit. (c/ BDI)', 'Total (c/ BDI)',
  ]);
  hdrPlan.eachCell((c) => { c.fill = headerFill; c.font = headerFont; });

  const planRowByIndex = new Map<number, number>();
  resultado.itensCalculados.forEach((it, idx) => {
    const r = idx + 7;
    planRowByIndex.set(idx, r);
    const bdiRef = it.tipoItem === 'FORNECIMENTO_EQUIPAMENTO' ? "'Composição de BDI (TCU)'!$C$17" : "'Composição de BDI (TCU)'!$B$17";
    const row = wsPlan.addRow([
      it.item,
      it.codigo || '-',
      it.fonte || 'SINAPI',
      it.descricao,
      it.unidade,
      it.quantidade,
      it.custoUnitario,
      { formula: bdiRef },
      { formula: `ROUND(G${r}*(1+H${r})*(1-'Composição de BDI (TCU)'!$B$18),2)` },
      { formula: `ROUND(F${r}*I${r},2)` },
    ]);
    row.getCell(6).numFmt = '#,##0.00';
    row.getCell(7).numFmt = 'R$ #,##0.00';
    row.getCell(8).numFmt = '0.00%';
    row.getCell(9).numFmt = 'R$ #,##0.00';
    row.getCell(10).numFmt = 'R$ #,##0.00';
  });

  const lastDataRow = resultado.itensCalculados.length + 6;
  const totRow = wsPlan.addRow([
    '', '', '', 'TOTAL GERAL DA PROPOSTA (Arredondamento TCU)', '', '', '', '', '',
    { formula: lastDataRow >= 7 ? `SUM(J7:J${lastDataRow})` : '0' },
  ]);
  totRow.font = { bold: true };
  totRow.getCell(10).numFmt = 'R$ #,##0.00';
  const totalPlanRowNum = lastDataRow + 1;

  // === ABA 3: CURVA ABC & TERMÔMETRO ===
  const wsAbc = wb.addWorksheet('Curva ABC & Termômetro');
  wsAbc.columns = [{ width: 10 }, { width: 46 }, { width: 20 }, { width: 14 }, { width: 15 }, { width: 14 }];
  adicionarCabecalhoInstitucional(wsAbc, input, 'CURVA ABC & ANÁLISE DE EXEQUIBILIDADE (LEI Nº 14.133/2021)', 'F');

  const hdrAbc = wsAbc.addRow(['Item', 'Descrição', 'Total (R$)', 'Peso (%)', 'Acumulado (%)', 'Classe ABC']);
  hdrAbc.eachCell((c) => { c.fill = headerFill; c.font = headerFont; });

  const sortedIndices = resultado.itensCalculados
    .map((it, idx) => ({ it, idx }))
    .sort((a, b) => b.it.precoTotalComBdi - a.it.precoTotalComBdi);

  sortedIndices.forEach(({ it, idx }, abcPos) => {
    const abcRow = abcPos + 7;
    const origRow = planRowByIndex.get(idx) || 7;
    const acumFormula = abcRow === 7 ? 'D7' : `E${abcRow - 1}+D${abcRow}`;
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
  const hdrTerm = wsAbc.addRow(['INDICADORES DE RISCO (LEI Nº 14.133/2021)', '', 'Valor (R$)', 'Diagnóstico Estratégico']);
  hdrTerm.font = { bold: true };
  const r85 = wsAbc.addRow(['Limite Seguro (85% do Orçamento)', '', resultado.termometro.limiteSeguro85, 'Abaixo exige Garantia Adicional (Art. 59, § 5º)']);
  const r75 = wsAbc.addRow(['Piso de Inexequibilidade (75% do Orçamento)', '', resultado.termometro.limiteInexequivel75, 'Abaixo presume inexequibilidade (Art. 59, § 4º)']);
  const rGar = wsAbc.addRow(['Garantia Adicional Simulada', '', resultado.termometro.garantiaAdicionalExigida, traduzirZonaRisco(resultado.termometro.zonaRisco)]);
  [r85, r75, rGar].forEach((r) => { r.getCell(3).numFmt = 'R$ #,##0.00'; });

  // === ABA 4: CRONOGRAMA FÍSICO-FINANCEIRO ===
  const cron = gerarCronogramaFisicoFinanceiro({
    custoDiretoTotal: resultado.custoDiretoTotal,
    precoTotalComBdi: resultado.precoTotalComBdi,
    prazoMeses: input.prazoMeses || 6,
    perfil: input.perfilCronograma || 'CURVA_S',
    prazoRecebimentoDias: input.prazoRecebimentoDias,
    retencaoContratualPercentual: input.retencaoContratualPercentual,
  });

  const wsCron = wb.addWorksheet('Cronograma Físico-Financeiro');
  wsCron.columns = [{ width: 12 }, { width: 14 }, { width: 16 }, { width: 26 }, { width: 22 }, { width: 22 }];
  adicionarCabecalhoInstitucional(wsCron, input, `CRONOGRAMA FÍSICO-FINANCEIRO (${cron.prazoMeses} MESES — ${cron.perfil === 'CURVA_S' ? 'CURVA S' : 'LINEAR'})`, 'F');

  const hdrCron = wsCron.addRow(['Mês', 'Avanço (%)', 'Acumulado (%)', 'Medição / Faturamento (R$)', 'Desembolso Custo (R$)', 'Saldo Caixa Acum. (R$)']);
  hdrCron.eachCell((c) => { c.fill = headerFill; c.font = headerFont; });

  cron.parcelas.forEach((p, idx) => {
    const r = idx + 7;
    const row = wsCron.addRow([
      `Mês ${p.mes}`,
      p.percentualMes / 100,
      { formula: r === 7 ? 'B7' : `C${r - 1}+B${r}` },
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

  const lastCron = cron.parcelas.length + 6;
  const totCron = wsCron.addRow([
    'TOTAL',
    { formula: `SUM(B7:B${lastCron})` },
    '',
    { formula: `SUM(D7:D${lastCron})` },
    { formula: `SUM(E7:E${lastCron})` },
    '',
  ]);
  totCron.font = { bold: true };
  totCron.getCell(2).numFmt = '0.00%';
  totCron.getCell(4).numFmt = 'R$ #,##0.00';
  totCron.getCell(5).numFmt = 'R$ #,##0.00';

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}