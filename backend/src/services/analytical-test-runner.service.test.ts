import { AnalyticalTestRunnerService } from './analytical-test-runner.service';

describe('AnalyticalTestRunnerService', () => {
  it('detecta criticidade quando atestado técnico exige mais de 50% e PL supera 10%', () => {
    const texto = `
      EDITAL DE PREGÃO ELETRÔNICO Nº 010/2026.
      1. OBJETO: Contratação de licenciamento de software de gestão pública.
      8.1. A licitante deverá apresentar atestado de capacidade técnica comprovando execução mínima de 70% do quantitativo licitado.
      8.2. Exige-se comprovação de patrimônio líquido mínimo de 15% do valor estimado da contratação.
      12.1. O contrato terá vigência de 12 meses, sem previsão de cláusula de reajuste.
    ` + ' '.repeat(300);

    const report = AnalyticalTestRunnerService.runFullSuite({
      noticeId: 'notice-test-1',
      textoIntegral: texto,
      noticeMeta: { object: 'Licenciamento de software de gestão pública' },
      activeCompany: {
        razaoSocial: 'Digital Day Software Ltda',
        cnaePrincipal: '6201-5/01',
        palavrasChave: ['software', 'gestão'],
      },
    });

    expect(report.resumoContagem.critico).toBeGreaterThanOrEqual(2);
    expect(report.testes.find((t) => t.testId === 'HAB-TEC-50')?.status).toBe('CRITICO');
    expect(report.testes.find((t) => t.testId === 'HAB-ECON-10')?.status).toBe('CRITICO');
    expect(report.testes.find((t) => t.testId === 'EMP-CNAE-01')?.status).toBe('CONFORME');
    expect(report.scoreRiscoGlobal).toBeGreaterThan(50);
  });

  it('retorna INCONCLUSIVO quando o texto do edital está vazio', () => {
    const report = AnalyticalTestRunnerService.runFullSuite({
      noticeId: 'notice-empty',
      textoIntegral: '',
    });

    expect(report.resumoContagem.inconclusivo).toBe(1);
    expect(report.testes[0].status).toBe('INCONCLUSIVO');
  });
});
