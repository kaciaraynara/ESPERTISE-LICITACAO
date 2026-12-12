import { evaluateNoticeViability } from './cnae-compatibility.service';

describe('Golden Classification Suite — 5 Ramos Universais (CNAE)', () => {
  const futuro = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
  const docsOk = {
    carregado: true,
    documentosCofre: 6,
    certidoesValidas: 6,
    certidoesPendentes: 0,
  };

  test('Vestuário (4781-4/00): pontua alto em uniformes/aventais e derruba software, café e poltronas', () => {
    const perfil = {
      cnaePrincipal: '4781-4/00 - Comércio varejista de artigos do vestuário e acessórios',
      cnaesSecundarios: ['1412-6/01 - Confecção de peças do vestuário'],
      palavrasChave: ['uniforme', 'vestuário', 'avental'],
      uf: 'SP',
      porte: 'ME/EPP',
    };

    const okUniforme = evaluateNoticeViability(
      { object: 'Aquisição de uniformes escolares, camisetas e aventais em algodão', uf: 'SP', estimatedValue: 43760, closingAt: futuro },
      perfil,
      docsOk,
    );
    const falsoSoftware = evaluateNoticeViability(
      { object: 'Contratação de licença de software ERP e suporte técnico de informática', uf: 'SP', estimatedValue: 43760, closingAt: futuro },
      perfil,
      docsOk,
    );
    const falsoCafe = evaluateNoticeViability(
      { object: 'Aquisição de café torrado e moído com moagem uniforme para copa', uf: 'SP', estimatedValue: 43760, closingAt: futuro },
      perfil,
      docsOk,
    );
    const falsoMoveis = evaluateNoticeViability(
      { object: 'Aquisição de poltronas giratórias, mesas e mobiliário escolar', uf: 'SP', estimatedValue: 43760, closingAt: futuro },
      perfil,
      docsOk,
    );

    expect(okUniforme.pontuacao).toBeGreaterThanOrEqual(70);
    expect(okUniforme.pontuacao).toBeGreaterThan(falsoSoftware.pontuacao);
    expect(okUniforme.pontuacao).toBeGreaterThan(falsoCafe.pontuacao);
    expect(okUniforme.pontuacao).toBeGreaterThan(falsoMoveis.pontuacao);
  });

  test('Software/TI (6201-5/01): pontua alto em sistemas/nuvem e derruba medicamentos e obras civis', () => {
    const perfil = {
      cnaePrincipal: '6201-5/01 - Desenvolvimento de programas de computador sob encomenda',
      cnaesSecundarios: [],
      palavrasChave: ['software', 'sistema', 'cloud'],
      uf: 'SP',
      porte: 'EPP',
    };

    const okTi = evaluateNoticeViability(
      { object: 'Contratação de licença de software em nuvem e sustentação de sistemas', uf: 'SP', estimatedValue: 120000, closingAt: futuro },
      perfil,
      docsOk,
    );
    const falsoMed = evaluateNoticeViability(
      { object: 'Aquisição de medicamentos antibióticos e insumos hospitalares', uf: 'SP', estimatedValue: 120000, closingAt: futuro },
      perfil,
      docsOk,
    );
    const falsoObra = evaluateNoticeViability(
      { object: 'Execução de obra de pavimentação asfáltica e drenagem pluvial', uf: 'SP', estimatedValue: 120000, closingAt: futuro },
      perfil,
      docsOk,
    );

    expect(okTi.pontuacao).toBeGreaterThan(falsoMed.pontuacao);
    expect(okTi.pontuacao).toBeGreaterThan(falsoObra.pontuacao);
  });

  test('Alimentação (4639-7/01): pontua alto em gêneros alimentícios e derruba software', () => {
    const perfil = {
      cnaePrincipal: '4639-7/01 - Comércio atacadista de produtos alimentícios em geral',
      cnaesSecundarios: [],
      palavrasChave: ['alimentos', 'merenda', 'gêneros alimentícios'],
      uf: 'CE',
      porte: 'EPP',
    };

    const okAlim = evaluateNoticeViability(
      { object: 'Aquisição de gêneros alimentícios para merenda escolar (arroz, feijão e café)', uf: 'CE', estimatedValue: 90000, closingAt: futuro },
      perfil,
      docsOk,
    );
    const falsoTi = evaluateNoticeViability(
      { object: 'Licenciamento de software de gestão tributária municipal', uf: 'CE', estimatedValue: 90000, closingAt: futuro },
      perfil,
      docsOk,
    );

    expect(okAlim.pontuacao).toBeGreaterThan(falsoTi.pontuacao);
  });

  test('Engenharia/Obras (4120-4/00): pontua alto em reforma/construção e derruba medicamentos', () => {
    const perfil = {
      cnaePrincipal: '4120-4/00 - Construção de edifícios',
      cnaesSecundarios: ['4211-1/01 - Construção de rodovias e ferrovias'],
      palavrasChave: ['obra', 'reforma', 'construção', 'engenharia'],
      uf: 'SP',
      porte: 'DEMAIS',
    };

    const okObra = evaluateNoticeViability(
      { object: 'Contratação de empresa de engenharia para reforma e ampliação de unidade escolar', uf: 'SP', estimatedValue: 450000, closingAt: futuro },
      perfil,
      docsOk,
    );
    const falsoMed = evaluateNoticeViability(
      { object: 'Registro de preços para fornecimento de medicamentos da atenção básica', uf: 'SP', estimatedValue: 450000, closingAt: futuro },
      perfil,
      docsOk,
    );

    expect(okObra.pontuacao).toBeGreaterThan(falsoMed.pontuacao);
  });

  test('Medicamentos/Saúde (4644-3/01): pontua alto em fármacos e derruba obras civis', () => {
    const perfil = {
      cnaePrincipal: '4644-3/01 - Comércio atacadista de medicamentos e drogas de uso humano',
      cnaesSecundarios: [],
      palavrasChave: ['medicamentos', 'fármacos', 'hospitalar'],
      uf: 'MG',
      porte: 'DEMAIS',
    };

    const okMed = evaluateNoticeViability(
      { object: 'Aquisição de medicamentos básicos e insumos farmacêuticos para farmácia municipal', uf: 'MG', estimatedValue: 200000, closingAt: futuro },
      perfil,
      docsOk,
    );
    const falsoObra = evaluateNoticeViability(
      { object: 'Execução de obra civil de pavimentação em paralelepípedo', uf: 'MG', estimatedValue: 200000, closingAt: futuro },
      perfil,
      docsOk,
    );

    expect(okMed.pontuacao).toBeGreaterThan(falsoObra.pontuacao);
  });
});
