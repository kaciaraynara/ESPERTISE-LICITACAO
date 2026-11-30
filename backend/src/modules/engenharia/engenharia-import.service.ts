import ExcelJS from 'exceljs';
import { ItemPlanilhaEngenharia } from './engenharia.types';
import { round2 } from './engenharia-engine.service';

export interface ResultadoImportacaoXlsx {
  abaUtilizada: string;
  itens: ItemPlanilhaEngenharia[];
  totalLinhasIgnoradas: number;
  avisos: string[];
}

function norm(v: unknown): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cellToRaw(cell: ExcelJS.Cell): unknown {
  const val: any = cell.value;
  if (val && typeof val === 'object') {
    if ('result' in val && val.result !== undefined) return val.result;
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r: any) => r.text || '').join('');
    }
    if ('text' in val) return val.text;
  }
  return val;
}

function parseNumeroBr(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw || '').replace(/R\$\s?/gi, '').trim();
  if (!s) return NaN;
  if (s.includes(',') && s.includes('.')) {
    return Number(s.replace(/\./g, '').replace(',', '.'));
  }
  if (s.includes(',')) {
    return Number(s.replace(',', '.'));
  }
  return Number(s);
}

function detectarFonte(texto: string): 'SINAPI' | 'SICRO' | 'ORSE' | 'PROPRIO' {
  const up = texto.toUpperCase();
  if (up.includes('SICRO')) return 'SICRO';
  if (up.includes('ORSE')) return 'ORSE';
  if (up.includes('SINAPI') || /^\d{4,6}$/.test(up.trim())) return 'SINAPI';
  return 'PROPRIO';
}

function detectarTipoItem(descricao: string): 'SERVICO_OBRA' | 'FORNECIMENTO_EQUIPAMENTO' {
  const d = norm(descricao);
  if (/(fornecimento de equipamento|grupo gerador|elevador|transformador|chiller|bomba centrifuga|ar condicionado|nobreak|equipamento)/.test(d)) {
    return 'FORNECIMENTO_EQUIPAMENTO';
  }
  return 'SERVICO_OBRA';
}

export async function importarPlanilhaEngenhariaXlsx(buffer: Buffer): Promise<ResultadoImportacaoXlsx> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as any);

  if (wb.worksheets.length === 0) {
    throw new Error('O arquivo Excel não possui nenhuma aba válida.');
  }

  // Escolhe preferencialmente aba de orçamento/planilha (evitando aba exclusiva de BDI)
  const ws =
    wb.worksheets.find((s) => /planilha|orcamento|orçamento|sintet/i.test(s.name)) ||
    wb.worksheets.find((s) => !/bdi/i.test(s.name)) ||
    wb.worksheets[0];

  let headerRowNum = -1;
  const colMap: Record<string, number> = {};

  const maxScan = Math.min(30, ws.rowCount);
  for (let r = 1; r <= maxScan; r++) {
    const row = ws.getRow(r);
    const temp: Record<string, number> = {};
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const t = norm(cellToRaw(cell));
      if (!t) return;
      if (!temp.item && /^(item|nº|no|seq)$/.test(t)) temp.item = colNumber;
      else if (!temp.codigo && /(codigo|cod|sinapi|sicro|orse|composicao)/.test(t)) temp.codigo = colNumber;
      else if (!temp.fonte && /(fonte|banco|base)/.test(t)) temp.fonte = colNumber;
      else if (!temp.descricao && /(descricao|servico|discriminacao|especificacao|objeto)/.test(t)) temp.descricao = colNumber;
      else if (!temp.unidade && /^(un|und|unid|unidade|um)\.?$/.test(t)) temp.unidade = colNumber;
      else if (!temp.quantidade && /(qtd|qtde|quant|quantidade)/.test(t)) temp.quantidade = colNumber;
      else if (!temp.custoUnitario && /(custo unit|preco unit|valor unit|unit\.?)/.test(t)) temp.custoUnitario = colNumber;
    });

    if (temp.descricao && (temp.quantidade || temp.custoUnitario)) {
      headerRowNum = r;
      Object.assign(colMap, temp);
      break;
    }
  }

  if (headerRowNum === -1) {
    throw new Error('Não foi possível localizar o cabeçalho da planilha (colunas Descrição, Quantidade e Custo Unitário).');
  }

  const itens: ItemPlanilhaEngenharia[] = [];
  let totalLinhasIgnoradas = 0;

  for (let r = headerRowNum + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const desc = String(cellToRaw(row.getCell(colMap.descricao)) || '').trim();
    if (!desc || /^(total|subtotal|bdi|resumo)/i.test(norm(desc))) {
      totalLinhasIgnoradas += 1;
      continue;
    }

    const qtd = colMap.quantidade ? parseNumeroBr(cellToRaw(row.getCell(colMap.quantidade))) : NaN;
    const custo = colMap.custoUnitario ? parseNumeroBr(cellToRaw(row.getCell(colMap.custoUnitario))) : NaN;

    if (!Number.isFinite(qtd) || qtd <= 0 || !Number.isFinite(custo) || custo <= 0) {
      totalLinhasIgnoradas += 1;
      continue;
    }

    const itemCod = colMap.item ? String(cellToRaw(row.getCell(colMap.item)) || '').trim() : '';
    const codigo = colMap.codigo ? String(cellToRaw(row.getCell(colMap.codigo)) || '').trim() : '';
    const fonteRaw = colMap.fonte ? String(cellToRaw(row.getCell(colMap.fonte)) || '').trim() : '';
    const unidade = colMap.unidade ? String(cellToRaw(row.getCell(colMap.unidade)) || '').trim() : 'un';

    itens.push({
      item: itemCod || `${itens.length + 1}`,
      codigo: codigo || undefined,
      fonte: detectarFonte(`${fonteRaw} ${codigo}`),
      descricao: desc,
      unidade: unidade || 'un',
      quantidade: round2(qtd),
      custoUnitario: round2(custo),
      tipoItem: detectarTipoItem(desc),
    });
  }

  if (itens.length === 0) {
    throw new Error('Nenhum item com quantidade e custo unitário válidos foi encontrado na planilha.');
  }

  const avisos: string[] = [];
  if (totalLinhasIgnoradas > 0) {
    avisos.push(`${totalLinhasIgnoradas} linha(s) de título, grupo ou subtotal foram ignoradas automaticamente.`);
  }

  return {
    abaUtilizada: ws.name,
    itens,
    totalLinhasIgnoradas,
    avisos,
  };
}