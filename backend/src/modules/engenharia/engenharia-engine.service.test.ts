import { calcularBdiTcu, simularOrcamentoEngenharia } from './engenharia-engine.service';
import { gerarPlanilhaEngenhariaXlsx } from './engenharia-excel.service';
import { importarPlanilhaEngenhariaXlsx } from './engenharia-import.service';
import { gerarCronogramaFisicoFinanceiro } from './engenharia-cronograma.service';
import { validarAcervoTecnico } from './engenharia-acervo.service';
import { calcularPosObraEngenharia } from './engenharia-medicao.service';
import { simularPlanilhaUniversal, gerarPlanilhaUniversalXlsx } from './planilha-completa.service';

describe('Módulo Engenharia & Obras - Casos Ouro TCU / Lei 14.133', () => {
  test('calcula BDI oficial TCU (Acórdão 2622/2013) dentro da faixa de Edifícios', () => {
    const res = calcularBdiTcu({
      tipoObra: 'EDIFICIOS',
      administracaoCentral: 4.0,
      seguroGarantia: 0.8,
      risco: 1.27,
      despesasFinanceiras: 1.23,
      lucro: 7.4,
      iss: 2.0,
      pis: 0.65,
      cofins: 3.0,
      cprb: 0,
      desonerado: false,
    });

    expect(res.bdiPercentual).toBe(22.23);
    expect(res.statusTcu).toBe('DENTRO_FAIXA_TCU');
  });

  test('aplica BDI Diferenciado para equipamentos, arredondamento TCU e Curva ABC', () => {
    const sim = simularOrcamentoEngenharia({
      nomeObra: 'Construção UBS Modelo',
      tipoLicitacao: 'PUBLICA_14133',
      regimeTributario: 'LUCRO_PRESUMIDO',
      valorOrcadoOrgao: 250000,
      valorPropostaSimulada: 200000,
      bdiObra: {
        tipoObra: 'EDIFICIOS',
        administracaoCentral: 4.0,
        seguroGarantia: 0.8,
        risco: 1.27,
        despesasFinanceiras: 1.23,
        lucro: 7.4,
        iss: 2.0,
        pis: 0.65,
        cofins: 3.0,
        desonerado: false,
      },
      itens: [
        { item: '1.1', codigo: 'SINAPI-92777', fonte: 'SINAPI', descricao: 'Estrutura de concreto armado', unidade: 'm3', quantidade: 100, custoUnitario: 1200, tipoItem: 'SERVICO_OBRA' },
        { item: '2.1', codigo: 'PROP-01', fonte: 'PROPRIO', descricao: 'Grupo Gerador 150kVA', unidade: 'un', quantidade: 1, custoUnitario: 60000, tipoItem: 'FORNECIMENTO_EQUIPAMENTO' },
        { item: '3.1', codigo: 'SINAPI-88489', fonte: 'SINAPI', descricao: 'Pintura látex acrílica', unidade: 'm2', quantidade: 200, custoUnitario: 25, tipoItem: 'SERVICO_OBRA' },
      ],
    });

    expect(sim.itensCalculados[0].bdiAplicadoPercentual).toBe(22.23);
    expect(sim.itensCalculados[1].bdiAplicadoPercentual).toBeLessThan(17);
    expect(sim.curvaAbc[0].classeAbc).toBe('A');
    expect(sim.termometro.zonaRisco).toBe('GARANTIA_ADICIONAL_85');
    expect(sim.termometro.garantiaAdicionalExigida).toBe(12500);
  });

  test('gera arquivo .xlsx com fórmulas nativas do Excel sem erro', async () => {
    const buffer = await gerarPlanilhaEngenhariaXlsx({
      nomeObra: 'Reforma Escola Municipal',
      tipoLicitacao: 'PUBLICA_14133',
      regimeTributario: 'LUCRO_PRESUMIDO',
      bdiObra: {
        tipoObra: 'EDIFICIOS',
        administracaoCentral: 4.0,
        seguroGarantia: 0.8,
        risco: 1.27,
        despesasFinanceiras: 1.23,
        lucro: 7.4,
        iss: 2.0,
        pis: 0.65,
        cofins: 3.0,
      },
      itens: [
        { item: '1.1', descricao: 'Alvenaria de vedação', unidade: 'm2', quantidade: 150, custoUnitario: 85.4 },
      ],
    });
    expect(buffer.length).toBeGreaterThan(3000);
    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');
  });

  test('importa planilha .xlsx gerada e detecta itens, fontes e valores', async () => {
    const buffer = await gerarPlanilhaEngenhariaXlsx({
      nomeObra: 'Obra Importada Teste',
      tipoLicitacao: 'PUBLICA_14133',
      regimeTributario: 'LUCRO_PRESUMIDO',
      bdiObra: { tipoObra: 'EDIFICIOS', administracaoCentral: 4.0, seguroGarantia: 0.8, risco: 1.27, despesasFinanceiras: 1.23, lucro: 7.4, iss: 2.0, pis: 0.65, cofins: 3.0 },
      itens: [
        { item: '1.1', codigo: '92777', fonte: 'SINAPI', descricao: 'Concreto estrutural FCK 25MPa', unidade: 'm3', quantidade: 12.5, custoUnitario: 420.5 },
        { item: '2.1', codigo: 'EQ-01', fonte: 'PROPRIO', descricao: 'Fornecimento de equipamento grupo gerador 100kVA', unidade: 'un', quantidade: 1, custoUnitario: 55000 },
      ],
    });
    const imp = await importarPlanilhaEngenhariaXlsx(buffer);
    expect(imp.abaUtilizada).toBe('Planilha Orçamentária');
    expect(imp.itens.length).toBe(2);
    expect(imp.itens[0].fonte).toBe('SINAPI');
    expect(imp.itens[0].quantidade).toBe(12.5);
    expect(imp.itens[1].tipoItem).toBe('FORNECIMENTO_EQUIPAMENTO');
  });

  test('gera cronograma físico-financeiro Curva S fechando 100% e R$ exatos sem erro de centavos', () => {
    const cron = gerarCronogramaFisicoFinanceiro({
      custoDiretoTotal: 81814.37,
      precoTotalComBdi: 100000.00,
      prazoMeses: 6,
      perfil: 'CURVA_S',
      prazoRecebimentoDias: 30,
      retencaoContratualPercentual: 5,
    });
    const somaPct = cron.parcelas.reduce((s, p) => s + p.percentualMes, 0);
    const somaFat = cron.parcelas.reduce((s, p) => s + p.faturamentoPrevistoMes, 0);
    expect(Math.round(somaPct * 100) / 100).toBe(100);
    expect(Math.round(somaFat * 100) / 100).toBe(100000);
    expect(cron.exposicaoMaximaCaixa).toBeGreaterThan(0);
  });

  test('valida CAT/CAO com somatório e detecta ilegalidades do Art. 67 (< 4% relevância e > 50% quantitativo)', () => {
    const res = validarAcervoTecnico({
      valorEstimadoObra: 1000000,
      permitirSomatorio: true,
      acervos: [
        { tipo: 'CAO_EMPRESA', numeroRegistro: 'CAO-101', responsavelOuEmpresa: 'Construtora A', servico: 'Estrutura de concreto armado', unidade: 'm3', quantidadeAtestada: 120 },
        { tipo: 'CAT_PROFISSIONAL', numeroRegistro: 'CAT-202', responsavelOuEmpresa: 'Eng. João', servico: 'Estrutura de concreto armado', unidade: 'm3', quantidadeAtestada: 90 },
      ],
      exigencias: [
        { servico: 'Estrutura de concreto armado', unidade: 'm3', quantidadeTotalObra: 400, quantidadeExigida: 200, valorParcelaObra: 300000 },
        { servico: 'Pintura decorativa epóxi', unidade: 'm2', quantidadeTotalObra: 100, quantidadeExigida: 70, valorParcelaObra: 20000 },
      ],
    });

    expect(res.parcelas[0].atende).toBe(true);
    expect(res.parcelas[0].quantidadeAtendida).toBe(210);
    expect(res.parcelas[0].ilegalidadeArt67Relevancia4).toBe(false);
    expect(res.parcelas[0].ilegalidadeArt67Quantitativo50).toBe(false);

    // 20.000 / 1.000.000 = 2% (< 4%) e 70 / 100 = 70% (> 50%)
    expect(res.parcelas[1].atende).toBe(false);
    expect(res.parcelas[1].ilegalidadeArt67Relevancia4).toBe(true);
    expect(res.parcelas[1].ilegalidadeArt67Quantitativo50).toBe(true);
    expect(res.statusGeral).toBe('INABILITACAO_RISCO');
  });

  test('controla medições, trava de 25% sem compensação de supressões e reajuste anual', () => {
    const pos = calcularPosObraEngenharia({
      valorContratoInicial: 1000000,
      tipoIntervencao: 'OBRA_NOVA',
      dataBaseOrcamento: '2025-10-01',
      dataReferenciaAtual: '2026-11-30',
      indiceReajustePercentual: 5.0,
      retencaoContratualPercentual: 0,
      aditivos: [
        { descricao: 'Fundação adicional', tipo: 'ACRESCIMO', valor: 260000 },
        { descricao: 'Supressão piso', tipo: 'SUPRESSAO', valor: 50000 },
      ],
      medicoes: [
        { numero: 1, dataMedicao: '2026-10-30', valorMedidoBruto: 400000 },
      ],
    });

    // 260k > 25% de 1M (250k) mesmo havendo 50k de supressão (TCU veda compensação)
    expect(pos.excedeLimiteAditivo).toBe(true);
    expect(pos.valorContratoAtualizado).toBe(1210000);
    expect(pos.saldoContratualRestante).toBe(810000);
    expect(pos.direitoReajusteAnual).toBe(true);
    expect(pos.valorReajusteEstimadoSobreSaldo).toBe(40500);
  });

  test('simula planilha completa (Módulos 1-6) por nº de funcionários, estratégia 3 descontos e gera .xlsx', async () => {
    const input = {
      segmento: 'SERVICOS_MAO_DE_OBRA' as const,
      modoArredondamento: 'TRUNC' as const,
      orgao: 'Prefeitura Teste',
      numeroEdital: 'PE 10/2026',
      objeto: 'Serviços contínuos de limpeza e conservação predial',
      empresaNome: 'ServClean Ltda',
      empresaCnpj: '12.345.678/0001-90',
      valorMaximoEdital: 650000,
      prazoMeses: 12,
      postos: [
        {
          cargo: 'Servente de Limpeza',
          cbo: '5143-20',
          quantidadeFuncionarios: 8,
          escala: '44h semanais',
          salarioBase: 1650,
          adicionalInsalubridadePct: 20,
          valeTransporteDia: 10,
          valeAlimentacaoDia: 26,
          uniformesEpisMes: 65,
          materiaisEquipamentosMes: 180,
        },
      ],
      citl: {
        administracaoCentralPct: 4.5,
        lucroDesejadoPct: 6.0,
        lucroMinimoPct: 3.0,
        issPct: 5.0,
        pisPct: 0.65,
        cofinsPct: 3.0,
        desonerado: false,
      },
    };
    const sim = simularPlanilhaUniversal(input);
    expect(sim.totalFuncionarios).toBe(8);
    expect(sim.postosCalculados[0].modulo1Remuneracao).toBeGreaterThan(1900);
    expect(sim.estrategiaLances.valorLimiteWalkAway).toBeLessThan(650000);
    const xlsx = await gerarPlanilhaUniversalXlsx(input);
    expect(xlsx.subarray(0, 2).toString('utf8')).toBe('PK');
  });
});