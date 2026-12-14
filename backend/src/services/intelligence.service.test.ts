import { buildHistoricoVitoriasResumo, calcularScoreConcorrencia } from './intelligence.service';

describe('intelligence.service - Score de Concorrencia e Historico Real', () => {
  it('agrupa orgaos ganhos e identifica a ultima vitoria mais recente', () => {
    const res = buildHistoricoVitoriasResumo([
      { data: '2025-02-10', orgao: 'Prefeitura de Ipu', objeto: 'Aquisição de material de expediente', valor: 15000 },
      { data: '2026-01-20', orgao: 'Prefeitura de Sobral', objeto: 'Fornecimento de papel A4 e suprimentos', valor: 42000 },
      { data: '2025-11-05', orgao: 'Prefeitura de Ipu', objeto: 'Suprimentos de informática', valor: 18000 },
    ]);
    expect(res.ultimaVitoria?.orgao).toBe('Prefeitura de Sobral');
    expect(res.ultimaVitoria?.data).toBe('2026-01-20');
    expect(res.orgaosGanhos[0].orgao).toBe('Prefeitura de Ipu');
    expect(res.orgaosGanhos[0].totalVitorias).toBe(2);
    expect(res.orgaosGanhos[0].valorTotal).toBe(33000);
    expect(res.historicoVitorias).toHaveLength(3);
  });

  it('calcula score ponderado 0..100 com os 5 criterios reais', () => {
    const direto = calcularScoreConcorrencia({
      objetoEdital: 'Desenvolvimento de software e sistemas web',
      cnaeTipo: 'PRINCIPAL_EXATO',
      ufEdital: 'CE',
      ufEmpresa: 'CE',
      municipioEdital: 'Ipu',
      municipioEmpresa: 'Ipu',
      totalVitorias: 6,
      ultimaVitoria: {
        data: new Date().toISOString().slice(0, 10),
        orgao: 'Prefeitura de Ipu',
        objeto: 'Desenvolvimento de software de gestão pública e sistemas',
        valor: 120000,
      },
      historicoVitorias: [
        { data: '2026-10-01', orgao: 'Prefeitura de Ipu', objeto: 'Desenvolvimento de software e sistemas', valor: 120000 },
      ],
    });
    expect(direto.scoreConcorrencia).toBeGreaterThanOrEqual(80);
    expect(direto.nivelConcorrencia).toBe('MUITO_ALTO');
    expect(direto.perfilCompetitivo).toBe('CONCORRENTE_DIRETO');

    const entrante = calcularScoreConcorrencia({
      objetoEdital: 'Desenvolvimento de software',
      cnaeTipo: 'SECUNDARIO_EXATO',
      ufEdital: 'CE',
      ufEmpresa: 'SP',
      totalVitorias: 0,
    });
    expect(entrante.perfilCompetitivo).toBe('NOVO_ENTRANTE');
    expect(entrante.criteriosScore.historicoVitorias).toBe(0);
  });
});