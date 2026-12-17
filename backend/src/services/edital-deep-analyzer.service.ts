import { prisma } from '../database/prisma';
import { classifyExecutionMode, StatusLeituraCompleta } from './execution-classifier.service';
import { auditEditalNullities } from './nullity-auditor.service';

export interface VicioIrregularidadeEdital {
  id: string;
  titulo: string;
  gravidade: 'ALTO' | 'MEDIO' | 'BAIXO';
  arquivoOrigem: string;
  pagina: number | string;
  clausula?: string | null;
  trechoLiteral: string;
  fundamentoLegal: string;
  explicacaoSimples: string;
  acaoRecomendada: string;
}

export interface AuditoriaEditalResultado {
  status: 'IRREGULARIDADE_DETECTADA' | 'CONFORME' | 'EM_ANDAMENTO';
  mensagem: string;
  totalVicios: number;
  viciosAltos: number;
  viciosMedios: number;
  viciosBaixos: number;
  apontamentos: VicioIrregularidadeEdital[];
}

export interface SecaoResumoExplicado {
  objetoContratacao: {
    oQueOrgaoQuer: string;
    itensDetalhados: Array<{
      itemNumero: number;
      descricao: string;
      quantidade: number;
      unidade: string;
      valorUnitarioEstimado: number | null;
      valorTotalEstimado: number | null;
    }>;
    valorGlobalEstimado: number | null;
  };
  disputaEPrazos: {
    portalDisputa: string;
    formatoDisputa: 'ELETRONICA' | 'PRESENCIAL' | 'NAO_ESPECIFICADO';
    aberturaSessao: string | null;
    prazoLimiteProposta: string;
    prazoEsclarecimento: string;
    prazoLimiteImpugnacao: string;
    trechoComprovante: string | null;
  };
  condicoesEntregaExecucao: {
    prazoEntrega: string;
    localEntrega: string;
    exigeAmostra: boolean;
    detalhesAmostra: string;
    exigeCatalogo: boolean;
    detalhesCatalogo: string;
    exigeVistoria: boolean;
    detalhesVistoria: string;
  };
  documentosExigidosHabilitacao: {
    juridica: string[];
    fiscalTrabalhista: string[];
    balancoPatrimonial: string;
    exigenciaIndicesContabeis: string;
    atestadoTecnico: string;
    limiteAtestadoPercentual: string;
    tempoMinimoExperiencia: string;
    registroConselhoOuAlvara: string;
  };
  financeiroEContrato: {
    condicoesPagamento: string;
    vigenciaContrato: string;
    criterioReajuste: string;
    garantiaProposta?: string;
    garantiaContratual: string;
    multasEPenalidades: string;
  };
  beneficioMeEpp: {
    exclusivoOuCotaMeEpp: boolean;
    detalhesMeEpp: string;
  };
}

export interface BlocoExplicacaoProfessor {
  titulo: string;
  resumoDidatico: string;
  referenciaFonte: string;
}

export interface ExplicacaoProfessorCompleta {
  bloco1ObjetoPratico: BlocoExplicacaoProfessor;
  bloco2DisputaEPrazos: BlocoExplicacaoProfessor;
  bloco3HabilitacaoCompleta: BlocoExplicacaoProfessor;
  bloco4GarantiasECustosOcultos: BlocoExplicacaoProfessor;
  bloco5EntregaPagamentoVigenciaPenalidades: BlocoExplicacaoProfessor;
  bloco6BeneficiosMeEppEstrategia: BlocoExplicacaoProfessor;
  bloco7PontosCriticosEFormalismo: BlocoExplicacaoProfessor;
}

export interface TrechosLiteraisCapitulos {
  disputaEPrazos: string | null;
  entregaEExecucao: string | null;
  habilitacaoJuridica: string | null;
  regularidadeFiscal: string | null;
  qualificacaoEconomica: string | null;
  qualificacaoTecnica: string | null;
  pagamentoEContrato: string | null;
}

export interface BlocoAnalisePrincipiologica {
  titulo: string;
  oQueExige: string;
  valorOuLimite: string;
  porQueJustificativa: string;
  justificativaAusente: boolean;
  statusConformidade: 'CONFORME' | 'ALERTA' | 'IRREGULAR';
  principiosAfetados: string[];
  trechoLiteral: string;
  referenciaFonte: string;
}

export interface AnalisePrincipiologicaCompleta {
  atestadoCapacidadeTecnica: BlocoAnalisePrincipiologica;
  garantiaCaucao: BlocoAnalisePrincipiologica;
  formalismoERestricoes: BlocoAnalisePrincipiologica;
  crivoPrincipios14133: BlocoAnalisePrincipiologica;
}

export interface ExtractedSpecsFicha {
  resumoExplicado: string;
  explicacaoProfessor: ExplicacaoProfessorCompleta;
  trechosLiterais: TrechosLiteraisCapitulos;
  possuiArquivosReaisLidos: boolean;
  secoes: SecaoResumoExplicado;
  itensDetalhados: Array<{
    itemNumero: number;
    descricao: string;
    quantidade: number;
    unidade: string;
    valorUnitarioEstimado: number | null;
    valorTotalEstimado: number | null;
  }>;
  disputaEExecucao: {
    disputaRemota: boolean | null;
    modoDisputaTexto: string;
    execucaoOuEntrega: 'REMOTE' | 'PRESENTIAL' | 'HYBRID_OR_DELIVERY' | 'UNSPECIFIED';
    exigeVistoria: boolean | null;
    exigeAmostra: boolean | null;
    trechoComprovante: string | null;
  };
  habilitacaoCompleta: {
    juridica: string[];
    fiscalTrabalhista: string[];
    economicoFinanceira: string[];
    qualificacaoTecnica: string[];
    limiteAtestadoPercentual: string;
  };
  prazosECondicoes: {
    aberturaSessao: string | null;
    prazoImpugnacao: string;
    prazoEntregaOuExecucao: string;
    localEntrega: string;
    prazoPagamento: string;
    vigenciaContrato: string;
  };
  pontosDeAtencaoERiscos: Array<{
    titulo: string;
    gravidade: 'ALTO' | 'MEDIO' | 'BAIXO';
    baseLegal: string;
    arquivoOrigem?: string;
    pagina?: number | string;
    trechoLiteral: string;
    explicacaoSimples?: string;
    acaoRecomendada?: string;
  }>;
  analisePrincipiologica?: AnalisePrincipiologicaCompleta;
  tipoEmpresaParticipacao?: {
    regimePorte: string;
    regrasMeEpp: string[];
    ramoAtividadeCompativel: string;
    consorcio: {
      status: 'PERMITIDO' | 'VEDADO' | 'NAO_ESPECIFICADO';
      detalhe: string;
      alertaSemJustificativa: boolean;
      referencia: string;
    };
    cooperativasOscip: {
      status: string;
      detalhe: string;
      referencia: string;
    };
    empresasEstrangeiras: {
      detalhe: string;
      referencia: string;
    };
    impedimentosLegais: string[];
  };
  qualificacaoTecnicaDetalhada?: {
    exigenciasHabilitacao: string;
    justificativaEtpTr: string;
    tempoComercializacaoOuAtestado: {
      exigeNaHabilitacao: boolean;
      apareceApenasNaDiligenciaPreco: boolean;
      resumoClaro: string;
      alertaNulidade: boolean;
    };
  };
  montagemPlanilha?: {
    exigeDecomposicao: boolean;
    estruturaItens: Array<{ titulo: string; componentes: string[] }>;
    gatilhoInexequibilidade: string;
    prazoRespostaChat: string;
    documentosAceitosDiligencia: string[];
    permiteCorrecaoErroMaterial: boolean;
    resumoCorrecaoMaterial: string;
  };
  auditoria: AuditoriaEditalResultado;
}

const NAO_ESPECIFICADO = 'Não especificado nos arquivos analisados';
const NAO_EXIGIDO = 'Não exigido nos arquivos analisados';

function limparFormatacaoTexto(texto: string): string {
  return String(texto || '')
    .replace(/\[P[áa]gina\s+\d+\s+de\s+[^\]]+\]/gi, ' ')
    .replace(/\$\s*\\ge\s*\$/g, '≥')
    .replace(/\$\s*\\le\s*\$/g, '≤')
    .replace(/\*/g, '')
    .replace(/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3,15}\s*[–-]\s+/g, '').replace(/\s*[–-]\s*CL[ÁA]USULA\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]+[–-]?\s*$/gi, '').replace(/\s+/g, ' ')
    .trim();
}

function extrairSentencaPorRegex(texto: string, regex: RegExp, maxLen = 240): string | null {
  const m = texto.match(regex);
  if (!m || m.index === undefined) return null;
  let start = Math.max(0, m.index - 15);
  if (start > 0 && !/\s/.test(texto[start - 1])) {
    const nextSpace = texto.indexOf(' ', start);
    if (nextSpace !== -1 && nextSpace < m.index) start = nextSpace + 1;
  }
  let end = Math.min(texto.length, m.index + m[0].length + maxLen);
  if (end < texto.length && !/\s/.test(texto[end])) {
    const lastSpace = texto.lastIndexOf(' ', end);
    if (lastSpace > m.index + m[0].length) end = lastSpace;
  }
  const slice = limparFormatacaoTexto(texto.slice(start, end));
  return slice.length >= 10 ? slice : null;
}

function extrairGarantiaSeparada(
  texto: string,
  tipo: 'PROPOSTA' | 'CONTRATUAL',
): { texto: string | null; exige: boolean; contradicao: boolean } {
  const rx =
    tipo === 'PROPOSTA'
      ? /(?:garantia\s+(?:de|da)\s+proposta|cau[cç][aã]o\s+de\s+proposta|art\.?\s*58)[^.\n]{0,200}/gi
      : /(?:garantia\s+(?:de\s+execu[cç][aã]o\s+)?contratual|garantia\s+de\s+execu[cç][aã]o|garantia\s+do\s+contrato|art\.?\s*9[678])[^.\n]{0,200}/gi;

  const matches = [...texto.matchAll(rx)];
  if (matches.length === 0) return { texto: null, exige: false, contradicao: false };

  const rxDispensa = /(?:n[aã]o\s+ser[aá]\s+exigid[oa]|fica\s+dispensad[oa]|dispensa-?se|isent[oa]\s+de\s+garantia|sem\s+exig[eê]ncia\s+de\s+garantia)/i;
  const rxExigencia = /(?:ser[aá]\s+exigid[oa]|dever[aá]\s+(?:apresentar|prestar|recolher)|exige-?se|no\s+valor\s+de|correspondente\s+a|\d+(?:[.,]\d+)?\s*%|cau[cç][aã]o\s+em\s+dinheiro|seguro-?garantia|fian[cç]a\s+banc[aá]ria)/i;

  let melhorExigencia: string | null = null;
  let melhorDispensa: string | null = null;

  for (const m of matches) {
    if (m.index === undefined) continue;
    let start = Math.max(0, m.index - 15);
    if (start > 0 && !/\s/.test(texto[start - 1])) {
      const ns = texto.indexOf(' ', start);
      if (ns !== -1 && ns < m.index) start = ns + 1;
    }
    let end = Math.min(texto.length, m.index + m[0].length + 120);
    if (end < texto.length && !/\s/.test(texto[end])) {
      const ls = texto.lastIndexOf(' ', end);
      if (ls > m.index + m[0].length) end = ls;
    }
    const trecho = limparFormatacaoTexto(texto.slice(start, end));
    if (trecho.length < 15) continue;
    if (
      tipo === 'CONTRATUAL' &&
      /(?:garantia\s+(?:t[eé]cnica|do\s+fabricante|dos\s+(?:equipamentos|produtos|materiais|bens))|assist[êe]ncia\s+t[eé]cnica|on-?site)/i.test(trecho) &&
      !/(?:cau[çc][ãa]o|seguro-?garantia|fian[cç]a\s+banc[aá]ria|%\s+do\s+valor\s+(?:do\s+contrato|contratual))/i.test(trecho)
    ) {
      continue;
    }

    if (rxDispensa.test(trecho)) {
      if (!melhorDispensa) melhorDispensa = trecho;
    } else if (rxExigencia.test(trecho)) {
      if (!melhorExigencia) melhorExigencia = trecho;
    } else if (!melhorExigencia && !melhorDispensa) {
      melhorExigencia = trecho;
    }
  }

  if (melhorExigencia) {
    const contradicao = Boolean(melhorDispensa);
    const sufixo = contradicao
      ? ' (Atenção: há cláusula em outro anexo dispensando esta mesma garantia — contradição detectada, recomendamos pedido de esclarecimento.)'
      : '';
    return { texto: `${melhorExigencia}${sufixo}`, exige: true, contradicao };
  }
  if (melhorDispensa) {
    return { texto: `Dispensada expressamente: ${melhorDispensa}`, exige: false, contradicao: false };
  }
  return { texto: null, exige: false, contradicao: false };
}

/**
 * Analisador Profundo de Editais com 100% de Veracidade (Zero Texto Genérico, Zero Alucinação)
 */
export class EditalDeepAnalyzerService {
  /**
   * Extrai e estrutura as especificações técnicas EXCLUSIVAMENTE dos trechos reais lidos
   */
  private static localizarPaginaEArquivo(texto: string, index: number): string {
    const antes = texto.slice(0, index);
    const matches = [...antes.matchAll(/\[P[aá]gina\s+(\d+)\s+de\s+([^\]]+)\]/gi)];
    if (matches.length === 0) return 'Documento oficial do certame';
    const last = matches[matches.length - 1];
    return `${last[2].trim()} | Pág. ${last[1]}`;
  }

  private static extrairCapituloComReferencia(
    texto: string,
    regexes: RegExp[],
    maxLen = 650,
  ): { texto: string; referencia: string; formatado: string } | null {
    for (const rx of regexes) {
      const m = texto.match(rx);
      if (!m || m.index === undefined) continue;
      const referencia = this.localizarPaginaEArquivo(texto, m.index);
      const rawSlice = texto
        .slice(m.index, m.index + maxLen + 120)
        .replace(/\[P[aá]gina\s+\d+\s+de\s+[^\]]+\]/gi, ' ')
        .replace(/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3,15}\s*[–-]\s+/g, '').replace(/\s*[–-]\s*CL[ÁA]USULA\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]+[–-]?\s*$/gi, '').replace(/\s+/g, ' ')
        .trim();
      if (rawSlice.length < 30) continue;
      const textoLimpo = rawSlice.length > maxLen ? rawSlice.slice(0, maxLen).trimEnd() + '...' : rawSlice;
      return {
        texto: textoLimpo,
        referencia,
        formatado: `[${referencia}] ${textoLimpo}`,
      };
    }
    return null;
  }

  private static extrairCapituloEdital(texto: string, regexTitulo: RegExp, maxLen = 420): string | null {
    const res = this.extrairCapituloComReferencia(texto, [regexTitulo], maxLen);
    return res ? res.formatado : null;
  }

  public static analisarTextoIntegral(
    notice: any,
    chunks: string[],
    itensOficiais: any[] = [],
    options: { emAndamento?: boolean } = {},
  ): ExtractedSpecsFicha {
    const emAndamento = Boolean(options.emAndamento);
    const cleanChunks = chunks.filter(
      (c) => c && !c.includes('AVISO DE ESCOPO REAL — TEXTO INTEGRAL DO EDITAL NÃO DISPONIBILIZADO EM PDF'),
    );
    const possuiArquivosReaisLidos = cleanChunks.length > 0 && cleanChunks.join('').trim().length >= 120;
    const textoCompleto = cleanChunks.join('\n\n');
    const tLower = textoCompleto.toLowerCase();

    // 1 e 2. Classificação estrita de Disputa e Execução (somente com leitura completa)
    const statusLeituraCompleta: StatusLeituraCompleta = emAndamento
      ? 'LENDO'
      : possuiArquivosReaisLidos
        ? 'CONCLUIDO'
        : 'SEM_ARQUIVO_LEGIVEL';
    const execClass = classifyExecutionMode(textoCompleto, statusLeituraCompleta, {
      modality: notice?.modality,
      modoDisputa: notice?.modoDisputa,
      object: notice?.object,
    });
    const NAO_EXIGIDO_REAL = emAndamento
      ? 'Em análise nos documentos oficiais...'
      : !possuiArquivosReaisLidos
        ? 'Não verificado (anexos digitalizados sem leitura concluída)'
        : NAO_EXIGIDO;
    const NAO_ESPECIFICADO_REAL = emAndamento
      ? 'Em análise nos documentos oficiais...'
      : !possuiArquivosReaisLidos
        ? 'Não verificado (anexos digitalizados sem leitura concluída)'
        : NAO_ESPECIFICADO;

    const modalidadeTexto = String(notice?.modality || '');
    const disputaPresencialExplicita =
      execClass.isRemoteDispute === false ||
      /\b(?:preg[ãa]o|concorr[êe]ncia|dispensa|sess[ãa]o)\s+presencial\b/i.test(modalidadeTexto);
    const disputaRemota = disputaPresencialExplicita ? false : true;
    const formatoDisputa: 'ELETRONICA' | 'PRESENCIAL' | 'NAO_ESPECIFICADO' =
      disputaRemota ? 'ELETRONICA' : 'PRESENCIAL';
    const modoDisputaTexto = disputaRemota
      ? 'Disputa Eletrônica — Sessão Online (Art. 17, § 2º da Lei 14.133/2021)'
      : 'Disputa Presencial — Comparecimento Físico Exigido';
    const trechoComprovante = execClass.executionEvidence;
    const ehExecucaoLocalObjeto =
      /\b(obra|obras|reforma|constru[çc][ãa]o|pavimenta[çc][ãa]o|manuten[çc][ãa]o\s+(?:predial|preventiva|corretiva|hospitalar)|engenharia\s+cl[ií]nica|limpeza|vigil[âa]ncia|portaria|jardinagem|transporte\s+escolar|instala[çc][ãa]o\s+local)\b/i.test(
        String(notice?.object || ''),
      );
    const execucaoOuEntrega: 'REMOTE' | 'PRESENTIAL' | 'HYBRID_OR_DELIVERY' | 'UNSPECIFIED' =
      execClass.executionMode === 'REMOTO_INTEGRAL'
        ? 'REMOTE'
        : execClass.executionMode === 'PRESENCIAL_FISICO'
          ? 'PRESENTIAL'
          : execClass.executionMode === 'HIBRIDO' || ehExecucaoLocalObjeto
            ? 'HYBRID_OR_DELIVERY'
            : 'REMOTE';

    // 3. Extrações Reais de Prazos, Entrega, Amostra, Catálogo e Vistoria
    const prazoEntregaExtraido = extrairSentencaPorRegex(
      textoCompleto,
      /(?:prazo\s+(?:máximo\s+)?de\s+entrega|prazo\s+para\s+(?:entrega|fornecimento|início\s+da\s+execução)|entrega\s+deverá\s+ser\s+efetuada\s+em)[^.\n]{0,160}/i,
      140,
    ) || NAO_ESPECIFICADO_REAL;

    const localEntregaExtraido = extrairSentencaPorRegex(
      textoCompleto,
      /(?:local\s+de\s+entrega|endereço\s+de\s+entrega|local\s+da\s+execução|deverão\s+ser\s+entregues\s+n[ao])[^.\n]{0,180}/i,
      150,
    ) || (notice?.municipality && notice?.uf ? `${notice.municipality} - ${notice.uf} (endereço exato não detalhado nos trechos lidos)` : NAO_ESPECIFICADO_REAL);

    const amostraMencionada = /(?:apresentação\s+de\s+amostra|envio\s+de\s+amostra|prova\s+de\s+conceito|exigência\s+de\s+amostra)/i.test(textoCompleto);
    const amostraDispensada = /(?:não\s+(?:será|serão|há|haverá)\s+exigid[ao]s?\s+(?:a\s+)?(?:apresentação\s+de\s+)?amostra|dispensad[ao]\s+(?:a\s+)?(?:apresentação\s+de\s+)?amostra|sem\s+exigência\s+de\s+amostra)/i.test(textoCompleto);
    const exigeAmostra = amostraMencionada && !amostraDispensada;
    const detalhesAmostra = exigeAmostra
      ? (extrairSentencaPorRegex(textoCompleto, /(?:amostra|prova\s+de\s+conceito)[^.\n]{0,180}/i, 160) || 'Exigência de amostra citada no edital.')
      : NAO_EXIGIDO_REAL;

    const catalogoMencionado = /(?:catálogo|prospecto|folder|ficha\s+técnica\s+do\s+fabricante)/i.test(textoCompleto);
    const catalogoDispensado = /(?:não\s+(?:será|serão)\s+exigid[ao]s?\s+(?:catálogo|prospecto|folder)|dispensad[ao]\s+(?:o\s+)?catálogo)/i.test(textoCompleto);
    const exigeCatalogo = catalogoMencionado && !catalogoDispensado;
    const detalhesCatalogo = exigeCatalogo
      ? (extrairSentencaPorRegex(textoCompleto, /(?:catálogo|prospecto|folder|ficha\s+técnica)[^.\n]{0,160}/i, 140) || 'Exigência de catálogo/ficha técnica citada no edital.')
      : NAO_EXIGIDO_REAL;

    const vistoriaMencionada = /(?:vistoria|visita\s+técnica)/i.test(textoCompleto);
    const vistoriaDispensada = /(?:não\s+(?:será|é)\s+(?:exigid[ao]|obrigat[óo]ri[ao])\s+(?:a\s+)?(?:vistoria|visita\s+técnica)|dispensad[ao]\s+(?:a\s+)?(?:vistoria|visita\s+técnica)|vistoria\s+(?:técnica\s+)?facultativa)/i.test(textoCompleto);
    const exigeVistoria = vistoriaMencionada && !vistoriaDispensada;
    const detalhesVistoria = exigeVistoria
      ? (extrairSentencaPorRegex(textoCompleto, /(?:vistoria|visita\s+técnica)[^.\n]{0,180}/i, 160) || 'Vistoria técnica citada no edital.')
      : vistoriaDispensada
        ? 'Vistoria técnica dispensada ou facultativa segundo o edital.'
        : NAO_EXIGIDO_REAL;

    // 4. Extrações Reais de Habilitação por Capítulos e Cláusulas (ZERO lista genérica fixa)
    const capHabJuridica = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:HABILITA[CÇ][AÃ]O\s+JUR[IÍ]DICA|DA\s+HABILITA[CÇ][AÃ]O\s+JUR[IÍ]DICA)\b/i,
      /(?:DOCUMENTOS\s+DE\s+HABILITA[CÇ][AÃ]O|DOS\s+DOCUMENTOS\s+DE\s+HABILITA[CÇ][AÃ]O|9\.\s*DA\s+HABILITA[CÇ][AÃ]O)\b/i,
    ]);
    const capFiscal = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:REGULARIDADE\s+FISCAL|HABILITA[CÇ][AÃ]O\s+FISCAL,?\s+SOCIAL\s+E\s+TRABALHISTA)\b/i,
      /(?:PROVA\s+DE\s+INSCRI[CÇ][AÃ]O\s+NO\s+CADASTRO|CERTID[OÕ]ES\s+DE\s+REGULARIDADE\s+FISCAL)\b/i,
    ]);
    const capEconomica = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:QUALIFICA[CÇ][AÃ]O\s+ECON[OÔ]MICO[\s-]+FINANCEIRA|HABILITA[CÇ][AÃ]O\s+ECON[OÔ]MICO[\s-]+FINANCEIRA)\b/i,
      /(?:BALAN[CÇ]O\s+PATRIMONIAL\s+E\s+DEMONSTRA[CÇ][OÕ]ES|CERTID[AÃ]O\s+NEGATIVA\s+DE\s+FAL[EÊ]NCIA)\b/i,
    ]);
    const capTecnica = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:QUALIFICA[CÇ][AÃ]O\s+T[EÉ]CNICA|CAPACIDADE\s+T[EÉ]CNICA|HABILITA[CÇ][AÃ]O\s+T[EÉ]CNICA)\b/i,
      /(?:ATESTADO(?:S)?\s+DE\s+CAPACIDADE\s+T[EÉ]CNICA)\b/i,
    ]);
    const capPagamento = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:DO\s+PAGAMENTO|DAS\s+CONDI[CÇ][OÕ]ES\s+DE\s+PAGAMENTO|FORMA\s+DE\s+PAGAMENTO|LIQUIDA[CÇ][AÃ]O\s+E\s+PAGAMENTO|CRIT[EÉ]RIOS\s+DE\s+MEDI[CÇ][AÃ]O\s+E\s+DE\s+PAGAMENTO)\b/i,
    ]);
    const capVigencia = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:DA\s+VIG[EÊ]NCIA|PRAZO\s+DE\s+VIG[EÊ]NCIA|VIG[EÊ]NCIA\s+DO\s+CONTRATO|VIG[EÊ]NCIA\s+DA\s+ATA)\b/i,
    ]);
    const capReajuste = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:DO\s+REAJUSTE|REAJUSTAMENTO\s+DE\s+PRE[CÇ]OS|REEQUIL[IÍ]BRIO\s+ECON[OÔ]MICO)\b/i,
    ]);
    const capSancoes = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:DAS\s+SAN[CÇ][OÕ]ES|DAS\s+PENALIDADES|INFRA[CÇ][OÕ]ES\s+E\s+SAN[CÇ][OÕ]ES|SAN[CÇ][OÕ]ES\s+ADMINISTRATIVAS)\b/i,
    ]);
    const capEntrega = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:DA\s+ENTREGA|CONDI[CÇ][OÕ]ES\s+DE\s+ENTREGA|EXECU[CÇ][AÃ]O\s+DO\s+OBJETO|MODELO\s+DE\s+EXECU[CÇ][AÃ]O)\b/i,
    ]);
    const capDisputa = this.extrairCapituloComReferencia(textoCompleto, [
      /(?:DA\s+ABERTURA\s+DA\s+SESS[AÃ]O|DO\s+MODO\s+DE\s+DISPUTA|FASE\s+DE\s+LANCES|ENVIO\s+DA\s+PROPOSTA)\b/i,
    ]);

    const docJuridica: string[] = [];
    if (/(?:contrato\s+social|estatuto|ato\s+constitutivo)/i.test(textoCompleto)) docJuridica.push('Ato constitutivo / Contrato Social em vigor');
    if (/(?:cnpj|cadastro\s+nacional\s+da\s+pessoa\s+jurídica)/i.test(textoCompleto)) docJuridica.push('Comprovante de inscrição no CNPJ');
    if (/(?:registro\s+comercial|requerimento\s+de\s+empresário|mei|ccmei)/i.test(textoCompleto)) docJuridica.push('Registro comercial / Certificado de MEI (se aplicável)');
    if (/(?:cédula\s+de\s+identidade|documento\s+de\s+identidade|procuração)/i.test(textoCompleto)) docJuridica.push('Documento de identificação do representante / procuração');
    if (docJuridica.length === 0 && capHabJuridica) docJuridica.push(capHabJuridica.formatado);
    if (docJuridica.length === 0) docJuridica.push(possuiArquivosReaisLidos ? 'Remetido ao Termo de Referência / verificar anexos do órgão' : NAO_ESPECIFICADO_REAL);

    const docFiscal: string[] = [];
    if (/(?:receita\s+federal|pgfn|tributos\s+federais|conjunta\s+federal)/i.test(textoCompleto)) docFiscal.push('Certidão Conjunta Federal / Dívida Ativa (RFB/PGFN)');
    if (/(?:fgts|fundo\s+de\s+garantia|crf)/i.test(textoCompleto)) docFiscal.push('Regularidade do FGTS (CRF)');
    if (/(?:cndt|débitos\s+trabalhistas|justiça\s+do\s+trabalho)/i.test(textoCompleto)) docFiscal.push('Certidão Negativa de Débitos Trabalhistas (CNDT)');
    if (/(?:fazenda\s+estadual|tributos\s+estaduais|sefaz)/i.test(textoCompleto)) docFiscal.push('Regularidade Fiscal Estadual');
    if (/(?:fazenda\s+municipal|tributos\s+municipais)/i.test(textoCompleto)) docFiscal.push('Regularidade Fiscal Municipal');
    if (/(?:cumprimento\s+do\s+disposto\s+no\s+inciso\s+xxxiii|art\.?\s*7[º°],?\s*xxxiii|menor\s+de\s+18)/i.test(textoCompleto)) docFiscal.push('Declaração de cumprimento ao Art. 7º, XXXIII da CF (não emprego de menor)');
    if (docFiscal.length === 0 && capFiscal) docFiscal.push(capFiscal.formatado);
    if (docFiscal.length === 0) docFiscal.push(possuiArquivosReaisLidos ? 'Remetido ao Termo de Referência / verificar anexos do órgão' : NAO_ESPECIFICADO_REAL);

    // Balanço Patrimonial, Capital/PL e Índices
    let balancoPatrimonial = NAO_ESPECIFICADO_REAL;
    if (/(?:dispensad[oa]\s+(?:o|a|de)\s+balanço|art\.?\s*70,?\s*(?:inciso\s*)?iii|entrega\s+imediata[^.\n]{0,60}balanço)/i.test(textoCompleto)) {
      balancoPatrimonial = extrairSentencaPorRegex(textoCompleto, /(?:dispensad[oa][^.\n]{0,80}balanço|balanço[^.\n]{0,80}dispensad[oa])/i, 160) || 'Dispensado conforme regras do edital';
    } else if (/balanço\s+patrimonial/i.test(textoCompleto)) {
      balancoPatrimonial = extrairSentencaPorRegex(textoCompleto, /balanço\s+patrimonial[^.\n]{0,200}/i, 180) || 'Exigido nos termos do edital';
    } else if (capEconomica) {
      balancoPatrimonial = capEconomica.formatado;
    } else {
      balancoPatrimonial = NAO_ESPECIFICADO_REAL;
    }

    const capitalOuPl = extrairSentencaPorRegex(
      textoCompleto,
      /(?:capital\s+social\s+m[ií]nimo|patrim[oô]nio\s+l[ií]quido\s+m[ií]nimo|fal[eê]ncia\s+e\s+concordata|recupera[cç][aã]o\s+judicial)[^.\n]{0,180}/i,
      160,
    );
    const exigenciaIndicesContabeis = [
      extrairSentencaPorRegex(
        textoCompleto,
        /(?:liquidez\s+geral|solvência\s+geral|liquidez\s+corrente|índices\s+contábeis)[^.\n]{0,180}/i,
        160,
      ),
      capitalOuPl,
    ].filter(Boolean).join(' | ') || (capEconomica ? capEconomica.formatado : NAO_ESPECIFICADO_REAL);

    // Atestado Técnico, Percentual e Tempo Mínimo de Experiência
    const atestadoTecnico = extrairSentencaPorRegex(
      textoCompleto,
      new RegExp('(?:atestado\\s+de\\s+capacidade\\s+t[eé]cnica|atestados?\\s+fornecidos?\\s+por\\s+pessoa\\s+jur[ií]dica|comprova[cç][aã]o\\s+de\\s+aptid[aã]o|qualifica[cç][aã]o\\s+t[eé]cnica|acervo\\s+t[eé]cnico|experi[eê]ncia\\s+anterior)[^.\\n]{0,240}', 'i'),
      220,
    ) || (capTecnica ? capTecnica.formatado : (possuiArquivosReaisLidos
      ? (/habilita[cç][aã]o/i.test(textoCompleto) ? 'Verificar cláusula de qualificação técnica no Termo de Referência (não localizada automaticamente no corpo principal)' : NAO_ESPECIFICADO)
      : NAO_ESPECIFICADO_REAL));

    const matchPercentAtestado = textoCompleto.match(/(?:atestado|capacidade\s+técnica|quantitativo\s+mínimo)[^.\n]{0,100}(\d{1,3}\s*%)/i);
    const limiteAtestadoPercentual = matchPercentAtestado
      ? `Exige comprovação de ${matchPercentAtestado[1]} (${extrairSentencaPorRegex(textoCompleto, /(?:atestado|capacidade\s+técnica)[^.\n]{0,100}\d{1,3}\s*%/i, 80)})`
      : NAO_ESPECIFICADO;

    const tempoMinimoExperiencia = extrairSentencaPorRegex(
      textoCompleto,
      /(?:experiência\s+mínima|tempo\s+mínimo\s+de\s+experiência|comprovação\s+de\s+experiência\s+de\s+no\s+mínimo)[^.\n]{0,140}(?:\d+\s*(?:meses|anos))/i,
      120,
    ) || 'Não exige tempo mínimo de experiência';

    const registroConselhoOuAlvara = extrairSentencaPorRegex(
      textoCompleto,
      /(?:registro\s+(?:ou\s+inscrição\s+)?no\s+(?:crea|cau|cra|crq|crm|coren|crf|cro|conselho\s+regional)|licença\s+sanitária|anvisa|alvará\s+de\s+funcionamento)[^.\n]{0,160}/i,
      140,
    ) || NAO_ESPECIFICADO_REAL;

    // 5. Condições Financeiras e Contratuais Reais
    const condicoesPagamento = extrairSentencaPorRegex(
      textoCompleto,
      /(?:prazo\s+de\s+pagamento|pagamento\s+ser[aá]\s+efetuado|liquida[cç][aã]o\s+e\s+pagamento|pagamento\s+ocorrer[aá]\s+em|at[eé]\s+\d+\s*(?:\([^)]+\)\s*)?dias\s*(?:úteis|corridos)?[^.\n]{0,80}(?:nota\s+fiscal|fatura|atesto))[^.\n]{0,180}/i,
      160,
    ) || (capPagamento ? capPagamento.formatado : NAO_ESPECIFICADO_REAL);

    const vigenciaContrato = extrairSentencaPorRegex(
      textoCompleto,
      /(?:prazo\s+de\s+vig[eê]ncia|vig[eê]ncia\s+do\s+contrato|vig[eê]ncia\s+da\s+ata|ata\s+de\s+registro\s+de\s+pre[cç]os\s+ter[aá]\s+validade)[^.\n]{0,160}/i,
      140,
    ) || (capVigencia ? capVigencia.formatado : NAO_ESPECIFICADO_REAL);

    const criterioReajuste = extrairSentencaPorRegex(
      textoCompleto,
      /(?:reajuste|reajustamento\s+de\s+pre[cç]os)[^.\n]{0,180}(?:ipca|igp-m|inpc|igpm|incc|ipca-e|índice|12\s*\(doze\)\s*meses)[^.\n]{0,80}/i,
      150,
    ) || (capReajuste ? capReajuste.formatado : NAO_ESPECIFICADO_REAL);

    const garPropRes = extrairGarantiaSeparada(textoCompleto, 'PROPOSTA');
    const garExecRes = extrairGarantiaSeparada(textoCompleto, 'CONTRATUAL');
    const garantiaProposta = garPropRes.texto;
    const garantiaExec = garExecRes.texto;
    const garantiaContratual = garantiaExec || NAO_ESPECIFICADO_REAL;

    const multasEPenalidades = extrairSentencaPorRegex(
      textoCompleto,
      /(?:multa\s+(?:morat[oó]ria|compensat[oó]ria)|san[cç][oõ]es\s+administrativas|penalidades)[^.\n]{0,180}/i,
      160,
    ) || (capSancoes ? capSancoes.formatado : NAO_ESPECIFICADO_REAL);

    // 6. Benefício ME / EPP (respeita Art. 4º, § 2º da Lei 14.133/2021 — teto R$ 4.800.000,00)
    const valorEstimadoNum = Number(notice?.estimatedValue || 0);
    const superaTetoLc123 = valorEstimadoNum > 4800000;
    const isConcorrenciaModalidade = /concorr[êe]ncia/i.test(String(notice?.modality || ''));
    const titulosAnexos = Array.isArray(notice?.attachments)
      ? notice.attachments.map((att: any) => String(att?.titulo || att?.fileName || att?.name || '')).join(' ')
      : '';
    const refExclusividade = `${notice?.object || ''} ${notice?.title || ''} ${titulosAnexos}`;
    const exclusivoNoTituloOuArquivo = !superaTetoLc123 && /\b(?:exclusiv[oa]\s*(?:para\s*)?me\s*[-/]?\s*epp|me\s*[-/]\s*epp(?:\.pdf)?|licita[cç][aã]o\s+exclusiva\s+me)\b/i.test(refExclusividade);
    const temNegacaoExclusivaMeEpp = /(?:n[ãa]o\s+(?:ser[áa]\s+)?exclusiv[oa]\s+(?:para|a)\s+(?:me|epp|microempresa)|n[ãa]o\s+sendo\s+a\s+participa[cç][ãa]o\s+exclusiva|licita[cç][aã]o\s+de\s+ampla\s+concorr[êe]ncia)/i.test(textoCompleto);
    const exclusivoOuCotaMeEpp = !superaTetoLc123 && (
      exclusivoNoTituloOuArquivo ||
      (!temNegacaoExclusivaMeEpp && (valorEstimadoNum <= 0 || valorEstimadoNum <= 80000) && /(?:exclusiv[oa]\s+para\s+(?:me|epp|microempresa)|cota\s+reservada\s+de\s+25%|participa[cç][ãa]o\s+exclusiva\s+de\s+microempresas)/i.test(textoCompleto))
    );
    const detalhesMeEpp = superaTetoLc123
      ? 'Atenção: o valor estimado supera o teto anual de R$ 4.800.000,00 (Art. 4º, § 2º da Lei nº 14.133/2021) — não se aplicam os benefícios da LC 123/2006 (exclusividade, cota reservada ou empate ficto).'
      : exclusivoOuCotaMeEpp
        ? (extrairSentencaPorRegex(textoCompleto, /(?:exclusiv[oa]\s+para\s+me|cota\s+reservada|microempresas\s+e\s+empresas\s+de\s+pequeno\s+porte)[^.\n]{0,160}/i, 140) || 'Licitação com exclusividade ou cota reservada para ME/EPP (LC 123/2006).')
        : 'Disputa aberta para ampla concorrência (sem menção expressa de exclusividade ME/EPP nos trechos analisados).';

    // 7. Auditoria Especialista em 2 Etapas (Zero Falsos Positivos em Modelos de Declaração)
    const vicios: VicioIrregularidadeEdital[] = possuiArquivosReaisLidos
      ? auditEditalNullities(textoCompleto)
      : [];

    const auditoriaResultado: AuditoriaEditalResultado = {
      status: vicios.length > 0 ? 'IRREGULARIDADE_DETECTADA' : emAndamento ? 'EM_ANDAMENTO' : 'CONFORME',
      mensagem: !possuiArquivosReaisLidos
        ? emAndamento
          ? 'Lendo todos os documentos oficiais do certame. Os anexos seguem em processamento.'
          : 'Auditoria de cláusulas pendente: apenas os dados básicos do portal foram publicados. Anexe o documento do edital para checar exigências e riscos antes de disputar.'
        : vicios.length > 0
          ? emAndamento
            ? `Lendo todos os documentos oficiais do certame: já foram identificadas ${vicios.length} irregularidade(s) nos anexos analisados até o momento.`
            : `Edital auditado: foram identificadas ${vicios.length} irregularidade(s) com prova literal nos documentos oficiais.`
          : emAndamento
            ? 'Lendo todos os documentos oficiais do certame. A verificação completa de cláusulas e anexos segue em andamento.'
            : 'Edital auditado por completo: nenhuma cláusula restritiva ou irregularidade identificada nos arquivos analisados.',
      totalVicios: vicios.length,
      viciosAltos: vicios.filter((v) => v.gravidade === 'ALTO').length,
      viciosMedios: vicios.filter((v) => v.gravidade === 'MEDIO').length,
      viciosBaixos: vicios.filter((v) => v.gravidade === 'BAIXO').length,
      apontamentos: vicios,
    };

    // 8. Itens Detalhados
    const itensExtraidos: ExtractedSpecsFicha['itensDetalhados'] = [];
    if (Array.isArray(itensOficiais) && itensOficiais.length > 0) {
      itensOficiais.forEach((it: any, idx: number) => {
        itensExtraidos.push({
          itemNumero: it.itemNumber ?? it.numeroItem ?? idx + 1,
          descricao: String(it.description || it.descricao || 'Item do Termo de Referência').trim(),
          quantidade: Number(it.quantity ?? it.quantidade ?? 1),
          unidade: String(it.unit ?? it.unidadeMedida ?? 'UN').toUpperCase().trim(),
          valorUnitarioEstimado: Number(it.estimatedUnitValue ?? it.valorUnitarioEstimado) || null,
          valorTotalEstimado: Number(it.estimatedTotalValue ?? it.valorTotal) || null,
        });
      });
      itensExtraidos.sort((a, b) => (Number(a.itemNumero) || 0) - (Number(b.itemNumero) || 0));
    }

    const objetoPrincipal = notice?.object || notice?.objeto || NAO_ESPECIFICADO;
    const orgao = notice?.buyerName || notice?.orgao || 'Órgão Licitante';
    const valorGlobal = Number(notice?.estimatedValue || 0) || null;
    const parseDataBrasileira = (raw: any): Date | null => {
      if (!raw) return null;
      if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
      const s = String(raw).trim();
      const mBr = s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[\sT,]+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
      if (mBr) {
        const dt = new Date(
          Number(mBr[3]),
          Number(mBr[2]) - 1,
          Number(mBr[1]),
          Number(mBr[4] || 0),
          Number(mBr[5] || 0),
          Number(mBr[6] || 0),
        );
        return Number.isNaN(dt.getTime()) ? null : dt;
      }
      const parsed = new Date(s);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    };

    const dataSessaoFonte = notice?.closingAt || notice?.openingAt;
    const dataSessaoObj = parseDataBrasileira(dataSessaoFonte);
    const dataAberturaStr = dataSessaoObj
      ? dataSessaoObj.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
      : null;

    const fallbackCampoTexto = emAndamento
      ? 'Em análise nos documentos oficiais...'
      : !possuiArquivosReaisLidos
        ? 'Não verificado (anexos digitalizados sem leitura concluída)'
        : NAO_ESPECIFICADO;
    const textoBuscaPortal = `${notice?.object || ''} ${textoCompleto}`;
    const portaisNomeados: Array<[RegExp, string]> = [
      [/portal\s+de\s+compras\s+p[úu]blicas|portaldecompraspublicas/i, 'Portal de Compras Públicas'],
      [/\bBLL\b|bllcompras|bolsa\s+de\s+licita[çc][õo]es\s+e\s+leil[õo]es/i, 'BLL Compras'],
      [/\bBNC\b|bnccompras|bolsa\s+nacional\s+de\s+compras/i, 'BNC — Bolsa Nacional de Compras'],
      [/licitar\s+digital|licitardigital/i, 'Licitar Digital'],
      [/compras\.gov\.br|comprasnet|gov\.br\/compras/i, 'Compras.gov.br'],
      [/licitanet/i, 'Licitanet'],
      [/bbmnet/i, 'BBMNET'],
      [/licita[çc][õo]es-e|licitacoes-e/i, 'Licitações-e (Banco do Brasil)'],
      [/\bBEC\b|bec\.sp\.gov\.br/i, 'BEC/SP'],
    ];
    const mPortalTexto = textoBuscaPortal.match(/\b([a-z0-9.-]*(?:compras|bll|bnc|licitanet|licitacoes-e|bbmnet|m2atecnologia|portaldecompraspublicas|licitardigital)[a-z0-9.-]*\.(?:com\.br|gov\.br))\b/i);
    const portalNomeadoEncontrado = portaisNomeados.find(([rx]) => rx.test(textoBuscaPortal))?.[1] || null;
    const portalDisputaReal = portalNomeadoEncontrado || (mPortalTexto ? mPortalTexto[1].toLowerCase() : (notice?.source || fallbackCampoTexto));
    const sanitizarCampo = (val: string) =>
      (!possuiArquivosReaisLidos || emAndamento) && (val === NAO_ESPECIFICADO || val === NAO_EXIGIDO)
        ? fallbackCampoTexto
        : limparFormatacaoTexto(val);

    // Extração determinística de cláusulas operacionais, orçamentárias e contratuais críticas
    const extrairNumeroClausulaProximo = (idx: number): string | null => {
      if (idx < 0) return null;
      const janela = textoCompleto.slice(Math.max(0, idx - 120), idx + 30);
      const matches = [...janela.matchAll(/\b(\d{1,2}(?:\.\d{1,2}){1,3})\b/g)];
      return matches.length > 0 ? `Item ${matches[matches.length - 1][1]}` : null;
    };

    const parseMoedaBr = (raw: string): number => {
      const limpo = raw.replace(/\./g, '').replace(',', '.');
      const n = Number(limpo);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };

    const matchValorRef = textoCompleto.match(
      /(?:valor\s+(?:de\s+refer[êe]ncia|global(?:\s+estimado)?|total\s+estimado)|montante\s+de)\s*(?:no\s+valor\s+de|de)?\s*R\$\s*(?:R\$\s*)?([\d.]+,\d{2})/i,
    );
    const valorGlobalExtraidoTexto = matchValorRef ? parseMoedaBr(matchValorRef[1]) : 0;
    const valorGlobalResolvido = valorGlobal || (valorGlobalExtraidoTexto > 0 ? valorGlobalExtraidoTexto : null);

    const matchMesesVigencia = textoCompleto.match(
      /(?:prazo\s+de\s+execu[çc][ãa]o|vig[êe]ncia)[^.\n]{0,80}?(\d{1,2})\s*(?:\([^)]+\)\s*)?meses/i,
    );
    const mesesVigenciaNum = matchMesesVigencia ? Number(matchMesesVigencia[1]) : 0;
    const mediaMensalReal =
      valorGlobalResolvido && mesesVigenciaNum > 0
        ? valorGlobalResolvido / mesesVigenciaNum
        : null;

    const dotacoesEncontradas: string[] = [];
    const regexDotacao = /(?:gerenciamento\s+(?:d[aeo]\s+)?([^,\n;]+?)\s*,\s*no\(s\)\s*elemento[^R]{0,160}?R\$\s*([\d.]+,\d{2})|([A-Za-zÀ-ÿ0-9\s/-]{4,60}?)\s*[-–:]\s*R\$\s*([\d.]+,\d{2})\s*\/\s*ano)/gi;
    for (const m of textoCompleto.matchAll(regexDotacao)) {
      const unidadeNome = String(m[1] || m[3] || '').replace(/\s+/g, ' ').trim();
      const valorUnidade = String(m[2] || m[4] || '').trim();
      if (unidadeNome && valorUnidade) {
        dotacoesEncontradas.push(`${unidadeNome}: R$ ${valorUnidade}/ano`);
      }
    }

    const volumesMensais: string[] = [];
    for (const m of textoCompleto.matchAll(/(?:m[ée]dia\s+mensal\s+(?:de\s+[a-zà-ÿ]+\s*:\s*|de\s+)|volume\s+estimado[^:\d]{0,40}:?\s*)([\d.]+\s*(?:prontu[áa]rios|p[áa]ginas|documentos|exames|usu[áa]rios|licen[çc]as|equipamentos)(?:\s*\/\s*m[êe]s|\s+por\s+m[êe]s)?)/gi)) {
      const trechoVol = m[1].replace(/\s+/g, ' ').trim();
      if (trechoVol && !volumesMensais.includes(trechoVol)) {
        volumesMensais.push(trechoVol);
      }
    }

    const matchMaoObraPresencial = textoCompleto.match(
      /(?:no\s+m[íi]nimo\s+(?:de\s+)?\(?0?(\d+)\)?(?:\s*\([^)]+\)|\s+[a-zà-ÿ]+){0,2}\s+(?:profissionais|t[ée]cnicos|funcion[áa]rios|empregados)[^.\n]{0,180}?(?:presentes\s+diariamente|atua[çc][ãa]o\s+di[áa]ria|depend[êe]ncias\s+d[aeo]|unidade\s+de\s+sa[úu]de|presencial))/i,
    );
    const clausulaMaoObra = matchMaoObraPresencial?.index !== undefined
      ? extrairNumeroClausulaProximo(matchMaoObraPresencial.index)
      : null;
    const alertaMaoObraPresencial = matchMaoObraPresencial
      ? `Mão de obra presencial obrigatória (${clausulaMaoObra || 'Termo de Referência'}): exige mínimo de ${matchMaoObraPresencial[1]} profissional(is) qualificado(s) atuando diariamente nas dependências do órgão (considere custos de equipe local e deslocamento, sem operação 100% remota).`
      : null;

    const matchSubProibida = textoCompleto.match(
      /(?:n[ãa]o\s+ser[áa]\s+admitida\s+a\s+subcontrata[çc][ãa]o|vedada\s+a\s+subcontrata[çc][ãa]o|proibida\s+a\s+subcontrata[çc][ãa]o)[^.\n]{0,120}/i,
    );
    const clausulaSub = matchSubProibida?.index !== undefined
      ? extrairNumeroClausulaProximo(matchSubProibida.index)
      : null;
    const alertaSubcontratacao = matchSubProibida
      ? `Subcontratação proibida (${clausulaSub || 'Cláusula de Subcontratação'}): "${matchSubProibida[0].trim()}". Toda a equipe e execução devem estar vinculadas diretamente à sua empresa.`
      : null;

    const matchEquipamentosProprios = textoCompleto.match(
      /(?:manter\s+identificados\s+todos\s+os\s+materiais\s+e\s+equipamentos\s+de\s+sua\s+propriedade|fornecer\s+[àa]\s+sua\s+equipe\s+t[ée]cnica\s+todos\s+os\s+materiais\s+necess[áa]rios)[^.\n]{0,140}/i,
    );
    const clausulaEquip = matchEquipamentosProprios?.index !== undefined
      ? extrairNumeroClausulaProximo(matchEquipamentosProprios.index)
      : null;
    const alertaEquipamentosInsumos = matchEquipamentosProprios
      ? `Equipamentos e insumos por sua conta (${clausulaEquip || 'Obrigações da Contratada'}): a empresa deve fornecer todos os equipamentos e materiais necessários, devidamente identificados como patrimônio próprio para não confundir com bens do órgão.`
      : null;

    const matchPropIntelectual = textoCompleto.match(
      /(?:ceder\s+os\s+direitos\s+de\s+propriedade\s+intelectual|direitos\s+autorais\s+sobre\s+os\s+(?:diversos\s+)?artefatos)[^.\n]{0,140}/i,
    );
    const clausulaPi = matchPropIntelectual?.index !== undefined
      ? extrairNumeroClausulaProximo(matchPropIntelectual.index)
      : null;
    const alertaPropriedadeIntelectual = matchPropIntelectual
      ? `Propriedade Intelectual (${clausulaPi || 'Obrigações da Contratada'}): o texto prevê cessão de direitos sobre artefatos, relatórios e documentação técnica produzidos. Na proposta e no contrato, deixe explícito que os dados/imagens e relatórios pertencem ao órgão, enquanto o software em nuvem (se SaaS) é fornecido apenas em regime de licenciamento de uso durante a vigência.`
      : null;

    const matchRecProv = textoCompleto.match(/provisoriamente[^.\n]{0,160}?em\s+at[ée]\s+(\d{1,2})\s*(?:\([^)]+\)\s*)?dias\s+[úu]teis/i);
    const matchRecDef = textoCompleto.match(/definitivamente[^.\n]{0,160}?em\s+at[ée]\s+(\d{1,2})\s*(?:\([^)]+\)\s*)?dias\s+[úu]teis/i);
    const matchPagDias = textoCompleto.match(/pagamento[^.\n]{0,180}?em\s+at[ée]\s+(\d{1,2})\s*(?:\([^)]+\)\s*)?dias(?:\s+([úu]teis|corridos))?\s*(?:ap[óo]s|contados)[^.\n]{0,80}/i);
    const pagEhUteis = Boolean(matchPagDias?.[2] && /[úu]teis/i.test(matchPagDias[2]));
    const detalheFluxoCaixa = (matchRecProv || matchRecDef || matchPagDias)
      ? [
          matchRecProv ? `Recebimento provisório em até ${matchRecProv[1]} dias úteis` : null,
          matchRecDef ? `definitivo em até ${matchRecDef[1]} dias úteis` : null,
          matchPagDias ? `pagamento em até ${matchPagDias[1]} dias${pagEhUteis ? ' úteis' : ''} após o atesto da Nota Fiscal` : null,
        ].filter(Boolean).join(', ') + '. Preveja capital de giro para esse ciclo de validação e entregue relatórios mensais de produtividade para agilizar o atesto do fiscal.'
      : null;

    const percentuaisMulta = [...textoCompleto.matchAll(/multa\s+de\s+([\d,]+%[^.\n;]{0,110})/gi)]
      .map((m) => m[1].replace(/\s+/g, ' ').trim())
      .slice(0, 5);
    const multasDetalhadasTexto = percentuaisMulta.length > 0
      ? `Multas previstas: ${percentuaisMulta.join(' | ')}.`
      : multasEPenalidades;
    
    const secoes: SecaoResumoExplicado = {
      objetoContratacao: {
        oQueOrgaoQuer: `${objetoPrincipal} (Órgão contratante: ${orgao}).`,
        itensDetalhados: itensExtraidos,
        valorGlobalEstimado: valorGlobalResolvido,
      },
      disputaEPrazos: {
        portalDisputa: portalDisputaReal,
        formatoDisputa,
        aberturaSessao: dataAberturaStr,
        prazoLimiteProposta: dataAberturaStr ? `Até a abertura da sessão (${dataAberturaStr})` : fallbackCampoTexto,
        prazoEsclarecimento: dataAberturaStr
          ? `Até 3 dias úteis antes da sessão em ${dataAberturaStr} (Art. 164 da Lei 14.133/2021)`
          : 'Até 3 dias úteis antes da data de abertura do certame (Art. 164 da Lei 14.133/2021)',
        prazoLimiteImpugnacao: dataAberturaStr
          ? `Até 3 dias úteis antes da sessão em ${dataAberturaStr} (Art. 164 da Lei 14.133/2021)`
          : 'Até 3 dias úteis antes da data de abertura do certame (Art. 164 da Lei 14.133/2021)',
        trechoComprovante,
      },
      condicoesEntregaExecucao: {
        prazoEntrega: sanitizarCampo(prazoEntregaExtraido),
        localEntrega: sanitizarCampo(localEntregaExtraido),
        exigeAmostra,
        detalhesAmostra: sanitizarCampo(detalhesAmostra),
        exigeCatalogo,
        detalhesCatalogo: sanitizarCampo(detalhesCatalogo),
        exigeVistoria,
        detalhesVistoria: sanitizarCampo(detalhesVistoria),
      },
      documentosExigidosHabilitacao: {
        juridica: docJuridica.map(sanitizarCampo),
        fiscalTrabalhista: docFiscal.map(sanitizarCampo),
        balancoPatrimonial: sanitizarCampo(balancoPatrimonial),
        exigenciaIndicesContabeis: sanitizarCampo(exigenciaIndicesContabeis),
        atestadoTecnico: sanitizarCampo(atestadoTecnico),
        limiteAtestadoPercentual: sanitizarCampo(limiteAtestadoPercentual),
        tempoMinimoExperiencia: sanitizarCampo(tempoMinimoExperiencia),
        registroConselhoOuAlvara: sanitizarCampo(registroConselhoOuAlvara),
      },
      financeiroEContrato: {
        condicoesPagamento: sanitizarCampo(condicoesPagamento),
        vigenciaContrato: sanitizarCampo(vigenciaContrato),
        criterioReajuste: sanitizarCampo(criterioReajuste),
        garantiaProposta: garantiaProposta ? sanitizarCampo(garantiaProposta) : NAO_EXIGIDO_REAL,
        garantiaContratual: garantiaExec ? sanitizarCampo(garantiaExec) : NAO_EXIGIDO_REAL,
        multasEPenalidades: sanitizarCampo(multasDetalhadasTexto),
      },
      beneficioMeEpp: {
        exclusivoOuCotaMeEpp,
        detalhesMeEpp: !possuiArquivosReaisLidos || emAndamento ? fallbackCampoTexto : detalhesMeEpp,
      },
    };

    const isLoteUnico = /(?:lote\s+[uú]nico|menor\s+pre[cç]o\s+global|pre[cç]o\s+global)/i.test(textoCompleto);

    const prazoPropostaAjustada = extrairSentencaPorRegex(
      textoCompleto,
      /(?:proposta\s+(?:readequada|ajustada|atualizada)|envio\s+da\s+proposta\s+final)[^.\n]{0,140}/i,
      120,
    ) || 'Conforme prazo definido pelo pregoeiro na sessão (regra geral: mín. 2 horas).';
    const planilhaCustosInfo = extrairSentencaPorRegex(
      textoCompleto,
      /(?:planilha\s+(?:detalhada\s+)?de\s+custos|composi[cç][aã]o\s+(?:detalhada\s+)?de\s+custos|\bbdi\b)[^.\n]{0,160}/i,
      140,
    );
    const marcaBruta = extrairSentencaPorRegex(
      textoCompleto,
      /(?:marca\s+de\s+refer[eê]ncia|vedad[ao]\s+(?:a\s+)?indica[cç][aã]o\s+de\s+marca|marca\/modelo|marca\s+ou\s+modelo|similar\s+ou\s+equivalente|equivalente\s+ou\s+superior)[^.\n]{0,140}/i,
      120,
    ) || '';
    const indicacaoMarca = marcaBruta && !/(?:certid[aã]o|regularidade|habilita[cç][aã]o|cnpj|cndt|fgts|inss|fazenda|tribut|na\s+forma\s+da\s+lei)/i.test(marcaBruta)
      ? marcaBruta
      : 'Sem indicação restritiva de marca identificada nos trechos lidos.';

    const trechosLiterais: TrechosLiteraisCapitulos = {
      disputaEPrazos: capDisputa?.formatado || trechoComprovante || null,
      entregaEExecucao: capEntrega?.formatado || null,
      habilitacaoJuridica: capHabJuridica?.formatado || null,
      regularidadeFiscal: capFiscal?.formatado || null,
      qualificacaoEconomica: capEconomica?.formatado || null,
      qualificacaoTecnica: capTecnica?.formatado || null,
      pagamentoEContrato: [capPagamento?.formatado, capVigencia?.formatado, capSancoes?.formatado].filter(Boolean).join('\n\n') || null,
    };

    const resumoFinanceiroObjeto = [
      valorGlobalResolvido
        ? `Valor de referência global: R$ ${valorGlobalResolvido.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}${mediaMensalReal ? ` (média de R$ ${mediaMensalReal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês)` : ''}.`
        : 'Valor estimado não informado nos documentos analisados.',
      dotacoesEncontradas.length > 0 ? `Divisão orçamentária por unidade/dotação: ${dotacoesEncontradas.join('; ')}.` : null,
      volumesMensais.length > 0 ? `Volumes operacionais previstos: ${volumesMensais.join(' | ')}.` : null,
    ].filter(Boolean).join(' ');

    const alertasOperacionaisTexto = [
      alertaMaoObraPresencial,
      alertaSubcontratacao,
      alertaEquipamentosInsumos,
    ].filter(Boolean).join(' ');

    const explicacaoProfessor: ExplicacaoProfessorCompleta = {
      bloco1ObjetoPratico: {
        titulo: '1. O que o órgão quer contratar na prática e divisão financeira',
        resumoDidatico: `${orgao} pretende contratar: ${objetoPrincipal}. ${itensExtraidos.length > 0 ? `Foram mapeados ${itensExtraidos.length} item(ns) oficial(is).` : 'Itens descritos no corpo do Projeto Básico/Termo de Referência.'} Critério: ${isLoteUnico ? 'Lote Único / Preço Global (exige cotação completa do grupo)' : (notice?.judgmentCriterion || 'Menor Preço por Item')}. ${resumoFinanceiroObjeto} Marca/Modelo: ${indicacaoMarca}`,
        referenciaFonte: possuiArquivosReaisLidos ? 'Edital / Projeto Básico (Objeto, Volumes e Dotação Orçamentária)' : 'Metadados oficiais do PNCP (PDF não lido)',
      },
      bloco2DisputaEPrazos: {
        titulo: '2. Como funciona a disputa e quais são os prazos fatais',
        resumoDidatico: `Modalidade ${notice?.modality || 'Licitação'} no portal ${notice?.source || 'Oficial'} (${modoDisputaTexto}). Abertura: ${dataAberturaStr || 'Não consta neste documento específico (se este arquivo for apenas o Projeto Básico/Termo de Referência, verifique a data da sessão no Aviso de Contratação do portal)'}. Prazo fatal para pedidos de esclarecimento e impugnação: até 3 dias úteis antes da abertura (Art. 164 da Lei 14.133/2021). Após a fase de lances, envio de proposta ajustada/planilha: ${prazoPropostaAjustada}`,
        referenciaFonte: capDisputa?.referencia || (possuiArquivosReaisLidos ? 'Capítulo da Sessão Pública / Lances' : 'Pendente leitura integral do PDF'),
      },
      bloco3HabilitacaoCompleta: {
        titulo: 'Requisitos de Habilitação',
        resumoDidatico: `Jurídica (Art. 66): ${docJuridica.join('; ')}. Fiscal/Trabalhista (Art. 68): ${docFiscal.join('; ')}. Econômico-Financeira (Art. 69): Balanço: ${balancoPatrimonial}; Índices/Capital: ${exigenciaIndicesContabeis}. Técnica (Art. 67): ${atestadoTecnico} (${limiteAtestadoPercentual}; ${tempoMinimoExperiencia}; Conselho/Alvará: ${registroConselhoOuAlvara}).`,
        referenciaFonte: [capHabJuridica?.referencia, capFiscal?.referencia, capEconomica?.referencia, capTecnica?.referencia].filter(Boolean).join(' · ') || (possuiArquivosReaisLidos ? 'Capítulo de Habilitação' : 'Regra padrão Lei 14.133/2021 (confirmar no PDF)'),
      },
      bloco4GarantiasECustosOcultos: {
        titulo: '4. Alertas operacionais, equipe, equipamentos e custos ocultos',
        resumoDidatico: `${alertasOperacionaisTexto ? `${alertasOperacionaisTexto} ` : ''}Garantias: ${garantiaContratual}. Planilha de Custos / BDI: ${planilhaCustosInfo || (possuiArquivosReaisLidos ? 'Não há exigência expressa de planilha aberta de BDI localizada automaticamente' : NAO_ESPECIFICADO)}. Vistoria técnica: ${detalhesVistoria}. Amostra / Prova de Conceito: ${detalhesAmostra}. Catálogo: ${detalhesCatalogo}.`,
        referenciaFonte: possuiArquivosReaisLidos ? 'Obrigações da Contratada, Subcontratação, Garantias e Termo de Referência' : 'Pendente leitura integral do PDF',
      },
      bloco5EntregaPagamentoVigenciaPenalidades: {
        titulo: '5. Execução, recebimento, pagamento (fluxo de caixa), vigência e multas',
        resumoDidatico: `Prazo de entrega/início: ${prazoEntregaExtraido}. Local: ${localEntregaExtraido}. ${detalheFluxoCaixa || `Pagamento: ${condicoesPagamento}.`} Vigência: ${vigenciaContrato}. Reajuste: ${criterioReajuste}. ${multasDetalhadasTexto}`,
        referenciaFonte: [capEntrega?.referencia, capPagamento?.referencia, capVigencia?.referencia, capSancoes?.referencia].filter(Boolean).join(' · ') || (possuiArquivosReaisLidos ? 'Recebimento, Pagamento, Vigência e Sanções' : 'Pendente leitura integral do PDF'),
      },
      bloco6BeneficiosMeEppEstrategia: {
        titulo: '6. Benefícios ME/EPP e estratégia prática',
        resumoDidatico: superaTetoLc123
          ? `${detalhesMeEpp}`
          : `${detalhesMeEpp} ${isConcorrenciaModalidade ? 'Na modalidade Concorrência, o empate ficto é de até 10% para ME/EPP (Arts. 44 e 45 da LC 123/2006).' : 'Lembre-se da preferência do empate ficto (até 5% no pregão — Arts. 44 e 45 da LC 123/2006).'} Prazo de 5 dias úteis para regularização fiscal tardia caso haja restrição em certidão (Art. 43, §1º).`,
        referenciaFonte: possuiArquivosReaisLidos ? 'Regras de Tratamento Diferenciado ME/EPP (LC 123/2006)' : 'Regra geral LC 123/2006 (confirmar no PDF)',
      },
      bloco7PontosCriticosEFormalismo: {
        titulo: '7. Pontos críticos, propriedade intelectual e formalismo moderado',
        resumoDidatico: [
          alertaPropriedadeIntelectual,
          vicios.length > 0
            ? `Atenção máxima: foram localizadas ${vicios.length} cláusula(s) potencialmente restritiva(s): ${vicios.map((v) => `${v.titulo} (${v.arquivoOrigem}, Pág. ${v.pagina})`).join('; ')}.`
            : (possuiArquivosReaisLidos
              ? 'Nenhuma das 7 irregularidades automáticas clássicas foi disparada, mas confira atentamente o Termo de Referência quanto a prazos, equipe presencial e exigências operacionais.'
              : 'Auditoria jurídica completa pendente: anexe o PDF integral do edital e do Termo de Referência antes de precificar para não assumir riscos ocultos.'),
          'Em falhas formais sanáveis na sessão, invoque o Art. 64 da Lei 14.133/2021 e o Acórdão 1.211/2021-TCU (diligência de condição pré-existente).',
        ].filter(Boolean).join(' '),
        referenciaFonte: vicios.length > 0 ? vicios.map((v) => `${v.arquivoOrigem} | Pág. ${v.pagina}`).join(' · ') : (possuiArquivosReaisLidos ? 'Auditoria Integral dos Documentos' : 'Leitura Pendente'),
      },
    };

    const resumoExplicado = [
      `1. O QUE O ÓRGÃO CONTRATA: ${explicacaoProfessor.bloco1ObjetoPratico.resumoDidatico}`,
      `2. DISPUTA E PRAZOS: ${explicacaoProfessor.bloco2DisputaEPrazos.resumoDidatico}`,
      `3. HABILITAÇÃO COMPLETA: ${explicacaoProfessor.bloco3HabilitacaoCompleta.resumoDidatico}`,
      `4. GARANTIAS E CUSTOS: ${explicacaoProfessor.bloco4GarantiasECustosOcultos.resumoDidatico}`,
      `5. ENTREGA, PAGAMENTO E CONTRATO: ${explicacaoProfessor.bloco5EntregaPagamentoVigenciaPenalidades.resumoDidatico}`,
    ].join('\n\n');

    const fichaDet: ExtractedSpecsFicha = {
      resumoExplicado,
      explicacaoProfessor,
      trechosLiterais,
      possuiArquivosReaisLidos,
      secoes,
      itensDetalhados: itensExtraidos,
      disputaEExecucao: {
        disputaRemota,
        modoDisputaTexto,
        execucaoOuEntrega,
        exigeVistoria,
        exigeAmostra,
        trechoComprovante,
      },
      habilitacaoCompleta: {
        juridica: docJuridica,
        fiscalTrabalhista: docFiscal,
        economicoFinanceira: [balancoPatrimonial, exigenciaIndicesContabeis].filter((x) => x !== NAO_EXIGIDO && x !== NAO_ESPECIFICADO && x !== NAO_EXIGIDO_REAL && x !== NAO_ESPECIFICADO_REAL),
        qualificacaoTecnica: [atestadoTecnico, tempoMinimoExperiencia, registroConselhoOuAlvara].filter((x) => x !== NAO_EXIGIDO && x !== NAO_ESPECIFICADO && x !== NAO_EXIGIDO_REAL && x !== NAO_ESPECIFICADO_REAL),
        limiteAtestadoPercentual,
      },
      prazosECondicoes: {
        aberturaSessao: dataAberturaStr,
        prazoImpugnacao: secoes.disputaEPrazos.prazoLimiteImpugnacao,
        prazoEntregaOuExecucao: prazoEntregaExtraido,
        localEntrega: localEntregaExtraido,
        prazoPagamento: condicoesPagamento,
        vigenciaContrato,
      },
      pontosDeAtencaoERiscos: (() => {
        const extras: Array<{
          titulo: string;
          gravidade: 'ALTO' | 'MEDIO' | 'BAIXO';
          baseLegal: string;
          arquivoOrigem: string;
          pagina: number | string;
          trechoLiteral: string;
          explicacaoSimples: string;
          acaoRecomendada: string;
        }> = [];

        const pushInvestigacao = (
          regex: RegExp,
          titulo: string,
          gravidade: 'ALTO' | 'MEDIO' | 'BAIXO',
          baseLegal: string,
          explicacaoSimples: string,
          acaoRecomendada: string,
        ) => {
          const m = textoCompleto.match(regex);
          if (!m || m.index === undefined) return;
          const antes = textoCompleto.slice(0, m.index);
          const pags = [...antes.matchAll(/\[P[aá]gina\s+(\d+)\s+de\s+([^\]]+)\]/gi)];
          const ultimaPag = pags.length > 0 ? pags[pags.length - 1] : null;
          const trecho = textoCompleto.slice(Math.max(0, m.index - 40), Math.min(textoCompleto.length, m.index + m[0].length + 180)).replace(/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3,15}\s*[–-]\s+/g, '').replace(/\s*[–-]\s*CL[ÁA]USULA\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]+[–-]?\s*$/gi, '').replace(/\s+/g, ' ').trim();
          extras.push({
            titulo,
            gravidade,
            baseLegal,
            arquivoOrigem: ultimaPag ? ultimaPag[2].trim() : 'Edital / Termo de Referencia',
            pagina: ultimaPag ? Number(ultimaPag[1]) || ultimaPag[1] : 'Conforme edital',
            trechoLiteral: trecho,
            explicacaoSimples,
            acaoRecomendada,
          });
        };

        if (garPropRes.exige) {
          pushInvestigacao(
            new RegExp('(?:garantia\\s+(?:de|da)\\s+proposta|cau[cç][aã]o)[^.\\n]{0,120}', 'i'),
            'Exigência Elevada: Garantia de Proposta / Caução Prévia',
            'ALTO',
            'Art. 58 da Lei 14.133/2021 (limitada a 1% do valor estimado)',
            'O edital exige garantia financeira previa para participacao. Verifique o valor a imobilizar (caucao, seguro-garantia ou fianca bancaria) antes de entrar na disputa.',
            'Provisionar seguro-garantia ou caucao antes da sessao e conferir se o percentual nao ultrapassa 1%.'
          );
        }

        pushInvestigacao(
          new RegExp('(?:lote\\s+[uú]nico|menor\\s+pre[cç]o\\s+global)[^.\\n]{0,120}', 'i'),
          'Atencao: Julgamento em Lote Unico / Preco Global',
          'MEDIO',
          'Súmula nº 247 do TCU e Art. 40, § 3º da Lei nº 14.133/2021',
          'A contratacao agrupa o objeto em lote unico. Quando os servicos ou itens forem divisiveis sem perda tecnica, a ausencia de justificativa no ETP pode restringir a competicao.',
          'Conferir no Estudo Tecnico Preliminar se ha justificativa tecnica para o nao parcelamento.'
        );

        if (exigeAmostra) {
          pushInvestigacao(
            new RegExp('(?:prova\\s+de\\s+conceito|amostra\\s+t[eé]cnica|demonstra[cç][aã]o\\s+(?:do\\s+sistema|de\\s+funcionalidades))[^.\\n]{0,120}', 'i'),
            'Exigência Elevada: Prova de Conceito / Amostra',
            'ALTO',
            'Art. 17, paragrafo 3o e Art. 41, II da Lei 14.133/2021',
            'O certame preve demonstracao pratica ou prova de conceito. Verifique se os criterios sao objetivos, se o prazo e suficiente e se nao exige sistema totalmente customizado antes da contratacao.',
            'Conferir o roteiro de avaliacao da POC e o prazo concedido ao primeiro colocado.'
          );
        }

        pushInvestigacao(
          new RegExp('(?:planilha\\s+(?:detalhada\\s+)?de\\s+custos|composi[cç][aã]o\\s+(?:detalhada\\s+)?de\\s+custos|exequibilidade\\s+da\\s+proposta)[^.\\n]{0,120}', 'i'),
          'Exigência Elevada: Planilha Detalhada de Custos e Exequibilidade',
          'MEDIO',
          'Art. 59 da Lei 14.133/2021',
          'O edital exige detalhamento analitico de composicao de custos ou demonstracao de exequibilidade. Erros na planilha podem gerar desclassificacao se nao houver diligencia.',
          'Estruturar previamente a planilha aberta de custos, encargos, tributos e BDI.'
        );

        pushInvestigacao(
          new RegExp('(?:dilig[eê]ncia|complementa[cç][aã]o\\s+de\\s+document|saneamento\\s+de\\s+falha)[^.\\n]{0,120}', 'i'),
          'Ponto Positivo: Previsao de Diligencia e Formalismo Moderado',
          'BAIXO',
          'Art. 64 da Lei 14.133/2021 e Acordao 1.211/2021-Plenario TCU',
          'O edital preve abertura para diligencia e saneamento de falhas formais ou documentacao complementar que comprove condicao preexistente.',
          'Usar esta cláusula como defesa caso haja erro formal sanável na habilitação.'
        );

        const diasUteisTotaisCaixa =
          (matchRecProv ? Number(matchRecProv[1]) : 0) +
          (matchRecDef ? Number(matchRecDef[1]) : 0) +
          (matchPagDias ? (pagEhUteis ? Number(matchPagDias[1]) : Math.round(Number(matchPagDias[1]) * 0.72)) : 0);
        const diasCorridosEstCaixa = Math.round(diasUteisTotaisCaixa * 1.4);
        if (diasCorridosEstCaixa >= 45) {
          pushInvestigacao(
            new RegExp('(?:pagamento[^.\\n]{0,140}?dias|recebimento\\s+definitivo[^.\\n]{0,140}?dias)', 'i'),
            `Risco Financeiro: Ciclo Longo de Caixa (~${diasCorridosEstCaixa} dias corridos até o pagamento)`,
            'ALTO',
            'Art. 92, V e VI da Lei nº 14.133/2021',
            `Somando recebimento provisório, definitivo e pagamento (${[
              matchRecProv ? `${matchRecProv[1]}d úteis provisório` : null,
              matchRecDef ? `${matchRecDef[1]}d úteis definitivo` : null,
              matchPagDias ? `${matchPagDias[1]}d${pagEhUteis ? ' úteis' : ''} pagamento` : null,
            ].filter(Boolean).join(' + ')}), o recebimento da primeira fatura pode levar cerca de ${diasCorridosEstCaixa} dias corridos após o mês executado.`,
            'Provisionar capital de giro mínimo de 2 a 3 meses de operação na planilha de BDI/custos antes de dar lance.'
          );
        }

        return [
          ...vicios.map((v) => ({
            titulo: v.titulo,
            gravidade: v.gravidade,
            baseLegal: v.fundamentoLegal,
            arquivoOrigem: v.arquivoOrigem,
            pagina: v.pagina,
            trechoLiteral: v.trechoLiteral,
            explicacaoSimples: v.explicacaoSimples,
            acaoRecomendada: v.acaoRecomendada,
          })),
          ...extras,
        ];
      })(),
      auditoria: auditoriaResultado,
    };

    fichaDet.analisePrincipiologica = this.construirAnalisePrincipiologicaDeterministica(fichaDet, textoCompleto);
    fichaDet.tipoEmpresaParticipacao = this.construirTipoEmpresaParticipacao(fichaDet, textoCompleto, notice);
    fichaDet.qualificacaoTecnicaDetalhada = this.construirQualificacaoTecnicaDetalhada(fichaDet, textoCompleto);
    fichaDet.montagemPlanilha = this.construirMontagemPlanilha(fichaDet, textoCompleto);
    return fichaDet;
  }

  private static construirTipoEmpresaParticipacao(
    ficha: ExtractedSpecsFicha,
    texto: string,
    notice: any,
  ): NonNullable<ExtractedSpecsFicha['tipoEmpresaParticipacao']> {
    const valorEditalPorte = Number(notice?.estimatedValue || 0);
    const superaTeto48M = valorEditalPorte > 4800000;
    const isConcorrenciaPorte = /concorr[êe]ncia/i.test(String(notice?.modality || ''));
    const anexosTextoPorte = Array.isArray(notice?.attachments)
      ? notice.attachments.map((att: any) => String(att?.titulo || att?.fileName || att?.name || '')).join(' ')
      : '';
    const refExclPorte = `${notice?.object || ''} ${notice?.title || ''} ${anexosTextoPorte}`;
    const exclPorTitulo = !superaTeto48M && /\b(?:exclusiv[oa]\s*(?:para\s*)?me\s*[-/]?\s*epp|me\s*[-/]\s*epp(?:\.pdf)?|licita[cç][aã]o\s+exclusiva\s+me)\b/i.test(refExclPorte);
    const temNegacaoPorte = /(?:n[ãa]o\s+(?:ser[áa]\s+)?exclusiv[oa]\s+(?:para|a)\s+(?:me|epp|microempresa)|licita[cç][aã]o\s+de\s+ampla\s+concorr[êe]ncia|participa[cç][aã]o\s+ampla\s+e\s+irrestrita)/i.test(texto);
    const exclusivo80k = !superaTeto48M && (
      exclPorTitulo ||
      (!temNegacaoPorte && (valorEditalPorte <= 0 || valorEditalPorte <= 80000) && /(?:exclusiv[oa]\s+para\s+(?:me|epp|microempresa)|at[eé]\s+r\$\s*80\.?000|art\.?\s*48,?\s*(?:inciso\s*)?i\b)/i.test(texto))
    );
    const temNegacaoCota25 = /(?:cota\s+reservada[^.\n]{0,80}(?:n[aã]o\s+(?:se\s+aplica|aplicad[oa]|haver[aá]|previst[oa])|incompatibilidade\s+t[eé]cnica|afastad[oa])|(?:n[aã]o\s+(?:se\s+aplica|haver[aá])|sem)\s+cota\s+reservada)/i.test(texto);
    const cota25 = !superaTeto48M && !temNegacaoCota25 && /(?:cota\s+reservada\s+(?:de\s+at[eé]\s+25%|para\s+me|para\s+micro)|art\.?\s*48,?\s*(?:inciso\s*)?iii\b)/i.test(texto);
    const regimePorte = superaTeto48M
      ? 'Ampla Concorrência (acima de R$ 4.800.000,00 — benefícios ME/EPP vedados pelo Art. 4º, § 2º da Lei 14.133/2021)'
      : exclusivo80k
        ? 'Licitação Exclusiva para MEI, ME e EPP (LC nº 123/2006, Art. 48, I)'
        : cota25
          ? 'Ampla Concorrência com Cota Reservada de até 25% para ME/EPP (LC nº 123/2006)'
          : 'Ampla Concorrência (MEI, ME, EPP, médias e grandes empresas podem participar)';

    const regrasMeEpp: string[] = superaTeto48M
      ? [
          'Benefícios da LC 123/2006 NÃO se aplicam nesta licitação: valor estimado acima de R$ 4.800.000,00 (Art. 4º, § 2º da Lei nº 14.133/2021).',
          'Não há empate ficto nem exclusividade/cota reservada para ME/EPP neste certame.',
        ]
      : [
          isConcorrenciaPorte
            ? 'Empate ficto (margem de até 10% na modalidade Concorrência para ME/EPP cobrir a melhor proposta, Arts. 44 e 45 da LC 123/2006).'
            : 'Empate ficto (margem de até 5% no pregão para ME/EPP cobrir o menor lance, Arts. 44 e 45 da LC 123/2006).',
          'Regularização fiscal tardia: prazo de 5 dias úteis (prorrogável por mais 5) para regularizar certidão fiscal/trabalhista vencida caso vença a disputa.',
          'Enquadramento válido apenas se a receita bruta no ano-calendário não ultrapassar os limites legais da LC 123/2006 (Art. 4º da Lei 14.133/2021).',
        ];

    const objResumo = String(notice?.object || ficha.secoes?.objetoContratacao?.oQueOrgaoQuer || '').slice(0, 140);
    const ramoAtividadeCompativel = `O contrato social e o CNAE da empresa precisam comprovar atividade compatível com o objeto: ${objResumo || 'conforme especificações do edital'}.`;

    const sentencasConsorcio = [...texto.matchAll(/[^.\n]{0,140}cons[oó]rcio[s]?[^.\n]{0,180}/gi)];
    const ehBoilerplateAutorProjeto = (s: string) => /(?:autor\s+do\s+projeto|elabora[cç][aã]o\s+do\s+projeto|anteprojeto|projeto\s+b[aá]sico|projeto\s+executivo|art\.?\s*14\b)/i.test(s);
    const matchConsGeral = sentencasConsorcio.find((m) => !ehBoilerplateAutorProjeto(m[0])) || sentencasConsorcio[0] || null;
    const refConsorcio = matchConsGeral?.index !== undefined ? this.localizarPaginaEArquivo(texto, matchConsGeral.index) : 'Edital / Regras de Participação';
    const trechoCons = matchConsGeral ? limparFormatacaoTexto(matchConsGeral[0]) : '';
    const rxConsVedado = /(?:vedad[oa]|proibid[oa]|n[aã]o\s+ser[aá]\s+permitid[oa]|n[aã]o\s+ser[aá]\s+admitid[oa]|n[aã]o\s+poder[aã]o\s+participar)[^.\n]{0,80}cons[oó]rcio|cons[oó]rcio[^.\n]{0,80}(?:vedad[oa]|proibid[oa]|n[aã]o\s+ser[aá]\s+admitid[oa]|n[aã]o\s+ser[aá]\s+permitid[oa])/i;
    const rxConsPermitido = /(?:permitid[oa]|admitid[oa]|poder[aã]o\s+participar)[^.\n]{0,80}cons[oó]rcio|cons[oó]rcio[^.\n]{0,80}(?:permitid[oa]|admitid[oa])/i;
    const consVedado = sentencasConsorcio.some((m) => !ehBoilerplateAutorProjeto(m[0]) && rxConsVedado.test(m[0]));
    const consPermitido = !consVedado && sentencasConsorcio.some((m) => !ehBoilerplateAutorProjeto(m[0]) && rxConsPermitido.test(m[0]));
    const hasJustCons = /(?:justificativa|etp|estudo\s+t[eé]cnico)[^.\n]{0,120}cons[oó]rcio/i.test(texto);

    const mCoop = texto.match(/(?:cooperativa[s]?|oscip)[^.\n]{0,200}/i);
    const refCoop = mCoop?.index !== undefined ? this.localizarPaginaEArquivo(texto, mCoop.index) : 'Edital / Regras de Participação';
    const coopVedada = /(?:vedad[oa]|proibid[oa]|n[aã]o\s+poder[aã]o\s+participar)[^.\n]{0,80}(?:cooperativa|oscip)/i.test(texto);

    const mEstr = texto.match(/(?:empresa[s]?\s+estrangeira[s]?|tradu[cç][aã]o\s+(?:livre|juramentada)|apostilad[oa])[^.\n]{0,200}/i);
    const refEstr = mEstr?.index !== undefined ? this.localizarPaginaEArquivo(texto, mEstr.index) : 'Edital / Disputa';

    return {
      regimePorte,
      regrasMeEpp,
      ramoAtividadeCompativel,
      consorcio: {
        status: consVedado ? 'VEDADO' : consPermitido ? 'PERMITIDO' : 'NAO_ESPECIFICADO',
        detalhe: consVedado
          ? (trechoCons || 'Edital veda participação em consórcio.')
          : consPermitido
            ? (trechoCons || 'Participação em consórcio permitida nos termos do Art. 15 da Lei 14.133/2021.')
            : 'Sem vedação expressa localizada — aplica-se a regra geral do Art. 15 da Lei 14.133/2021 (consórcio admitido).',
        alertaSemJustificativa: consVedado && !hasJustCons,
        referencia: refConsorcio,
      },
      cooperativasOscip: {
        status: coopVedada ? 'Vedadas' : mCoop ? 'Com regras específicas' : 'Conforme legislação vigente (Art. 16 da Lei 14.133/2021)',
        detalhe: mCoop
          ? limparFormatacaoTexto(mCoop[0])
          : 'Cooperativas podem participar se atenderem aos requisitos do Art. 16 da Lei 14.133/2021; OSCIPs seguem vedações legais de atuação comercial.',
        referencia: refCoop,
      },
      empresasEstrangeiras: {
        detalhe: mEstr
          ? limparFormatacaoTexto(mEstr[0])
          : 'Empresas estrangeiras que não funcionem no país podem apresentar documentos com tradução livre na disputa, exigindo tradução juramentada e apostilamento na assinatura do contrato (Art. 70, parágrafo único).',
        referencia: refEstr,
      },
      impedimentosLegais: [
        'Controladoras, controladas ou coligadas concorrendo entre si (Art. 14, IV da Lei 14.133/2021).',
        'Vínculo com agente público do órgão contratante ou dirigente (Art. 14, § 1º).',
        'Empresas suspensas, impedidas de licitar ou declaradas inidôneas (CEIS/CNEP).',
        'Descumprimento da proibição de trabalho infantil, noturno/perigoso a menores ou trabalho análogo ao escravo (Art. 68, VI).',
      ],
    };
  }

  private static construirQualificacaoTecnicaDetalhada(
    ficha: ExtractedSpecsFicha,
    texto: string,
  ): NonNullable<ExtractedSpecsFicha['qualificacaoTecnicaDetalhada']> {
    const exigenciasHabilitacao = ficha.secoes?.documentosExigidosHabilitacao?.atestadoTecnico || NAO_ESPECIFICADO;
    const mJust = texto.match(/(?:justificativa|parcela[s]?\s+de\s+maior\s+relev[âa]ncia|estudo\s+t[eé]cnico\s+preliminar)[^.\n]{10,200}/i);
    const justificativaEtpTr = mJust
      ? limparFormatacaoTexto(mJust[0])
      : 'Não foi localizada motivação técnica expressa no ETP/TR detalhando a escolha das parcelas de maior relevância.';

    const vicioTemporal = (ficha.auditoria?.apontamentos || []).find((a) => a.id === 'vicio-atestado-temporal');
    const temPreferencia12MesesDiligencia = /(?:inexequibilidade|planilha|nota[s]?\s+fisca(?:l|is)|cota[cç][aã]o|dilig[êe]ncia)[^.\n]{0,180}(?:12\s*meses|doze\s*meses|recente[s]?)/i.test(texto);

    let resumoClaro = 'O edital não impõe tempo mínimo de existência da empresa nem limitação temporal ilegal para atestados na habilitação.';
    if (vicioTemporal) {
      resumoClaro = `ALERTA DE NULIDADE (Art. 67 da Lei 14.133/2021 e Súmula 262 do TCU): ${vicioTemporal.explicacaoSimples}`;
    } else if (temPreferencia12MesesDiligencia) {
      resumoClaro = 'A menção a "preferencialmente últimos 12 meses" aparece apenas na diligência de exequibilidade de preços — NÃO é exigência de habilitação técnica. Contratos e cotações de mercado também são aceitos para comprovar seu preço.';
    }

    return {
      exigenciasHabilitacao,
      justificativaEtpTr,
      tempoComercializacaoOuAtestado: {
        exigeNaHabilitacao: Boolean(vicioTemporal),
        apareceApenasNaDiligenciaPreco: !vicioTemporal && temPreferencia12MesesDiligencia,
        resumoClaro,
        alertaNulidade: Boolean(vicioTemporal),
      },
    };
  }

  private static construirMontagemPlanilha(
    ficha: ExtractedSpecsFicha,
    texto: string,
  ): NonNullable<ExtractedSpecsFicha['montagemPlanilha']> {
    const temPlanilha = /(?:planilha\s+(?:de\s+custos|de\s+forma[çc][aã]o\s+de\s+pre[cç]os|aberta)|composi[cç][aã]o\s+de\s+custos|bdi)/i.test(texto);
    const objetoTexto = String((ficha as any).objetoResumido || (ficha as any).objeto || texto.slice(0, 1200));
    const ehSaasOuSistema = /\b(?:saas|software|licenciamento\s+de\s+software|hospedagem\s+em\s+nuvem|sistema\s+(?:informatizado|de\s+gest[aã]o|erp|web|eletr[oô]nico\s+de)|desenvolvimento\s+de\s+sistemas?|plataforma\s+digital|computa[cç][aã]o\s+em\s+nuvem)\b/i.test(objetoTexto);

    const estruturaItens: Array<{ titulo: string; componentes: string[] }> = [];
    if (ehSaasOuSistema) {
      estruturaItens.push({
        titulo: 'Implantação, Migração e Treinamento',
        componentes: ['Equipe técnica de implantação', 'Deslocamento e hospedagem (se presencial)', 'Treinamento e capacitação', 'Testes e validação', 'Encargos e tributos'],
      });
      estruturaItens.push({
        titulo: 'Mensalidade / Sustentação do Sistema',
        componentes: ['Infraestrutura em nuvem e armazenamento', 'Licenciamento de usuários', 'Suporte técnico e manutenção', 'Backups e segurança', 'Leitura digital de documentos e assinaturas (se previstos)', 'Encargos e tributos'],
      });
    } else {
      estruturaItens.push({
        titulo: 'Composição de Custos do Objeto',
        componentes: ['Custo direto de aquisição ou execução', 'Frete, logística e seguros', 'Mão de obra, encargos sociais e trabalhistas', 'Tributos incidentes (PIS, COFINS, ISS/ICMS)', 'Despesas administrativas e margem de lucro'],
      });
    }

    const mGatilho = texto.match(/[^.\n]{0,120}(?:inexequ[ií]vel|inexequibilidade|50%\s*\(cinquenta|75%\s*\(setenta\s+e\s+cinco)[^.\n]{0,180}/i);
    const gatilhoLimpo = mGatilho ? limparFormatacaoTexto(mGatilho[0]) : '';
    const gatilhoInexequibilidade = gatilhoLimpo.length >= 28
      ? gatilhoLimpo
      : 'Regra da Lei nº 14.133/2021: descontos expressivos (como abaixo de 50% para bens/serviços ou 75% para obras) podem abrir diligência para demonstrar exequibilidade.';

    const mPrazoChat = texto.match(/(?:dilig[êe]ncia|chat|proposta\s+(?:readequada|ajustada)|planilha)[^.\n]{0,100}(\d+\s*(?:\([^)]+\)\s*)?(?:hora[s]?|dia[s]?\s*[uú]teis))/i);
    const prazoRespostaChat = mPrazoChat
      ? limparFormatacaoTexto(mPrazoChat[0])
      : 'Prazo mínimo padrão de 2 horas após convocação do pregoeiro no chat (verificar prorrogação motivada).';

    const permiteCorrecaoErroMaterial = /(?:erro\s+material|erro\s+formal|sem\s+majorar\s+o\s+(?:pre[cç]o|valor)\s+global|saneamento\s+de\s+planilha|art\.?\s*64)/i.test(texto);

    return {
      exigeDecomposicao: temPlanilha || ehSaasOuSistema || (ficha.itensDetalhados?.length || 0) > 1,
      estruturaItens,
      gatilhoInexequibilidade,
      prazoRespostaChat,
      documentosAceitosDiligencia: [
        'Planilha analítica de custos e formação de preços.',
        'Notas fiscais, contratos anteriores ou cotações recentes de fornecedores.',
        'Justificativa técnica de economia de escala, plataforma própria ou estrutura já amortizada.',
      ],
      permiteCorrecaoErroMaterial,
      resumoCorrecaoMaterial: permiteCorrecaoErroMaterial
        ? 'O edital admite o saneamento de erro material ou formal na planilha sem aumentar o valor global proposto (formalismo moderado).'
        : 'Mesmo sem menção expressa, o TCU e o Art. 64 da Lei 14.133/2021 permitem corrigir erros materiais na planilha desde que não majore o preço global.',
    };
  }

  /**
   * Refina extração utilizando IA estritamente aterrada no texto real do PDF (se GEMINI_API_KEY presente)
   */
  private static construirAnalisePrincipiologicaDeterministica(
    ficha: ExtractedSpecsFicha,
    textoReal: string,
  ): AnalisePrincipiologicaCompleta {
    const apontamentos = ficha.auditoria?.apontamentos || [];
    const findVicio = (rx: RegExp) => apontamentos.find((a) => rx.test(`${a.id} ${a.titulo} ${a.trechoLiteral}`));

    const atestadoTxt = ficha.secoes?.documentosExigidosHabilitacao?.atestadoTecnico || 'Não especificado nos arquivos analisados';
    const limitePct = ficha.secoes?.documentosExigidosHabilitacao?.limiteAtestadoPercentual || 'Não especificado';
    const vicioAtestado = findVicio(/atestado|capacidade|t[eé]cnic|marca|cons[oó]rcio/i);
    const trechoAtestado = extrairSentencaPorRegex(textoReal, /(?:atestado|capacidade\s+t[eé]cnica|qualifica[çc][aã]o\s+t[eé]cnica)[^.]{10,220}/i)
      || vicioAtestado?.trechoLiteral
      || 'Sem exigência restritiva localizada ou não especificado nos anexos.';

    const garantiaPropTxt = ficha.secoes?.financeiroEContrato?.garantiaProposta || 'Não exigido nos arquivos analisados';
    const garantiaContTxt = ficha.secoes?.financeiroEContrato?.garantiaContratual || 'Não especificado nos arquivos analisados';
    const garantiaTxt = `Proposta (Art. 58): ${garantiaPropTxt} | Contratual (Arts. 96 a 98): ${garantiaContTxt}`;
    const vicioGarantia = findVicio(/garantia|cau[çc][aã]o|proposta|inexequibilidade/i);
    const trechoGarantia = extrairSentencaPorRegex(textoReal, /(?:garantia\s+da\s+proposta|garantia\s+contratual|cau[çc][aã]o|seguro-garantia)[^.]{10,220}/i)
      || vicioGarantia?.trechoLiteral
      || 'Sem cláusula de caução/garantia localizada nos documentos analisados.';

    const vicioFormal = findVicio(/poc|presencial|formalismo|prazo|vistoria|marca|inexequibilidade|cons[oó]rcio/i);
    const trechoFormal = vicioFormal?.trechoLiteral
      || extrairSentencaPorRegex(textoReal, /(?:prova\s+de\s+conceito|vistoria|reconhecimento\s+de\s+firma|autentica[çc][aã]o|dilig[êe]ncia)[^.]{10,220}/i)
      || 'Nenhuma exigência de formalismo excessivo detectada na leitura automática.';

    const hasJustificativaEtp = /(?:justificativa|estudo\s+t[eé]cnico\s+preliminar|etp|parcela\s+de\s+maior\s+relev[âa]ncia)[^.]{10,200}/i.test(textoReal);
    const totalVicios = apontamentos.length;
    const graves = apontamentos.filter((a) => a.gravidade === 'ALTO').length;

    return {
      atestadoCapacidadeTecnica: {
        titulo: 'Atestado e Capacidade Técnica (Art. 67)',
        oQueExige: atestadoTxt,
        valorOuLimite: limitePct,
        porQueJustificativa: hasJustificativaEtp
          ? 'O órgão menciona justificativa técnica no ETP/TR; conferir se está restrita às parcelas de maior relevância (até 50%).'
          : 'Não foi localizada motivação técnica expressa no ETP/TR justificando exigências ou quantitativos acima do mínimo.',
        justificativaAusente: !hasJustificativaEtp,
        statusConformidade: vicioAtestado ? (vicioAtestado.gravidade === 'ALTO' ? 'IRREGULAR' : 'ALERTA') : 'CONFORME',
        principiosAfetados: vicioAtestado ? ['Competitividade', 'Proporcionalidade', 'Isonomia'] : ['Competitividade', 'Eficiência'],
        trechoLiteral: trechoAtestado,
        referenciaFonte: vicioAtestado ? `${vicioAtestado.arquivoOrigem} | Pág. ${vicioAtestado.pagina}` : 'Edital / TR',
      },
      garantiaCaucao: {
        titulo: 'Garantia e Caução (Arts. 58 e 96 a 98)',
        oQueExige: garantiaTxt,
        valorOuLimite: vicioGarantia ? 'Verificar limite legal (1% proposta / 5% contrato)' : garantiaTxt,
        porQueJustificativa: vicioGarantia
          ? 'Há exigência de garantia/caução ou ônus financeiro com potencial restrição ou sem motivação de risco no ETP.'
          : 'Sem cobrança abusiva de caução prévia ou restrição de modalidade (caução, seguro-garantia ou fiança).',
        justificativaAusente: Boolean(vicioGarantia),
        statusConformidade: vicioGarantia ? (vicioGarantia.gravidade === 'ALTO' ? 'IRREGULAR' : 'ALERTA') : 'CONFORME',
        principiosAfetados: vicioGarantia ? ['Razoabilidade', 'Competitividade', 'Proporcionalidade'] : ['Segurança Jurídica', 'Economicidade'],
        trechoLiteral: trechoGarantia,
        referenciaFonte: vicioGarantia ? `${vicioGarantia.arquivoOrigem} | Pág. ${vicioGarantia.pagina}` : 'Edital / Minuta',
      },
      formalismoERestricoes: {
        titulo: 'Formalismo Excessivo e Restrições (Arts. 9º e 64)',
        oQueExige: vicioFormal ? vicioFormal.titulo : 'Sem exigências burocráticas excessivas identificadas',
        valorOuLimite: vicioFormal ? (vicioFormal.gravidade === 'ALTO' ? 'Restrição grave' : 'Ponto de atenção') : 'Dentro do formalismo moderado',
        porQueJustificativa: vicioFormal
          ? (vicioFormal.explicacaoSimples || 'Exigência cria barreira desproporcional sem ganho real para o interesse público.')
          : 'Regras de habilitação e disputa compatíveis com saneamento/diligência do Art. 64.',
        justificativaAusente: Boolean(vicioFormal),
        statusConformidade: vicioFormal ? (vicioFormal.gravidade === 'ALTO' ? 'IRREGULAR' : 'ALERTA') : 'CONFORME',
        principiosAfetados: vicioFormal ? ['Razoabilidade', 'Competitividade', 'Eficiência'] : ['Eficiência', 'Formalismo Moderado'],
        trechoLiteral: trechoFormal,
        referenciaFonte: vicioFormal ? `${vicioFormal.arquivoOrigem} | Pág. ${vicioFormal.pagina}` : 'Edital / Anexos',
      },
      crivoPrincipios14133: {
        titulo: 'Crivo dos Princípios da Lei nº 14.133/2021 (Art. 5º)',
        oQueExige: totalVicios > 0
          ? `${totalVicios} ponto(s) crítico(s) detectado(s) (${graves} de gravidade ALTA)`
          : 'Nenhuma violação principiológica detectada nos documentos analisados',
        valorOuLimite: graves > 0 ? 'Risco de nulidade / impugnação recomendada' : totalVicios > 0 ? 'Atenção / pedido de esclarecimento' : 'Apto para disputa',
        porQueJustificativa: totalVicios > 0
          ? 'Cláusulas identificadas ferem ou tensionam igualdade, impessoalidade, competitividade, razoabilidade, proporcionalidade ou eficiência.'
          : 'Exigências proporcionais ao objeto, preservando isonomia e ampla concorrência.',
        justificativaAusente: totalVicios > 0,
        statusConformidade: graves > 0 ? 'IRREGULAR' : totalVicios > 0 ? 'ALERTA' : 'CONFORME',
        principiosAfetados: ['Igualdade', 'Impessoalidade', 'Competitividade', 'Razoabilidade', 'Proporcionalidade', 'Eficiência'],
        trechoLiteral: apontamentos[0]?.trechoLiteral || 'Análise principiológica integral concluída sobre os anexos lidos.',
        referenciaFonte: apontamentos[0] ? `${apontamentos[0].arquivoOrigem} | Pág. ${apontamentos[0].pagina}` : 'Todos os anexos lidos',
      },
    };
  }

  private static async refinarExtracaoComIaReal(
    fichaBase: ExtractedSpecsFicha,
    textoReal: string,
  ): Promise<ExtractedSpecsFicha> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.warn('[EditalDeepAnalyzer] GEMINI_API_KEY ausente no servidor: mantendo extração determinística e auditoria de nulidades.');
      return fichaBase;
    }
    fichaBase.analisePrincipiologica = this.construirAnalisePrincipiologicaDeterministica(fichaBase, textoReal);
    if (!fichaBase.possuiArquivosReaisLidos || textoReal.trim().length < 250) {
      return fichaBase;
    }

    try {
      const { GoogleGenerativeAI } = require('@google/generative-ai');
      const genAI = new GoogleGenerativeAI(apiKey);
      const modelos = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-latest'];

      // Map-Reduce: envia o texto integral de todos os anexos em blocos de 240k chars (sem limite fixo de páginas)
      const blocos: string[] = [];
      const TAM_BLOCO = 240000;
      for (let i = 0; i < textoReal.length; i += TAM_BLOCO) {
        blocos.push(textoReal.slice(i, i + TAM_BLOCO));
      }

      const parsed: Record<string, any> = {};
      for (const blocoTexto of blocos) {
        const prompt = `Você é um professor especialista em licitações públicas brasileiras (Lei 14.133/2021 e LC 123/2006) orientando um empresário antes da disputa.
Extraia EXCLUSIVAMENTE as informações literais presentes no texto oficial abaixo, traduzindo o juridiquês para a prática do licitante sem inventar nada.
REGRAS INEGOCIAVEIS:
1. PROIBIDO inventar, presumir, resumir superficialmente ou responder "consulte o edital" / "verifique no anexo". Extraia tudo que o empresário precisa saber de forma prática e definitiva.
2. Se uma informação NÃO estiver expressa neste bloco de texto (por exemplo, se o arquivo for apenas o Projeto Básico sem a data da sessão), diga exatamente o que falta no documento em vez de chutar. Só escreva "Não exigido" se o edital expressamente dispensar o requisito.
3. Cite SEMPRE valores globais, médias mensais, divisão orçamentária por unidade/dotação, volumes mensais/anuais, exigência de equipe presencial diária, proibição de subcontratação, fornecimento/identificação de equipamentos próprios, cessão de propriedade intelectual (ressalvando licenciamento SaaS vs. dados do órgão), recebimento provisório + definitivo + pagamento após atesto (fluxo de caixa), percentuais exatos de multas e sempre o Item/Cláusula (ex: "Item 1.4", "Item 8.1", "Item 14.1").

Retorne exatamente este JSON:
{
  "prazoEntrega": "string",
  "localEntrega": "string",
  "detalhesAmostra": "string",
  "detalhesCatalogo": "string",
  "detalhesVistoria": "string",
  "balancoPatrimonial": "string",
  "exigenciaIndicesContabeis": "string",
  "atestadoTecnico": "string",
  "limiteAtestadoPercentual": "string",
  "tempoMinimoExperiencia": "string",
  "registroConselhoOuAlvara": "string",
  "condicoesPagamento": "string",
  "vigenciaContrato": "string",
  "criterioReajuste": "string",
  "garantiaProposta": "string (Garantia da Proposta / Caucao Art. 58, se exigida em qualquer anexo)",
  "garantiaContratual": "string (Garantia de Execucao Contratual Art. 96)",
  "multasEPenalidades": "string",
  "bloco1ObjetoPratico": { "resumoDidatico": "O que o órgão quer contratar na prática, itens/lotes, critério de julgamento, lote único vs por item, valor estimado e indicação de marca/modelo", "referenciaFonte": "Arquivo | Pág. | Item" },
  "bloco2DisputaEPrazos": { "resumoDidatico": "Portal oficial, modo de disputa, data/hora, prazo de esclarecimento/impugnação Art. 164 e prazo pós-lance para proposta ajustada e planilha", "referenciaFonte": "Arquivo | Pág. | Item" },
  "bloco3HabilitacaoCompleta": { "resumoDidatico": "Habilitação jurídica Art. 66, fiscal/trabalhista Art. 68, econômico-financeira Art. 69 (balanço, índices, capital/PL mínimo) e técnica Art. 67 (atestado, % mínimo, conselho, RT)", "referenciaFonte": "Arquivo | Pág. | Item" },
  "bloco4GarantiasECustosOcultos": { "resumoDidatico": "Garantia de proposta/caução Art. 58, garantia contratual Art. 96, planilha de custos/BDI, vistoria Art. 63 e amostra/POC", "referenciaFonte": "Arquivo | Pág. | Item" },
  "bloco5EntregaPagamentoVigenciaPenalidades": { "resumoDidatico": "Prazo/local de entrega ou execução remota, condições de pagamento, vigência do contrato/ata, índice de reajuste e multas", "referenciaFonte": "Arquivo | Pág. | Item" },
  "bloco6BeneficiosMeEppEstrategia": { "resumoDidatico": "Exclusividade até R$ 80 mil, cota reservada 25%, empate ficto e regularização tardia da LC 123/2006", "referenciaFonte": "Arquivo | Pág. | Item" },
  "bloco7PontosCriticosEFormalismo": { "resumoDidatico": "O que pode inabilitar na prática, cláusulas restritivas com trecho literal e abertura para diligência pelo Art. 64 e Acórdão 1.211/2021-TCU", "referenciaFonte": "Arquivo | Pág. | Item" },
  "analisePrincipiologica": {
    "atestadoCapacidadeTecnica": { "oQueExige": "string", "valorOuLimite": "string", "porQueJustificativa": "Qual justificativa técnica consta no ETP/TR para essa exigência (ou informe se está ausente)", "justificativaAusente": false, "statusConformidade": "CONFORME | ALERTA | IRREGULAR", "principiosAfetados": ["Competitividade", "Proporcionalidade"], "trechoLiteral": "string", "referenciaFonte": "Arquivo | Pág. | Item" },
    "garantiaCaucao": { "oQueExige": "Garantia da proposta (Art. 58) e/ou contratual (Art. 96-98)", "valorOuLimite": "Percentual ou valor exato", "porQueJustificativa": "Por que exige e se permite escolha de modalidade (caução, seguro, fiança)", "justificativaAusente": false, "statusConformidade": "CONFORME | ALERTA | IRREGULAR", "principiosAfetados": ["Razoabilidade", "Competitividade"], "trechoLiteral": "string", "referenciaFonte": "Arquivo | Pág. | Item" },
    "formalismoERestricoes": { "oQueExige": "Exigências formais, prazos exíguos, POC presencial, vistoria ou vedação a consórcio", "valorOuLimite": "Impacto prático na disputa", "porQueJustificativa": "Se há motivação legítima ou excesso de formalismo (Art. 9º e Art. 64)", "justificativaAusente": false, "statusConformidade": "CONFORME | ALERTA | IRREGULAR", "principiosAfetados": ["Eficiência", "Razoabilidade"], "trechoLiteral": "string", "referenciaFonte": "Arquivo | Pág. | Item" },
    "crivoPrincipios14133": { "oQueExige": "Síntese do cumprimento dos princípios da Lei 14.133/2021 (Art. 5º)", "valorOuLimite": "Veredito objetivo", "porQueJustificativa": "Avaliação sobre igualdade, impessoalidade, competitividade, razoabilidade, proporcionalidade e eficiência", "justificativaAusente": false, "statusConformidade": "CONFORME | ALERTA | IRREGULAR", "principiosAfetados": ["Igualdade", "Impessoalidade", "Competitividade", "Razoabilidade", "Proporcionalidade", "Eficiência"], "trechoLiteral": "string", "referenciaFonte": "Arquivo | Pág. | Item" }
  },
  "parecerExecutivoCompleto": "Resumo explicativo completo para o licitante cobrindo os 7 pontos acima com clareza"
}

TEXTO OFICIAL DO EDITAL:
${blocoTexto}`;

        let result: any = null;
        let lastModelErr: any = null;
        for (const modelName of modelos) {
          try {
            const model = genAI.getGenerativeModel({
              model: modelName,
              generationConfig: { responseMimeType: 'application/json' },
            });
            result = await Promise.race([
              model.generateContent(prompt),
              new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT_IA_EXTRACAO')), 45000)),
            ]);
            break;
          } catch (mErr: any) {
            lastModelErr = mErr;
          }
        }
        if (!result) throw lastModelErr || new Error('GEMINI_MODELS_UNAVAILABLE');

        const rawJson = String(result?.response?.text?.() || '').trim();
        const parte = JSON.parse(rawJson);
        if (parte?.analisePrincipiologica && typeof parte.analisePrincipiologica === 'object') {
          parsed.analisePrincipiologica = { ...(parsed.analisePrincipiologica || {}), ...parte.analisePrincipiologica };
        }
        for (const [k, v] of Object.entries(parte || {})) {
          if (typeof v === 'string' && v.trim().length > 3 && !v.includes('Não especificado')) {
            parsed[k] = parsed[k] && !String(parsed[k]).includes(v.trim()) ? `${parsed[k]} | ${v.trim()}` : v.trim();
          } else if (v && typeof v === 'object' && typeof (v as any).resumoDidatico === 'string') {
            const resumo = String((v as any).resumoDidatico || '').trim();
            const ref = String((v as any).referenciaFonte || '').trim();
            if (resumo.length > 10 && !resumo.includes('Não especificado')) {
              if (!parsed[k] || String(parsed[k].resumoDidatico || '').length < 60) {
                parsed[k] = { resumoDidatico: resumo, referenciaFonte: ref || 'Edital Oficial' };
              } else if (ref && !parsed[k].referenciaFonte.includes(ref)) {
                parsed[k].referenciaFonte = `${parsed[k].referenciaFonte} · ${ref}`;
              }
            }
          }
        }
      }

      const safePick = (val: any, fallback: string) => {
        if (typeof val === 'string' && val.trim().length > 3 && !val.includes('Não especificado')) {
          return val.trim();
        }
        return fallback;
      };

      fichaBase.secoes.condicoesEntregaExecucao.prazoEntrega = safePick(parsed.prazoEntrega, fichaBase.secoes.condicoesEntregaExecucao.prazoEntrega);
      fichaBase.secoes.condicoesEntregaExecucao.localEntrega = safePick(parsed.localEntrega, fichaBase.secoes.condicoesEntregaExecucao.localEntrega);
      fichaBase.secoes.condicoesEntregaExecucao.detalhesAmostra = safePick(parsed.detalhesAmostra, fichaBase.secoes.condicoesEntregaExecucao.detalhesAmostra);
      fichaBase.secoes.condicoesEntregaExecucao.detalhesCatalogo = safePick(parsed.detalhesCatalogo, fichaBase.secoes.condicoesEntregaExecucao.detalhesCatalogo);
      fichaBase.secoes.condicoesEntregaExecucao.detalhesVistoria = safePick(parsed.detalhesVistoria, fichaBase.secoes.condicoesEntregaExecucao.detalhesVistoria);

      fichaBase.secoes.documentosExigidosHabilitacao.balancoPatrimonial = safePick(parsed.balancoPatrimonial, fichaBase.secoes.documentosExigidosHabilitacao.balancoPatrimonial);
      fichaBase.secoes.documentosExigidosHabilitacao.exigenciaIndicesContabeis = safePick(parsed.exigenciaIndicesContabeis, fichaBase.secoes.documentosExigidosHabilitacao.exigenciaIndicesContabeis);
      fichaBase.secoes.documentosExigidosHabilitacao.atestadoTecnico = safePick(parsed.atestadoTecnico, fichaBase.secoes.documentosExigidosHabilitacao.atestadoTecnico);
      fichaBase.secoes.documentosExigidosHabilitacao.limiteAtestadoPercentual = safePick(parsed.limiteAtestadoPercentual, fichaBase.secoes.documentosExigidosHabilitacao.limiteAtestadoPercentual);
      fichaBase.secoes.documentosExigidosHabilitacao.tempoMinimoExperiencia = safePick(parsed.tempoMinimoExperiencia, fichaBase.secoes.documentosExigidosHabilitacao.tempoMinimoExperiencia);
      fichaBase.secoes.documentosExigidosHabilitacao.registroConselhoOuAlvara = safePick(parsed.registroConselhoOuAlvara, fichaBase.secoes.documentosExigidosHabilitacao.registroConselhoOuAlvara);

      fichaBase.secoes.financeiroEContrato.condicoesPagamento = safePick(parsed.condicoesPagamento, fichaBase.secoes.financeiroEContrato.condicoesPagamento);
      fichaBase.secoes.financeiroEContrato.vigenciaContrato = safePick(parsed.vigenciaContrato, fichaBase.secoes.financeiroEContrato.vigenciaContrato);
      fichaBase.secoes.financeiroEContrato.criterioReajuste = safePick(parsed.criterioReajuste, fichaBase.secoes.financeiroEContrato.criterioReajuste);
      const propIa = safePick(parsed.garantiaProposta, '');
      if (propIa && (!/n[ãa]o exigido|dispensad/i.test(propIa) || /n[ãa]o exigido|n[ãa]o especificado/i.test(fichaBase.secoes.financeiroEContrato.garantiaProposta || ''))) {
        fichaBase.secoes.financeiroEContrato.garantiaProposta = propIa;
      }
      const contIa = safePick(parsed.garantiaContratual, '');
      if (contIa && (!/n[ãa]o exigido|dispensad/i.test(contIa) || /n[ãa]o exigido|n[ãa]o especificado/i.test(fichaBase.secoes.financeiroEContrato.garantiaContratual || ''))) {
        fichaBase.secoes.financeiroEContrato.garantiaContratual = contIa;
      }
      fichaBase.secoes.financeiroEContrato.multasEPenalidades = safePick(parsed.multasEPenalidades, fichaBase.secoes.financeiroEContrato.multasEPenalidades);
        if (typeof parsed.parecerExecutivoCompleto === 'string' && parsed.parecerExecutivoCompleto.trim().length > 80) {
          fichaBase.resumoExplicado = parsed.parecerExecutivoCompleto.trim();
        }

      const mergeBloco = (key: keyof ExplicacaoProfessorCompleta) => {
        const val = parsed[key];
        if (val && typeof val.resumoDidatico === 'string' && val.resumoDidatico.trim().length > 20) {
          fichaBase.explicacaoProfessor[key] = {
            titulo: fichaBase.explicacaoProfessor[key].titulo,
            resumoDidatico: val.resumoDidatico.trim(),
            referenciaFonte: val.referenciaFonte || fichaBase.explicacaoProfessor[key].referenciaFonte,
          };
        }
      };
      mergeBloco('bloco1ObjetoPratico');
      mergeBloco('bloco2DisputaEPrazos');
      mergeBloco('bloco3HabilitacaoCompleta');
      mergeBloco('bloco4GarantiasECustosOcultos');
      mergeBloco('bloco5EntregaPagamentoVigenciaPenalidades');
      mergeBloco('bloco6BeneficiosMeEppEstrategia');
      mergeBloco('bloco7PontosCriticosEFormalismo');
      if (parsed.analisePrincipiologica && fichaBase.analisePrincipiologica) {
        const mergePrincipio = (key: keyof AnalisePrincipiologicaCompleta) => {
          const src = parsed.analisePrincipiologica?.[key];
          const dst = fichaBase.analisePrincipiologica?.[key];
          if (src && dst && typeof src.oQueExige === 'string' && src.oQueExige.trim().length > 5 && !src.oQueExige.includes('Não especificado')) {
            fichaBase.analisePrincipiologica![key] = {
              titulo: dst.titulo,
              oQueExige: src.oQueExige.trim(),
              valorOuLimite: typeof src.valorOuLimite === 'string' && src.valorOuLimite.trim() ? src.valorOuLimite.trim() : dst.valorOuLimite,
              porQueJustificativa: typeof src.porQueJustificativa === 'string' && src.porQueJustificativa.trim() ? src.porQueJustificativa.trim() : dst.porQueJustificativa,
              justificativaAusente: typeof src.justificativaAusente === 'boolean' ? src.justificativaAusente : dst.justificativaAusente,
              statusConformidade: ['CONFORME', 'ALERTA', 'IRREGULAR'].includes(src.statusConformidade) ? src.statusConformidade : dst.statusConformidade,
              principiosAfetados: Array.isArray(src.principiosAfetados) && src.principiosAfetados.length > 0 ? src.principiosAfetados : dst.principiosAfetados,
              trechoLiteral: typeof src.trechoLiteral === 'string' && src.trechoLiteral.trim().length > 8 ? src.trechoLiteral.trim() : dst.trechoLiteral,
              referenciaFonte: typeof src.referenciaFonte === 'string' && src.referenciaFonte.trim() ? src.referenciaFonte.trim() : dst.referenciaFonte,
            };
          }
        };
        mergePrincipio('atestadoCapacidadeTecnica');
        mergePrincipio('garantiaCaucao');
        mergePrincipio('formalismoERestricoes');
        mergePrincipio('crivoPrincipios14133');
      }

      // Sincroniza prazosECondicoes
      fichaBase.prazosECondicoes.prazoEntregaOuExecucao = fichaBase.secoes.condicoesEntregaExecucao.prazoEntrega;
      fichaBase.prazosECondicoes.localEntrega = fichaBase.secoes.condicoesEntregaExecucao.localEntrega;
      fichaBase.prazosECondicoes.prazoPagamento = fichaBase.secoes.financeiroEContrato.condicoesPagamento;
      fichaBase.prazosECondicoes.vigenciaContrato = fichaBase.secoes.financeiroEContrato.vigenciaContrato;
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      if (/401|403|API_KEY_INVALID|invalid api key|permission denied/i.test(errMsg)) {
        console.error('[EditalDeepAnalyzer] Erro de autenticação na GEMINI_API_KEY:', errMsg);
      } else {
        console.warn('[EditalDeepAnalyzer] Refinamento IA opcional indisponível, mantendo extração determinística:', errMsg);
      }
    }

    return fichaBase;
  }

  /**
   * Executa a análise profunda de um edital e salva na base de dados
   */
  public static async processarEditalPorId(
    noticeId: string,
    force = false,
    options: { skipAi?: boolean; emAndamento?: boolean } = {},
  ): Promise<ExtractedSpecsFicha | null> {
    const notice = await prisma.procurementNotice.findFirst({
      where: {
        OR: [
          { id: noticeId.match(/^[0-9a-fA-F-]{36}$/) ? noticeId : undefined },
          { numeroControlePncp: noticeId },
          { externalId: noticeId },
        ].filter(Boolean) as any,
      },
      include: {
        items: true,
      },
    });

    if (!notice) return null;

    const existingMeta = (typeof notice.metadata === 'object' && notice.metadata ? notice.metadata : {}) as Record<string, any>;
    const cacheEnvenenado = existingMeta.extractedSpecsJson
      ? /Em an[aá]lise nos documentos oficiais|Analisando os documentos oficiais/i.test(
          JSON.stringify(existingMeta.extractedSpecsJson),
        )
      : false;
    if (!force && !cacheEnvenenado && existingMeta.deepReadStatus === 'DONE' && Number(existingMeta.fichaVersion || 0) >= 9 && existingMeta.extractedSpecsJson?.explicacaoProfessor && existingMeta.extractedSpecsJson?.analisePrincipiologica && existingMeta.extractedSpecsJson?.tipoEmpresaParticipacao && existingMeta.extractedSpecsJson?.montagemPlanilha && existingMeta.extractedSpecsJson?.secoes?.financeiroEContrato?.garantiaProposta !== undefined) {
      return existingMeta.extractedSpecsJson as ExtractedSpecsFicha;
    }

    const chunkLookupIds = [notice.id, notice.externalId, notice.numeroControlePncp].filter(Boolean) as string[];
    const chunks = await prisma.documentChunk.findMany({
      where: {
        sourceType: 'procurement_notice',
        sourceId: { in: chunkLookupIds },
      },
      orderBy: { chunkIndex: 'asc' },
    });

    const textosChunks = chunks.map((c) => c.content);
    const temChunkReal = chunks.some((c: any) => !c?.metadata?.structuredFallback && String(c.content || '').trim().length >= 50);
    const emAndamento = Boolean(options.emAndamento) && !temChunkReal;
    let ficha = this.analisarTextoIntegral(notice, textosChunks, notice.items || [], { emAndamento });

    // Refina extração sobre o texto real dos arquivos (caso haja texto real extraído e não seja modo rápido)
    if (!options.skipAi && ficha.possuiArquivosReaisLidos) {
      ficha = await this.refinarExtracaoComIaReal(ficha, textosChunks.join('\n\n'));
    }

    // Atualiza metadados com deepReadStatus, statusLeituraCompleta, classificação estrita e ficha estruturada
    const strictExec = classifyExecutionMode(
      textosChunks.join('\n\n'),
      emAndamento ? 'LENDO' : ficha.possuiArquivosReaisLidos ? 'CONCLUIDO' : 'SEM_ARQUIVO_LEGIVEL',
      { modality: notice.modality, modoDisputa: notice.modoDisputa, object: notice.object },
    );

    const nextDeepReadStatus = emAndamento
      ? 'PROCESSING'
      : 'DONE';

    await prisma.procurementNotice.update({
      where: { id: notice.id },
      data: {
        metadata: {
          ...(typeof notice.metadata === 'object' && notice.metadata ? (notice.metadata as Record<string, any>) : {}),
          deepReadStatus: nextDeepReadStatus,
          statusLeituraCompleta: emAndamento
            ? 'LENDO'
            : ficha.possuiArquivosReaisLidos
              ? 'CONCLUIDO'
              : 'SEM_ARQUIVO_LEGIVEL',
          fichaVersion: 9,
          deepReadAt: new Date().toISOString(),
          extractedSpecsJson: ficha as any,
          isRemoteDispute: strictExec.isRemoteDispute,
          executionMode: strictExec.executionMode,
          executionEvidence: strictExec.executionEvidence,
          numeroOficialEdital: notice.noticeNumber || notice.externalId || null,
          numeroProcesso: notice.processoAdministrativo || null,
          auditoriaStatus: ficha.auditoria.status,
          totalVicios: ficha.auditoria.totalVicios,
        } as any,
      },
    });

    return ficha;
  }
}
