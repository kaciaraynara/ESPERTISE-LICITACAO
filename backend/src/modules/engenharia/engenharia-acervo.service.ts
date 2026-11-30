import { round2 } from './engenharia-engine.service';

export type TipoAcervoEngenharia = 'CAT_PROFISSIONAL' | 'CAO_EMPRESA';

export interface ItemAcervoTecnico {
  id?: string;
  tipo: TipoAcervoEngenharia;
  numeroRegistro: string;
  responsavelOuEmpresa: string;
  servico: string;
  unidade: string;
  quantidadeAtestada: number;
}

export interface ExigenciaTecnicaEdital {
  servico: string;
  unidade: string;
  quantidadeTotalObra: number;
  quantidadeExigida: number;
  valorParcelaObra: number;
}

export interface ValidarAcervoInput {
  valorEstimadoObra: number;
  permitirSomatorio: boolean;
  acervos: ItemAcervoTecnico[];
  exigencias: ExigenciaTecnicaEdital[];
}

export interface ResultadoParcelaAcervo {
  servico: string;
  unidade: string;
  quantidadeExigida: number;
  quantidadeAtendida: number;
  saldoFaltante: number;
  percentualAtendido: number;
  atende: boolean;
  pesoValorObraPercentual: number;
  percentualQuantitativoExigido: number;
  ilegalidadeArt67Relevancia4: boolean;
  ilegalidadeArt67Quantitativo50: boolean;
  alertasLegais: string[];
  acervosUtilizados: string[];
}

export interface ValidarAcervoResultado {
  statusGeral: 'APTO' | 'ATENCAO_IMPUGNAR' | 'INABILITACAO_RISCO';
  totalExigencias: number;
  totalAtendidas: number;
  totalIlegalidadesArt67: number;
  parcelas: ResultadoParcelaAcervo[];
}

function normTxt(v: string): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function servicoCompativel(exigido: string, atestado: string): boolean {
  const a = normTxt(exigido);
  const b = normTxt(atestado);
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const palavrasA = a.split(/\s+/).filter((w) => w.length >= 4);
  const palavrasB = new Set(b.split(/\s+/).filter((w) => w.length >= 4));
  const matches = palavrasA.filter((p) => palavrasB.has(p));
  return matches.length >= Math.min(2, Math.max(1, palavrasA.length));
}

export function validarAcervoTecnico(input: ValidarAcervoInput): ValidarAcervoResultado {
  const valorObra = Math.max(0, Number(input.valorEstimadoObra) || 0);
  const permitirSomatorio = Boolean(input.permitirSomatorio);

  const parcelas: ResultadoParcelaAcervo[] = (input.exigencias || []).map((ex) => {
    const qtdExigida = Math.max(0, Number(ex.quantidadeExigida) || 0);
    const qtdTotalObra = Math.max(0, Number(ex.quantidadeTotalObra) || 0);
    const valorParcela = Math.max(0, Number(ex.valorParcelaObra) || 0);

    const pesoValorObraPercentual = valorObra > 0 ? round2((valorParcela / valorObra) * 100) : 0;
    const percentualQuantitativoExigido = qtdTotalObra > 0 ? round2((qtdExigida / qtdTotalObra) * 100) : 0;

    const ilegalidadeArt67Relevancia4 = valorObra > 0 && valorParcela > 0 && pesoValorObraPercentual < 4.0;
    const ilegalidadeArt67Quantitativo50 = qtdTotalObra > 0 && percentualQuantitativoExigido > 50.0;

    const alertasLegais: string[] = [];
    if (ilegalidadeArt67Relevancia4) {
      alertasLegais.push(
        `Impugnável (Art. 67, § 1º da Lei 14.133/2021): parcela representa apenas ${pesoValorObraPercentual}% (< 4%) do orçamento estimado.`,
      );
    }
    if (ilegalidadeArt67Quantitativo50) {
      alertasLegais.push(
        `Impugnável (Art. 67, § 2º da Lei 14.133/2021): exigência de ${percentualQuantitativoExigido}% excede o limite legal de 50% do quantitativo.`,
      );
    }

    const unidEx = normTxt(ex.unidade);
    const compativeis = (input.acervos || []).filter(
      (ac) => (!unidEx || normTxt(ac.unidade) === unidEx) && servicoCompativel(ex.servico, ac.servico),
    );

    let quantidadeAtendida = 0;
    let acervosUtilizados: string[] = [];

    if (permitirSomatorio) {
      quantidadeAtendida = round2(compativeis.reduce((acc, c) => acc + Math.max(0, Number(c.quantidadeAtestada) || 0), 0));
      acervosUtilizados = compativeis.map((c) => `${c.tipo === 'CAO_EMPRESA' ? 'CAO' : 'CAT'} ${c.numeroRegistro}`);
    } else if (compativeis.length > 0) {
      const melhor = [...compativeis].sort((a, b) => Number(b.quantidadeAtestada) - Number(a.quantidadeAtestada))[0];
      quantidadeAtendida = round2(Math.max(0, Number(melhor.quantidadeAtestada) || 0));
      acervosUtilizados = [`${melhor.tipo === 'CAO_EMPRESA' ? 'CAO' : 'CAT'} ${melhor.numeroRegistro}`];
    }

    const saldoFaltante = round2(Math.max(0, qtdExigida - quantidadeAtendida));
    const percentualAtendido = qtdExigida > 0 ? Math.min(100, round2((quantidadeAtendida / qtdExigida) * 100)) : 100;
    const atende = quantidadeAtendida >= qtdExigida;

    return {
      servico: ex.servico,
      unidade: ex.unidade,
      quantidadeExigida: qtdExigida,
      quantidadeAtendida,
      saldoFaltante,
      percentualAtendido,
      atende,
      pesoValorObraPercentual,
      percentualQuantitativoExigido,
      ilegalidadeArt67Relevancia4,
      ilegalidadeArt67Quantitativo50,
      alertasLegais,
      acervosUtilizados,
    };
  });

  const totalAtendidas = parcelas.filter((p) => p.atende).length;
  const totalIlegalidadesArt67 = parcelas.filter((p) => p.ilegalidadeArt67Relevancia4 || p.ilegalidadeArt67Quantitativo50).length;

  let statusGeral: ValidarAcervoResultado['statusGeral'] = 'APTO';
  if (totalAtendidas < parcelas.length) {
    statusGeral = 'INABILITACAO_RISCO';
  } else if (totalIlegalidadesArt67 > 0) {
    statusGeral = 'ATENCAO_IMPUGNAR';
  }

  return {
    statusGeral,
    totalExigencias: parcelas.length,
    totalAtendidas,
    totalIlegalidadesArt67,
    parcelas,
  };
}