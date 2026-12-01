import { auditEditalNullities, VicioEspecialista } from './nullity-auditor.service';

export type AnalyticalStatus = 'CONFORME' | 'ALERTA' | 'CRITICO' | 'INCONCLUSIVO';

export interface AnalyticalTestResult {
  testId: string;
  eixo: 'HABILITACAO' | 'NULIDADES_E_VICIOS' | 'PRAZOS_E_RITO' | 'RISCO_FINANCEIRO' | 'ADERENCIA_EMPRESA';
  nomeTeste: string;
  status: AnalyticalStatus;
  tipoEpistemico: 'Fato da fonte' | 'Cálculo reproduzível' | 'Indício' | 'Hipótese';
  fundamentoLegal: string;
  evidenciaLiteral: string;
  referenciaDocumento: string;
  diagnostico: string;
  acaoRecomendada: string;
}

export interface AnalyticalSuiteReport {
  noticeId: string;
  executadoEm: string;
  scoreRiscoGlobal: number; // 0 a 100 (quanto maior, maior o risco jurídico/operacional)
  resumoContagem: {
    conforme: number;
    alerta: number;
    critico: number;
    inconclusivo: number;
  };
  testes: AnalyticalTestResult[];
  viciosDetectados: VicioEspecialista[];
}

export interface AnalyticalInput {
  noticeId: string;
  textoIntegral: string;
  noticeMeta?: {
    object?: string | null;
    modality?: string | null;
    judgmentCriterion?: string | null;
    estimatedValue?: number | string | null;
    openingAt?: Date | string | null;
    publishedAt?: Date | string | null;
  };
  activeCompany?: {
    razaoSocial?: string | null;
    cnpj?: string | null;
    cnaePrincipal?: string | null;
    palavrasChave?: string[] | null;
  } | null;
}

export class AnalyticalTestRunnerService {
  static runFullSuite(input: AnalyticalInput): AnalyticalSuiteReport {
    const testes: AnalyticalTestResult[] = [];
    const texto = String(input.textoIntegral || '').trim();
    const vicios = texto ? auditEditalNullities(texto) : [];

    // TESTE 1: Integridade e Suficiência Documental
    if (!texto || texto.length < 400) {
      testes.push({
        testId: 'DOC-01',
        eixo: 'PRAZOS_E_RITO',
        nomeTeste: 'Integridade do Texto Extraído do Edital/TR',
        status: 'INCONCLUSIVO',
        tipoEpistemico: 'Fato da fonte',
        fundamentoLegal: 'Art. 25 e Art. 54, Lei nº 14.133/2021',
        evidenciaLiteral: texto ? texto.slice(0, 220) : 'Nenhum texto extraído dos anexos oficiais.',
        referenciaDocumento: 'Base documental do certame',
        diagnostico: 'O texto extraído está vazio ou incompleto para auditoria integral das cláusulas.',
        acaoRecomendada: 'Baixar e anexar o PDF integral do Edital e Termo de Referência antes de precificar.',
      });
    } else {
      testes.push({
        testId: 'DOC-01',
        eixo: 'PRAZOS_E_RITO',
        nomeTeste: 'Integridade do Texto Extraído do Edital/TR',
        status: 'CONFORME',
        tipoEpistemico: 'Fato da fonte',
        fundamentoLegal: 'Art. 25, Lei nº 14.133/2021',
        evidenciaLiteral: `Texto integral processado com ${texto.length.toLocaleString('pt-BR')} caracteres.`,
        referenciaDocumento: 'Instrumento convocatório extraído',
        diagnostico: 'Base textual suficiente para verificação sistemática das cláusulas.',
        acaoRecomendada: 'Prosseguir com a revisão dos apontamentos específicos abaixo.',
      });
    }

    // TESTE 2: Auditoria Determinística de Vícios e Nulidades
    if (vicios.length > 0) {
      for (const vicio of vicios) {
        testes.push({
          testId: `VIC-${vicio.id.toUpperCase()}`,
          eixo: 'NULIDADES_E_VICIOS',
          nomeTeste: vicio.titulo,
          status: vicio.gravidade === 'ALTO' ? 'CRITICO' : 'ALERTA',
          tipoEpistemico: 'Indício',
          fundamentoLegal: vicio.fundamentoLegal || 'Lei nº 14.133/2021 e Jurisprudência do TCU',
          evidenciaLiteral: vicio.trechoLiteral || vicio.explicacaoSimples,
          referenciaDocumento: `${vicio.arquivoOrigem || 'Edital'} • Pág. ${vicio.pagina || 1}${vicio.clausula ? ` (${vicio.clausula})` : ''}`,
          diagnostico: vicio.explicacaoSimples,
          acaoRecomendada: vicio.acaoRecomendada,
        });
      }
    } else if (texto.length >= 400) {
      testes.push({
        testId: 'VIC-00',
        eixo: 'NULIDADES_E_VICIOS',
        nomeTeste: 'Varredura de Cláusulas Restritivas Típicas (Marca, ISO, Amostra, POC)',
        status: 'CONFORME',
        tipoEpistemico: 'Fato da fonte',
        fundamentoLegal: 'Arts. 9º, 41 e 67, Lei nº 14.133/2021',
        evidenciaLiteral: 'Nenhuma expressão restritiva padrão detectada na varredura léxica.',
        referenciaDocumento: 'Texto integral analisado',
        diagnostico: 'Não foram localizados vícios clássicos de direcionamento ou restrição prévia.',
        acaoRecomendada: 'Validar especificações técnicas do Termo de Referência.',
      });
    }

    // TESTE 3: Qualificação Técnica e Teto de 50% (Art. 67, § 1º e § 2º)
    const quantitativoMatch = texto.match(
      /(?:atestado|comprova[çc][ãa]o)[^.]{0,160}?(?:m[íi]nimo\s+de\s+)?(\d{2,3})\s*%/i,
    );
    if (quantitativoMatch) {
      const pct = Number(quantitativoMatch[1]);
      const excedeTeto = pct > 50;
      testes.push({
        testId: 'HAB-TEC-50',
        eixo: 'HABILITACAO',
        nomeTeste: 'Limite Legal de Quantitativo Mínimo em Atestado Técnico (50%)',
        status: excedeTeto ? 'CRITICO' : 'CONFORME',
        tipoEpistemico: 'Fato da fonte',
        fundamentoLegal: 'Art. 67, § 2º, Lei nº 14.133/2021',
        evidenciaLiteral: quantitativoMatch[0].trim(),
        referenciaDocumento: 'Seção de Habilitação Técnica',
        diagnostico: excedeTeto
          ? `O edital exige comprovação de ${pct}%, ultrapassando o teto legal de 50% das parcelas de maior relevância.`
          : `Percentual exigido (${pct}%) dentro do limite legal de até 50%.`,
        acaoRecomendada: excedeTeto
          ? 'Impugnar o subitem para adequação ao limite máximo de 50% previsto no Art. 67, § 2º.'
          : 'Separar atestados compatíveis com o percentual exigido.',
      });
    }

    // TESTE 4: Qualificação Econômico-Financeira e Limite de PL/Capital Social (Art. 69, § 4º)
    const plMatch = texto.match(
      /(?:patrim[ôo]nio\s+l[íi]quido|capital\s+social)[^.]{0,140}?(\d{1,2})\s*%/i,
    );
    if (plMatch) {
      const pctPl = Number(plMatch[1]);
      const ilegal = pctPl > 10;
      testes.push({
        testId: 'HAB-ECON-10',
        eixo: 'HABILITACAO',
        nomeTeste: 'Limite de Capital Social ou Patrimônio Líquido Mínimo (10%)',
        status: ilegal ? 'CRITICO' : 'CONFORME',
        tipoEpistemico: 'Fato da fonte',
        fundamentoLegal: 'Art. 69, § 4º, Lei nº 14.133/2021',
        evidenciaLiteral: plMatch[0].trim(),
        referenciaDocumento: 'Seção de Qualificação Econômico-Financeira',
        diagnostico: ilegal
          ? `Exigência de ${pctPl}% supera o teto legal de 10% do valor estimado da contratação.`
          : `Exigência de ${pctPl}% respeita o limite máximo de 10% do valor estimado.`,
        acaoRecomendada: ilegal
          ? 'Protocolar impugnação para redução ao teto de 10% (Art. 69, § 4º).'
          : 'Conferir balanço patrimonial e índices contábeis exigidos.',
      });
    }

    // TESTE 5: Risco Financeiro — Reajuste / Repactuação e Prazo de Pagamento
    const temReajuste = /(?:reajuste|repactua[çc][ãa]o|ipca|igp-m|inpc)/i.test(texto);
    if (texto.length >= 400) {
      testes.push({
        testId: 'FIN-REAJ-01',
        eixo: 'RISCO_FINANCEIRO',
        nomeTeste: 'Previsão de Cláusula de Reajuste ou Repactuação',
        status: temReajuste ? 'CONFORME' : 'ALERTA',
        tipoEpistemico: 'Fato da fonte',
        fundamentoLegal: 'Art. 25, § 7º e Art. 92, V, Lei nº 14.133/2021',
        evidenciaLiteral: temReajuste
          ? (texto.match(/[^.]{0,100}(?:reajuste|repactua[çc][ãa]o|ipca|inpc)[^.]{0,100}\./i)?.[0] ||
            'Cláusula de reajuste localizada no instrumento.')
          : 'Não foi identificada referência expressa a índice de reajuste/repactuação no texto extraído.',
        referenciaDocumento: 'Minuta de Contrato / Edital',
        diagnostico: temReajuste
          ? 'O instrumento prevê critério de manutenção do equilíbrio econômico-financeiro.'
          : 'A omissão de índice de reajuste (obrigatório independentemente do prazo contratual) gera risco de defasagem.',
        acaoRecomendada: temReajuste
          ? 'Considerar a data-base do orçamento na composição de preços.'
          : 'Solicitar esclarecimento exigindo a fixação de índice setorial ou IPCA conforme Art. 25, § 7º.',
      });
    }

    // TESTE 6: Aderência da Empresa Ativa (CNAE e Objeto)
    if (input.activeCompany) {
      const cnae = input.activeCompany.cnaePrincipal || 'Não informado';
      const keywords = input.activeCompany.palavrasChave || [];
      const objetoNorm = (input.noticeMeta?.object || '').toLowerCase();
      const matchKw = keywords.filter((k) => k && objetoNorm.includes(k.toLowerCase()));

      testes.push({
        testId: 'EMP-CNAE-01',
        eixo: 'ADERENCIA_EMPRESA',
        nomeTeste: 'Aderência do Perfil da Empresa Ativa ao Objeto Licitado',
        status: matchKw.length > 0 ? 'CONFORME' : 'ALERTA',
        tipoEpistemico: 'Indício',
        fundamentoLegal: 'Art. 66, Lei nº 14.133/2021 (Compatibilidade do objeto social)',
        evidenciaLiteral: `Empresa: ${input.activeCompany.razaoSocial || 'Ativa'} | CNAE: ${cnae} | Termos coincidentes: ${matchKw.join(', ') || 'nenhum termo direto'}`,
        referenciaDocumento: 'Cadastro da Empresa Ativa x Objeto do Edital',
        diagnostico:
          matchKw.length > 0
            ? `Aderência direta identificada pelos termos: ${matchKw.join(', ')}.`
            : 'Não houve correspondência automática direta pelas palavras-chave; validar CNAE secundário e contrato social.',
        acaoRecomendada:
          'Conferir se o objeto social registrado na Junta Comercial abrange integralmente os itens disputados.',
      });
    }

    const resumoContagem = {
      conforme: testes.filter((t) => t.status === 'CONFORME').length,
      alerta: testes.filter((t) => t.status === 'ALERTA').length,
      critico: testes.filter((t) => t.status === 'CRITICO').length,
      inconclusivo: testes.filter((t) => t.status === 'INCONCLUSIVO').length,
    };

    const scoreRiscoGlobal = Math.min(
      100,
      resumoContagem.critico * 30 + resumoContagem.alerta * 12 + resumoContagem.inconclusivo * 15,
    );

    return {
      noticeId: input.noticeId,
      executadoEm: new Date().toISOString(),
      scoreRiscoGlobal,
      resumoContagem,
      testes,
      viciosDetectados: vicios,
    };
  }
}
