export type TipoObraBdi =
  | 'EDIFICIOS'
  | 'RODOVIAS_FERROVIAS'
  | 'SANEAMENTO_REDES'
  | 'MANUTENCAO_PREDIAL'
  | 'MERO_FORNECIMENTO';

export type TipoLicitacaoEngenharia = 'PUBLICA_14133' | 'PRIVADA';

export type RegimeTributarioEngenharia =
  | 'SIMPLES_NACIONAL'
  | 'LUCRO_PRESUMIDO'
  | 'LUCRO_REAL';

export interface ParametrosBdiInput {
  tipoObra: TipoObraBdi;
  administracaoCentral: number;
  seguroGarantia: number;
  risco: number;
  despesasFinanceiras: number;
  lucro: number;
  iss: number;
  pis: number;
  cofins: number;
  cprb?: number;
  desonerado?: boolean;
}

export interface ResultadoBdiTcu {
  bdiPercentual: number;
  tributosTotaisPercentual: number;
  faixaTcu: { min: number; medio: number; max: number };
  statusTcu: 'ABAIXO_1_QUARTIL' | 'DENTRO_FAIXA_TCU' | 'ACIMA_3_QUARTIL';
  alertaTcu: string;
}

export interface ItemPlanilhaEngenharia {
  item: string;
  codigo?: string;
  fonte?: 'SINAPI' | 'SICRO' | 'ORSE' | 'PROPRIO';
  descricao: string;
  unidade: string;
  quantidade: number;
  custoUnitario: number;
  tipoItem?: 'SERVICO_OBRA' | 'FORNECIMENTO_EQUIPAMENTO';
}

export interface ItemPlanilhaCalculado extends ItemPlanilhaEngenharia {
  tipoItem: 'SERVICO_OBRA' | 'FORNECIMENTO_EQUIPAMENTO';
  bdiAplicadoPercentual: number;
  custoTotalSemBdi: number;
  precoUnitarioComBdi: number;
  precoTotalComBdi: number;
  participacaoPercentual: number;
  participacaoAcumuladaPercentual: number;
  classeAbc: 'A' | 'B' | 'C';
}

export interface SimulacaoEngenhariaInput {
  empresaNome?: string;
  empresaCnpj?: string;
  empresaEndereco?: string;
  orgao?: string;
  numeroEdital?: string;
  objeto?: string;
  nomeObra: string;
  tipoLicitacao: TipoLicitacaoEngenharia;
  regimeTributario: RegimeTributarioEngenharia;
  valorOrcadoOrgao?: number;
  percentualDesconto?: number;
  valorPropostaSimulada?: number;
  prazoRecebimentoDias?: number;
  retencaoContratualPercentual?: number;
  bdiObra: ParametrosBdiInput;
  bdiDiferenciado?: ParametrosBdiInput;
  itens: ItemPlanilhaEngenharia[];
}

export interface TermometroLanceEngenharia {
  valorReferencia: number;
  valorProposta: number;
  descontoPercentual: number;
  limiteSeguro85: number;
  limiteInexequivel75: number;
  garantiaAdicionalExigida: number;
  retencaoContratualValor: number;
  zonaRisco:
    | 'FAIXA_SEGURA'
    | 'GARANTIA_ADICIONAL_85'
    | 'INEXEQUIBILIDADE_PRESUMIDA_75'
    | 'MARGEM_PRIVADA_ATENCAO';
  diagnostico: string;
}

export interface SimulacaoEngenhariaResultado {
  nomeObra: string;
  tipoLicitacao: TipoLicitacaoEngenharia;
  regimeTributario: RegimeTributarioEngenharia;
  bdiObra: ResultadoBdiTcu;
  bdiDiferenciado: ResultadoBdiTcu;
  custoDiretoTotal: number;
  precoTotalComBdi: number;
  bdiMedioPonderadoPercentual: number;
  itensCalculados: ItemPlanilhaCalculado[];
  curvaAbc: ItemPlanilhaCalculado[];
  resumoAbc: {
    itensA: number;
    percentualValorA: number;
    itensB: number;
    percentualValorB: number;
    itensC: number;
    percentualValorC: number;
  };
  termometro: TermometroLanceEngenharia;
  comparativoDesoneracao: {
    bdiDesoneradoPercentual: number;
    bdiNaoDesoneradoPercentual: number;
    diferencaPontosPercentuais: number;
  };
  alertasTecnicos: string[];
}