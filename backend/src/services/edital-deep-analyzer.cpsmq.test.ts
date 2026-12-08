import { EditalDeepAnalyzerService } from './edital-deep-analyzer.service';

describe('EditalDeepAnalyzerService - Leitura Executiva Completa (Caso CPSMQ)', () => {
  it('extrai valor global, divisao orcamentaria, volumes, equipe presencial, vedacao a subcontratacao, PI e fluxo de recebimento/pagamento sem frases genericas', () => {
    const textoCpsmq = `
=== ARQUIVO: Edital_DP2026_020-CPSMQ.pdf | PAGINA 1 ===
1. DO OBJETO
1.1. CONTRATACAO DE PRESTACAO DE SERVICOS DE GESTAO DE INFORMACAO DE PRONTUARIO DE PACIENTES DA POLICLINICA - QUIXADA E DO CEO REGIONAL - QUIXERAMOBIM.
1.3. ESPECIFICACAO DO OBJETO:
PRONTUARIO PACIENTE CEO: Média Mensal de prontuários: 1.000 prontuários Média Mensal de páginas: 10.000 páginas
PRONTUARIO PACIENTE POLICLINICA: Média Mensal de prontuários: 2.500 prontuários Média Mensal de páginas: 25.000 páginas.
1.4. REQUISITOS DA MAO DE OBRA: Os serviços deverão ser executados na policlínica Dr. Francisco Carlos Cavalcante Roque - Quixadá e no Centro de Especialidade Odontológicas - CEO Dr. José Felício Filho - Quixeramobim, por no mínimo de (02) dois profissionais qualificados da contratada, todos presentes diariamente na unidade de saúde.
2. DA PESQUISA DE PRECO
2.1. Valor de Referência no montante de R$ R$ 122.940,00 (cento e vinte e dois mil, novecentos e quarenta reais).
=== ARQUIVO: Edital_DP2026_020-CPSMQ.pdf | PAGINA 5 ===
5.1.1. O prazo de execução dos serviços é de 12 meses.
5.1.2.1. Mediante termo, os serviços serão recebidos PROVISORIAMENTE em até 10 (dezs) dias úteis da prestação do serviço.
5.1.2.2. DEFINITIVAMENTE, mediante termo, em até 15 (QUINZE) dias úteis da emissão do Termo de Recebimento Provisório.
=== ARQUIVO: Edital_DP2026_020-CPSMQ.pdf | PAGINA 7 ===
7.1.10. Ceder os direitos de propriedade intelectual e direitos autorais sobre os diversos artefatos e produtos produzidos ao longo do contrato, incluindo relatórios e documentação técnica à Administração;
7.1.15. Manter identificados todos os materiais e equipamentos de sua propriedade, de forma a não serem confundidos com similares de propriedade da CONTRATANTE;
7.1.23. Fornecer à sua equipe técnica todos os materiais necessários para a prestação dos serviços;
8. DA SUBCONTRATACAO
8.1. Não será admitida a subcontratação do objeto licitatório.
=== ARQUIVO: Edital_DP2026_020-CPSMQ.pdf | PAGINA 9 ===
11.1. O pagamento dos serviços será efetuado em até 30 (trinta) dias após apresentação da(s) Nota(s) Fiscal(is) atestada(s) pela Administração.
12.2.2. Multa de 0,33% por dia de atraso até o limite de 9,9%;
12.2.4. Multa de 5% sobre o valor total do contrato;
12.2.5. Multa de 15% em caso de recusa injustificada;
12.2.6. Multa de 20% pela inexecução total do contrato.
=== ARQUIVO: Edital_DP2026_020-CPSMQ.pdf | PAGINA 12 ===
14.1. Gerenciamento da Policlínica, no(s) elemento(s) de despesa(s): 33904015, R$ 74.160,00; Gerenciamento de Centro de Especialidades Odontológicas - CEO, no(s) elemento(s) de despesa(s): 33904015, R$ 48.780,00;
`;

    const ficha = EditalDeepAnalyzerService.analisarTextoIntegral(
      {
        id: 'cpsmq-1',
        buyerName: 'Consórcio Público de Saúde da Microrregião de Quixadá - CPSMQ',
        object: 'Gestão de informação de prontuário de pacientes',
        modality: 'Dispensa Eletrônica',
        estimatedValue: null,
      },
      [textoCpsmq],
      [],
      { emAndamento: false },
    );

    expect(ficha.secoes.objetoContratacao.valorGlobalEstimado).toBe(122940);
    expect(ficha.explicacaoProfessor.bloco1ObjetoPratico.resumoDidatico).toContain('122.940,00');
    expect(ficha.explicacaoProfessor.bloco1ObjetoPratico.resumoDidatico).toContain('10.245,00/mês');
    expect(ficha.explicacaoProfessor.bloco1ObjetoPratico.resumoDidatico).toContain('74.160,00');
    expect(ficha.explicacaoProfessor.bloco1ObjetoPratico.resumoDidatico).toContain('48.780,00');
    expect(ficha.explicacaoProfessor.bloco1ObjetoPratico.resumoDidatico).toContain('1.000 prontuários');
    expect(ficha.explicacaoProfessor.bloco1ObjetoPratico.resumoDidatico).toContain('25.000 páginas');
    expect(ficha.explicacaoProfessor.bloco2DisputaEPrazos.resumoDidatico).not.toContain('Consultar edital');
    expect(ficha.explicacaoProfessor.bloco4GarantiasECustosOcultos.resumoDidatico).toContain('Mão de obra presencial obrigatória');
    expect(ficha.explicacaoProfessor.bloco4GarantiasECustosOcultos.resumoDidatico).toContain('Subcontratação proibida');
    expect(ficha.explicacaoProfessor.bloco4GarantiasECustosOcultos.resumoDidatico).toContain('Equipamentos e insumos por sua conta');
    expect(ficha.explicacaoProfessor.bloco5EntregaPagamentoVigenciaPenalidades.resumoDidatico).toContain('10 dias úteis');
    expect(ficha.explicacaoProfessor.bloco5EntregaPagamentoVigenciaPenalidades.resumoDidatico).toContain('15 dias úteis');
    expect(ficha.explicacaoProfessor.bloco5EntregaPagamentoVigenciaPenalidades.resumoDidatico).toContain('30 dias após o atesto');
    expect(ficha.explicacaoProfessor.bloco5EntregaPagamentoVigenciaPenalidades.resumoDidatico).toContain('0,33%');
    expect(ficha.explicacaoProfessor.bloco7PontosCriticosEFormalismo.resumoDidatico).toContain('Propriedade Intelectual');
    expect(ficha.explicacaoProfessor.bloco7PontosCriticosEFormalismo.resumoDidatico).toContain('SaaS');
  });
});