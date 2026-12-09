import { EditalDeepAnalyzerService } from './edital-deep-analyzer.service';

describe('EditalDeepAnalyzerService - Auditoria Investigativa Universal (Todos os CNAEs)', () => {
  it('detecta conselho incompativel, CNAE restritivo, mestrado, cartorio, sede local, cumulacao capital+PL, Lei 8.666, escopo aberto, anexo faltante e ciclo longo de caixa', () => {
    const texto = `
[Página 1 de Edital.pdf]
PREGÃO ELETRÔNICO Nº 014/2026. Lei Federal nº 14.133, de 1º de abril de 2021.
OBJETO: Contratação de Solução Integrada de Gestão em Saúde, incluindo softwares, locação de equipamentos e fornecimento de materiais.

[Página 5 de Edital.pdf]
ANEXO I - TERMO DE REFERÊNCIA
ANEXO II - MINUTA DO CONTRATO
3.8.1. A documentação deverá atender ao modelo do ANEXO IX deste instrumento convocatório.
4.1.1. A empresa deve possuir o CNAE 6201501 sob pena de inabilitação caso o CNAE não seja idêntico.
4.2.1. Exigência de sede ou filial no município na data da sessão pública.
4.3.1.1. Registro ou inscrição da empresa licitante no Conselho Regional de Administração (CRA) vigente, com firma reconhecida em cartório na declaração.
4.3.2.1. Comprovação de profissional com título de Mestre na área da saúde e experiência mínima de 2 anos.
4.4.1. Comprovação simultânea de capital social mínimo de 10% e patrimônio líquido mínimo de 10% do valor estimado.

[Página 28 de Edital.pdf]
5.1. Fica vedada a subcontratação do objeto deste certame.
6.2. A contratada deverá executar o cabeamento estruturado e passagem de cabos em todas as unidades básicas.

[Página 52 de Edital.pdf]
9.1.1. Recebimento provisoriamente em até 10 (dez) dias úteis.
9.2.1. Recebimento definitivamente em até 15 (quinze) dias úteis.
9.3.1. O pagamento será efetuado em até 30 (trinta) dias úteis após o atesto da Nota Fiscal.

[Página 62 de Edital.pdf]
5.1. A CONTRATADA poderá subcontratar parcialmente serviços acessórios até o limite de 30% do objeto.

[Página 72 de Edital.pdf]
A vedação de consórcios fundamenta-se na Lei Federal nº 8.666/93 aplicável ao presente certame.
`;

    const ficha = EditalDeepAnalyzerService.analisarTextoIntegral(
      {
        id: 'teste-universal-1',
        buyerName: 'Prefeitura Teste/CE',
        object: 'Solução Integrada de Gestão em Saúde (softwares e fornecimento de equipamentos)',
        modality: 'Pregão Eletrônico',
        estimatedValue: null,
      },
      [texto],
      [],
      { emAndamento: false },
    );

    const idsVicios = ficha.auditoria.apontamentos.map((v) => v.id);
    expect(idsVicios).toContain('vicio-cra-incompativel-objeto');
    expect(idsVicios).toContain('vicio-cnae-restritivo');
    expect(idsVicios).toContain('vicio-restricao-geografica-sede');
    expect(idsVicios).toContain('vicio-titulacao-academica-excessiva');
    expect(idsVicios).toContain('vicio-firma-reconhecida-cartorio');
    expect(idsVicios).toContain('vicio-capital-patrimonio-cumulativos');
    expect(idsVicios).toContain('vicio-lei-8666-revogada');
    expect(idsVicios).toContain('vicio-escopo-aberto-sem-quantitativo');
    expect(idsVicios).toContain('vicio-contradicao-subcontratacao');
    expect(idsVicios).toContain('vicio-anexo-ausente-referenciado');

    expect(ficha.explicacaoProfessor.bloco5EntregaPagamentoVigenciaPenalidades.resumoDidatico).toContain('30 dias úteis');
    expect(ficha.pontosDeAtencaoERiscos.some((p) => p.titulo.includes('Ciclo Longo de Caixa'))).toBe(true);
  });
});