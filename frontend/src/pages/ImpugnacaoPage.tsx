import { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ShieldAlert, Gavel, Scale, Loader2, CheckCircle, Copy, Download, Pencil,
  FileText,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { EditalSelector, EditalOption } from '@components/EditalSelector';
import KanbanImpugnacao from '@components/juridico/KanbanImpugnacao';
import { streamAiChat } from '@/services/aiStream.service';
import { noticesApi } from '@/services/api';
import { ChatMessage } from '@/components/ChatMessage';
import { useCompany } from '@/contexts/CompanyContext';
import {
  exportarPecaJuridicaPdf,
  PROMPT_PADRAO_IMPUGNACAO_COMPLETA,
} from '@/utils/legalPdfGenerator';
import { subtrairDiasUteisBrasil } from '@/utils/prazosFeriados';

function resolverDataSessaoEdital(edital: any): string {
  if (!edital) return 'Conforme edital oficial';
  const raw =
    edital.dataSessao ||
    edital.dataSessaoPublica ||
    edital.closingAt ||
    edital.dataEncerramento ||
    edital.dataEncerramentoProposta ||
    edital.dataCertame ||
    edital.data_sessao ||
    edital.openingAt ||
    edital.dataAbertura;
  if (!raw) return 'Conforme edital oficial';
  const rawStr = String(raw).trim();
  const mDateOnly = rawStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (mDateOnly) {
    return `${mDateOnly[3]}/${mDateOnly[2]}/${mDateOnly[1]}`;
  }
  const dt = new Date(rawStr);
  return Number.isNaN(dt.getTime()) ? rawStr : dt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function calcularDataLimiteImpugnacao(dataSessao?: string): { dataLimiteStr: string | null; vencido: boolean } {
  const m = String(dataSessao || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return { dataLimiteStr: null, vencido: false };
  const dia = Number(m[1]);
  const mes = Number(m[2]) - 1;
  const ano = Number(m[3]);
  const dtUtc = new Date(Date.UTC(ano, mes, dia));
  if (Number.isNaN(dtUtc.getTime())) return { dataLimiteStr: null, vencido: false };

  const limiteUtc = subtrairDiasUteisBrasil(dtUtc, 3);
  const dd = String(limiteUtc.getUTCDate()).padStart(2, '0');
  const mm = String(limiteUtc.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = limiteUtc.getUTCFullYear();
  const fimDiaLimite = new Date(limiteUtc.getUTCFullYear(), limiteUtc.getUTCMonth(), limiteUtc.getUTCDate(), 23, 59, 59);
  return {
    dataLimiteStr: `${dd}/${mm}/${yyyy}`,
    vencido: Date.now() > fimDiaLimite.getTime(),
  };
}

function limparSaudacaoIa(texto: string, dataSessaoOficial?: string): string {
  if (!texto) return '';
  const semSaudacao = texto
    .replace(/^(?:Ol[aá]|Oi|Prezado|Caro)[^\n]*(?:alegria|preparei|peti[çc][aã]o|impugna[çc][aã]o|abaixo|pronta)[^\n]*\n+/i, '')
    .trimStart();
  const hojeAssinatura = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  let tratado = semSaudacao
    .replace(/\bIMPURGNANTE\b/g, 'IMPUGNANTE')
    .replace(/Tribunal de Contas da TCU/gi, 'Tribunal de Contas da União (TCU)')
    .replace(/\bSao Paulo\b/gi, 'São Paulo')
    .replace(/\bBrasilia\b/gi, 'Brasília')
    .replace(/\bGoiania\b/gi, 'Goiânia')
    .replace(/\bBelem\b/gi, 'Belém')
    .replace(/\bSao Luis\b/gi, 'São Luís')
    .replace(/\bMaceio\b/gi, 'Maceió')
    .replace(/\bFlorianopolis\b/gi, 'Florianópolis')
    .replace(/\bVitoria\b/gi, 'Vitória')
    .replace(/\bJoao Pessoa\b/gi, 'João Pessoa')
    .replace(/\bCuiaba\b/gi, 'Cuiabá')
    .replace(/\bMacapa\b/gi, 'Macapá')
    .replace(/^\s*[-–—]\s*[-–—]\s*$/gm, '');
  if (dataSessaoOficial && /^\d{2}\/\d{2}\/\d{4}$/.test(dataSessaoOficial)) {
    tratado = tratado.replace(
      /(sess[ãa]o\s+p[úu]blica[^\n.]{0,90}?(?:agendada|designada|marcada|prevista)\s+para\s+(?:o\s+dia\s+)?)(\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4}|\d{2}\/\d{2}\/\d{4})/gi,
      `$1${dataSessaoOficial}`,
    );
  }
  return tratado
    .replace(/,\s*(?:na\s+)?data\s+do\s+protocolo(?:\s+eletr[oô]nico)?\.?/gi, `, ${hojeAssinatura}.`)
    .replace(/,\s*\d{1,2}\s+de\s+[a-zç]+\s+de\s+20\d{2}\./gi, `, ${hojeAssinatura}.`)
    .replace(/\s*;\s*([b-f]\)\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/g, ';\n\n$1')
    .replace(/\s*•\s+/g, '\n- ')
    .replace(/(^|\n)(Localiza[çc][aã]o no Edital|Cl[áa]usula(?:\s*\/\s*Subitem)?|Trecho Literal|Fundamenta[çc][aã]o Jur[íi]dica|Raz[õo]es da Impugna[çc][aã]o|Raz[õo]es Jur[íi]dicas(?: de Direito Administrativo)?|Base Legal|Requerimento Espec[íi]fico|Por que [ée] irregular):/gm, '$1**$2:**')
    .replace(/(?<!\*)\b(Arts?\.\s*\d+[º°]?(?:\s*,\s*(?:inciso|§|par[áa]grafo|al[íi]nea)[^.,;\n*]{0,35})*(?:\s+da\s+Lei(?:\s+Federal)?\s+n[º°]?\s*[\d./-]+)?)(?!\*)/gi, '**$1**')
    .replace(/(?<!\*)\b(S[úu]mula\s+n[º°]?\s*\d+\s+do\s+TCU)(?!\*)/gi, '**$1**')
    .replace(/\*{4,}/g, '**');
}

type TipoPecaJuridica =
  | 'IMPUGNACAO'
  | 'ESCLARECIMENTO'
  | 'IMPUGNACAO_SUSPENSIVA'
  | 'RECURSO_ADMINISTRATIVO'
  | 'CONTRARRAZOES'
  | 'REPRESENTACAO_TCU';

const MAPA_TITULO_PECA: Record<TipoPecaJuridica, string> = {
  IMPUGNACAO: 'IMPUGNAÇÃO AO EDITAL',
  ESCLARECIMENTO: 'PEDIDO DE ESCLARECIMENTO AO EDITAL',
  IMPUGNACAO_SUSPENSIVA: 'IMPUGNAÇÃO AO EDITAL COM PEDIDO DE SUSPENSÃO E REPUBLICAÇÃO',
  RECURSO_ADMINISTRATIVO: 'RECURSO ADMINISTRATIVO — ART. 165, INCISO I DA LEI Nº 14.133/2021',
  CONTRARRAZOES: 'CONTRARRAZÕES DE RECURSO ADMINISTRATIVO — ART. 165, § 4º',
  REPRESENTACAO_TCU: 'REPRESENTAÇÃO AO TRIBUNAL DE CONTAS COM PEDIDO CAUTELAR — ART. 170, § 4º',
};

function recomendarMelhorPecaJuridica(apontamentos: any[], dataSessao?: string): {
  tipo: TipoPecaJuridica;
  tituloCurto: string;
  justificativa: string;
} {
  const lista = Array.isArray(apontamentos) ? apontamentos : [];
  const graves = lista.filter((a) => /CRITIC|ALTO/i.test(String(a?.gravidade || '')));
  const alteraProposta = lista.some((a) =>
    /(marca|atestado|50%|balan[çc]o|patrim[ôo]nio|10%|lote\s+[úu]nico|garantia|cons[óo]rcio|inexequibilidade)/i.test(
      `${a?.titulo || ''} ${a?.explicacaoSimples || ''}`,
    ),
  );

  let prazoArt164Vencido = false;
  if (dataSessao) {
    const m = String(dataSessao).match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) {
      const dtSessao = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
      const diffDias = Math.floor((dtSessao.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      if (diffDias >= 0 && diffDias < 3) prazoArt164Vencido = true;
    }
  }

  if (prazoArt164Vencido && graves.length > 0) {
    return {
      tipo: 'REPRESENTACAO_TCU',
      tituloCurto: 'Representação ao Tribunal de Contas com Pedido Cautelar',
      justificativa: `Foram detectados ${graves.length} vício(s) grave(s) e o prazo de 3 dias úteis antes da sessão (Art. 164) está encerrado ou crítico. A via estratégica imediata é a Representação ao Tribunal de Contas (Art. 170, § 4º da Lei nº 14.133/2021) com pedido cautelar.`,
    };
  }
  if (graves.length > 0 && alteraProposta) {
    return {
      tipo: 'IMPUGNACAO_SUSPENSIVA',
      tituloCurto: 'Impugnação com Pedido de Suspensão e Republicação',
      justificativa: `A auditoria encontrou ${graves.length} exigência(s) restritiva(s) que impactam diretamente a formulação da proposta ou a habilitação. Exige retificação e reabertura integral do prazo (Arts. 164 e 55, § 1º da Lei nº 14.133/2021).`,
    };
  }
  if (lista.length > 0) {
    return {
      tipo: 'IMPUGNACAO',
      tituloCurto: 'Impugnação Consolidada ao Edital',
      justificativa: `Foram identificados ${lista.length} apontamento(s) de irregularidade no instrumento convocatório. A Impugnação Consolidada (Art. 164) reúne todas as teses em uma única peça formal.`,
    };
  }
  return {
    tipo: 'ESCLARECIMENTO',
    tituloCurto: 'Pedido de Esclarecimento Vinculante',
    justificativa: 'Não há nulidade restritiva grave detectada de plano. O Pedido de Esclarecimento (Art. 164) esclarece omissões técnicas e vincula a Administração na etapa de julgamento.',
  };
}

function montarPecaDeterministica(params: {
  tipoPeca: TipoPecaJuridica;
  empNome: string;
  empCnpj: string;
  empLocal: string;
  orgao: string;
  numeroEdital: string;
  dataSessao: string;
  apontamentos: any[];
}): string {
  const titulo = MAPA_TITULO_PECA[params.tipoPeca] || 'IMPUGNAÇÃO AO EDITAL';
  const topicos = (params.apontamentos || []).map((ap, i) => `
### ${i + 1}. ${ap.titulo || 'Irregularidade Editalícia'}

**Localização no Edital:** ${ap.arquivoOrigem || 'Documento Oficial'} | Página ${ap.pagina || '1'}${ap.clausula ? ` | ${ap.clausula}` : ''}

**Trecho Literal:**
> "${String(ap.trechoLiteral || '').replace(/\*/g, '').trim()}"

**Razões Jurídicas de Direito Administrativo:**
${ap.explicacaoSimples || 'A disposição editalícia impõe restrição desproporcional ao caráter competitivo do certame, afastando potenciais licitantes tecnicamente aptos.'} Sob a égide da Nova Lei de Licitações (Lei Federal nº 14.133/2021), o instrumento convocatório vincula-se estritamente aos princípios da legalidade, isonomia, impessoalidade, competitividade, eficiência, razoabilidade e proporcionalidade (Art. 5º), sendo expressamente vedado aos agentes públicos admitir, prever, incluir ou tolerar cláusulas ou condições que comprometam, restrinjam ou frustrem o caráter competitivo do processo licitatório (Art. 9º, inciso I, alínea "a"). Ademais, a jurisprudência consolidada do Tribunal de Contas da União exige motivação técnica prévia e idônea para qualquer exigência excepcional que limite a participação de empresas do ramo.

**Base Legal:** ${ap.fundamentoLegal || 'Arts. 5º e 9º da Lei Federal nº 14.133/2021'}

**Requerimento Específico:** ${
  params.tipoPeca === 'ESCLARECIMENTO'
    ? 'Requer-se esclarecimento formal e vinculante sobre a interpretação e aplicação prática da cláusula destacada, com disponibilização da justificativa técnica constante dos autos.'
    : 'Requer-se a retificação ou exclusão da cláusula restritiva destacada, adequando-a aos princípios da competitividade e proporcionalidade previstos na Lei nº 14.133/2021.'
}
`).join('\n');

  const artigoPeca =
    params.tipoPeca === 'IMPUGNACAO' || params.tipoPeca === 'IMPUGNACAO_SUSPENSIVA' || params.tipoPeca === 'REPRESENTACAO_TCU'
      ? 'a presente'
      : params.tipoPeca === 'CONTRARRAZOES'
        ? 'as presentes'
        : 'o presente';

  return `AO ILMO(A). SR(A). PREGOEIRO(A) / AGENTE DE CONTRATAÇÃO DO(A) ${params.orgao.toUpperCase()}

**Ref.: ${params.numeroEdital}**
**Sessão Pública:** ${params.dataSessao}

**${params.empNome}**, pessoa jurídica de direito privado inscrita no CNPJ sob o nº **${params.empCnpj}**, com sede em ${params.empLocal}, vem, respeitosamente, perante Vossa Senhoria, com fundamento no **Art. 164 da Lei Federal nº 14.133/2021**, apresentar tempestivamente ${artigoPeca}

## ${titulo}

### I. DA TEMPESTIVIDADE
${(() => {
  const { dataLimiteStr, vencido } = calcularDataLimiteImpugnacao(params.dataSessao);
  const trechoLimite = dataLimiteStr ? `, ou seja, **até ${dataLimiteStr}**` : '';
  const trechoStatus = vencido
    ? ' Atenção: o prazo administrativo de 3 dias úteis encontra-se encerrado ou crítico; requer-se o recebimento em caráter de controle de legalidade de ofício (Art. 169) ou, subsidiariamente, instrução para Representação ao Tribunal de Contas (Art. 170, § 4º).'
    : ' Presente, portanto, a plena tempestividade desta peça.';
  return `Nos termos do Art. 164 da Lei Federal nº 14.133/2021, qualquer pessoa é parte legítima para impugnar edital de licitação por irregularidade na aplicação da Lei ou para solicitar esclarecimento sobre os seus termos, devendo protocolar o pedido até **3 (três) dias úteis antes da data de abertura do certame** (${params.dataSessao})${trechoLimite}.${trechoStatus}`;
})()}

### II. DOS FATOS E FUNDAMENTOS JURÍDICOS
${topicos || 'Solicita-se a revisão das cláusulas restritivas identificadas no instrumento convocatório em conformidade com os Arts. 5º e 9º da Lei nº 14.133/2021.'}

### III. DOS PEDIDOS
${params.tipoPeca === 'ESCLARECIMENTO' ? `Diante do exposto, requer respeitosamente a Vossa Senhoria:

**1. DO ESCLARECIMENTO FORMAL E VINCULANTE:**
Que seja respondido de forma objetiva, clara e vinculante cada questionamento apresentado nesta peça, esclarecendo os critérios técnicos e operacionais aplicáveis e disponibilizando a justificativa constante do Estudo Técnico Preliminar e do Termo de Referência.

**2. DA PUBLICIDADE E VINCULAÇÃO (Art. 164, parágrafo único):**
Que a resposta oficial seja divulgada em sítio eletrônico oficial no prazo legal de até 3 dias úteis, limitado ao último dia útil anterior à data de abertura do certame, garantindo isonomia a todos os licitantes.` : `Diante do exposto, requer respeitosamente a Vossa Senhoria:

**1. DO PEDIDO CAUTELAR:**
A imediata **suspensão cautelar da sessão pública** (${params.dataSessao}) e do andamento do certame até o julgamento definitivo de mérito da presente peça, a fim de evitar a consolidação de ato administrativo eivado de nulidade e prejuízo irreparável à competitividade.

**2. DO PEDIDO PRINCIPAL:**
O conhecimento e o **integral acolhimento** da presente impugnação, por ser plenamente tempestiva (Art. 164 da Lei nº 14.133/2021), determinando-se a **retificação ou exclusão imediata** de todas as cláusulas restritivas e ilegais apontadas, com divulgação da decisão fundamentada em sítio eletrônico oficial (Art. 164, parágrafo único).

**3. DO PEDIDO SUBSIDIÁRIO:**
Caso Vossa Senhoria, por eventualidade, não acolha integralmente o pedido principal, requer-se **subsidiariamente**: (a) a emissão de esclarecimento formal e vinculante que mitigue o rigor restritivo das cláusulas impugnadas; (b) a **submissão imediata da presente impugnação à Autoridade Superior** competente para revisão antes da abertura da sessão; e (c) a juntada integral desta peça aos autos do processo administrativo, ficando desde já ressalvado o direito de **Representação ao Tribunal de Contas competente**, nos termos do **Art. 170, § 4º, da Lei Federal nº 14.133/2021**.

**4. DO PEDIDO DE REPUBLICAÇÃO E REABERTURA INTEGRAL DO PRAZO:**
Acolhida a presente impugnação e promovida a retificação do Edital, requer-se a sua **imediata republicação** pelos mesmos meios oficiais de divulgação, com a **reabertura integral do prazo legal** para formulação e envio das propostas, em estrito cumprimento ao **Art. 55, § 1º, da Lei Federal nº 14.133/2021**.`}

Nestes termos, pede deferimento.

${params.empLocal}, ${new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}.

_____________________________________________
**${params.empNome}**
CNPJ: ${params.empCnpj}`;
}

export default function ImpugnacaoPage() {
  const { selectedCompany } = useCompany();
  const [searchParams] = useSearchParams();
  const urlEditalId =
    searchParams.get('edital') ||
    searchParams.get('editalId') ||
    searchParams.get('noticeId') ||
    searchParams.get('id') ||
    '';

  const vicioParam = searchParams.get('vicio') || searchParams.get('titulo') || '';
  const trechoParam = searchParams.get('trecho') || '';
  const fundamentoParam = searchParams.get('fundamento') || '';
  const arquivoParam = searchParams.get('arquivo') || '';
  const paginaParam = searchParams.get('pagina') || '';
  const clausulaParam = searchParams.get('clausula') || '';
  const modoParam = searchParams.get('modo') || '';
  const tipoParamRaw = (searchParams.get('tipo') || 'IMPUGNACAO').toUpperCase() as TipoPecaJuridica;
  const tipoInicial: TipoPecaJuridica = tipoParamRaw in MAPA_TITULO_PECA ? tipoParamRaw : 'IMPUGNACAO';
  const [tipoPeca, setTipoPeca] = useState<TipoPecaJuridica>(tipoInicial);

  const [modoEdicao, setModoEdicao] = useState(false);

  const [editalSelecionado, setEditalSelecionado] = useState<EditalOption | null>(null);
  const [apontamentosAuditados, setApontamentosAuditados] = useState<any[]>(() => {
    try {
      const r = sessionStorage.getItem('expertise_impugnacao_consolidada');
      const p = r ? JSON.parse(r) : null;
      if (Array.isArray(p?.apontamentos) && p.apontamentos.length > 0) return p.apontamentos;
    } catch { }
    return vicioParam ? [{ titulo: vicioParam, gravidade: 'ALTO' }] : [];
  });
  const recomendacaoJuridica = useMemo(
    () => recomendarMelhorPecaJuridica(apontamentosAuditados, editalSelecionado ? resolverDataSessaoEdital(editalSelecionado) : undefined),
    [apontamentosAuditados, editalSelecionado],
  );
  const usuarioAlterouTipoRef = useRef(Boolean(searchParams.get('tipo')));
  useEffect(() => {
    if (!usuarioAlterouTipoRef.current && recomendacaoJuridica?.tipo) {
      setTipoPeca(recomendacaoJuridica.tipo);
    }
  }, [recomendacaoJuridica.tipo]);
  const [analisando, setAnalisando] = useState(false);
  const [streamingAuditText, setStreamingAuditText] = useState('');
  const [isAuditStreaming, setIsAuditStreaming] = useState(false);
  const autoTriggeredRef = useRef(false);

  const executarAnaliseImpugnacao = async (alvo?: EditalOption) => {
    const edital = alvo || editalSelecionado;
    if (!edital) {
      toast.error('Selecione um edital real para disparar a leitura fundamentada.');
      return;
    }

    setAnalisando(true);
    setIsAuditStreaming(true);
    setStreamingAuditText('');

    let apontamentosConsolidados: any[] = [];
    try {
      const rawSess = sessionStorage.getItem('expertise_impugnacao_consolidada');
      if (rawSess) {
        const parsedSess = JSON.parse(rawSess);
        if (parsedSess?.editalId === edital.id && Array.isArray(parsedSess.apontamentos)) {
          apontamentosConsolidados = parsedSess.apontamentos;
        }
      }
    } catch { }

    if (apontamentosConsolidados.length === 0 && !trechoParam && !vicioParam) {
      try {
        const deepRes = await noticesApi.deepRead(edital.id, false, selectedCompany?.id);
        const aps = deepRes?.data?.data?.auditoriaDeterministica?.apontamentos || deepRes?.data?.data?.specs?.auditoria?.apontamentos || [];
        if (Array.isArray(aps) && aps.length > 0) { apontamentosConsolidados = aps; setApontamentosAuditados(aps); }
      } catch { }
    }

    let perguntaFinal = PROMPT_PADRAO_IMPUGNACAO_COMPLETA;
    const empNome = selectedCompany?.razaoSocial || selectedCompany?.nomeFantasia || 'Empresa Licitante';
    const rawCnpj = String(selectedCompany?.cnpj || '').replace(/\D/g, '');
    const empCnpj = rawCnpj.length === 14 ? rawCnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : (selectedCompany?.cnpj || 'Conforme cadastro da empresa');
    const empLocal = [selectedCompany?.municipio, selectedCompany?.uf].filter(Boolean).join('/') || 'Brasil';
    const tituloPeca = MAPA_TITULO_PECA[tipoPeca] || 'IMPUGNAÇÃO AO EDITAL';

    if (apontamentosConsolidados.length > 0 && (modoParam === 'consolidado' || (!trechoParam && !vicioParam))) {
      const listaTopicos = apontamentosConsolidados.map((ap: any, i: number) => `
TÓPICO ${i + 1}: ${ap.titulo || 'Irregularidade Editalícia'} (Gravidade: ${ap.gravidade || 'ALTO'})
- Localização: Arquivo "${ap.arquivoOrigem || 'Edital Oficial'}" | Página: ${ap.pagina || 'Conforme documento'}${ap.clausula ? ` | Cláusula: ${ap.clausula}` : ''}
- Trecho literal extraído: "${String(ap.trechoLiteral || '').replace(/\*/g, '').trim()}"
- Por que questionar: ${ap.explicacaoSimples || ''}
- Fundamentação Legal: ${ap.fundamentoLegal || 'Lei Federal nº 14.133/2021'}
- Pedido específico: ${ap.acaoRecomendada || 'Retificação ou esclarecimento oficial da cláusula'}`).join('\n');

      perguntaFinal = `Elabore uma PEÇA JURÍDICA ÚNICA, FORMAL E CONSOLIDADA DE ${tituloPeca} com fundamento no Art. 164 da Lei Federal nº 14.133/2021, reunindo TODOS os tópicos abaixo sem inventar nenhum fato, valor ou data que não conste nos dados reais:

REQUERENTE (EMPRESA ATIVA):
- Razão Social: ${empNome}
- CNPJ: ${empCnpj}
- Sede: ${empLocal}

CERTAME:
- Órgão: ${edital.orgao || 'Órgão Licitante'} (${(edital as any).uf || 'BR'})
- Edital: ${edital.numeroEdital || edital.id}
- Data da Sessão: ${resolverDataSessaoEdital(edital)}

PONTOS AUDITADOS PARA INCLUSÃO NA PEÇA (${apontamentosConsolidados.length} tópico(s)):
${listaTopicos}

REGRAS DE REDAÇÃO FORENSE: Atue exclusivamente como Advogado(a) Especialista em Licitações Públicas. É PROIBIDO iniciar com saudações de IA ('Olá!', 'Que alegria...', 'Preparei a peça...'). Comece DIRETAMENTE pelo endereçamento formal ('AO ILMO. SR. PREGOEIRO...'). ATENÇÃO CRÍTICA: A ÚNICA empresa requerente/impugnante é **${empNome}** (CNPJ **${empCnpj}**, sede em **${empLocal}**). NUNCA use o nome ou CNPJ de nenhuma outra empresa.

Estrutura Obrigatória:
1. Endereçamento formal ao Ilmo. Sr. Pregoeiro / Agente de Contratação do órgão (${edital.orgao || 'Órgão Licitante'}).
2. Qualificação da Requerente (${empNome}, CNPJ ${empCnpj}) e identificação do certame.
3. DA TEMPESTIVIDADE (prazo de até 3 dias úteis antes da abertura nos termos do Art. 164 da Lei nº 14.133/2021).
4. SÍNTESE FÁTICA E TÓPICOS NUMERADOS (um capítulo para cada tópico listado acima, transcrevendo o trecho literal, arquivo/página e aplicando os princípios do Art. 5º e dispositivos da Lei 14.133/2021 e súmulas do TCU).
5. DOS PEDIDOS (OBRIGATÓRIO estruturar EXATAMENTE nestes 4 subtópicos numerados e separados, sem omitir nenhum):
   - **I — DO PEDIDO CAUTELAR (TUTELA DE URGÊNCIA):** suspensão imediata da sessão pública até o julgamento definitivo da impugnação;
   - **II — DO PEDIDO PRINCIPAL:** conhecimento tempestivo, integral provimento e retificação/exclusão de cada cláusula ilegal apontada;
   - **III — DO PEDIDO SUBSIDIÁRIO:** caso não acolha integralmente, requer esclarecimento vinculante mitigando o rigor restritivo, remessa imediata à Autoridade Superior e ressalva expressa de Representação ao Tribunal de Contas competente (Art. 170, § 4º da Lei 14.133/2021);
   - **IV — DO PEDIDO DE REPUBLICAÇÃO E REABERTURA INTEGRAL DO PRAZO:** republicação do Edital retificado com reabertura integral do prazo legal nos termos do Art. 55, § 1º da Lei Federal nº 14.133/2021.
NÃO use marcadores soltos como "- -" ou "---" antes dos títulos. Preserve a acentuação correta dos municípios brasileiros (ex.: São Paulo/SP).`;
    } else if (trechoParam || vicioParam) {
      const empNome = selectedCompany?.razaoSocial || selectedCompany?.nomeFantasia || 'Empresa Licitante';
      const rawCnpj = String(selectedCompany?.cnpj || '').replace(/\D/g, '');
      const empCnpj = rawCnpj.length === 14 ? rawCnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : (selectedCompany?.cnpj || 'Conforme cadastro da empresa');
      const empLocal = [selectedCompany?.municipio, selectedCompany?.uf].filter(Boolean).join('/') || 'Brasil';
      perguntaFinal = `Elabore uma PEÇA JURÍDICA FORMAL E COMPLETA DE ${tituloPeca} com fundamento no Art. 164 da Lei Federal nº 14.133/2021, pronta para protocolo, utilizando exclusivamente os dados reais abaixo (sem inventar dados faltantes):

IMPUGNANTE (EMPRESA ATIVA):
- Razão Social: ${empNome}
- CNPJ: ${empCnpj}
- Sede: ${empLocal}

CERTAME IMPUGNADO:
- Órgão: ${edital.orgao || 'Órgão Licitante'} (${(edital as any).uf || 'BR'})
- Número do Edital: ${edital.numeroEdital || edital.id}
- Data de Abertura / Sessão: ${resolverDataSessaoEdital(edital)}

CLÁUSULA E VÍCIO AUDITADO:
- Irregularidade: "${vicioParam || 'Cláusula restritiva à ampla competitividade'}"
- Localização exata: Arquivo "${arquivoParam || 'Edital Oficial'}" | Página: ${paginaParam || 'Conforme texto oficial'}${clausulaParam ? ` | Cláusula/Subitem: ${clausulaParam}` : ''}
- Trecho literal extraído do PDF:
"${trechoParam}"
- Fundamentação Legal: ${fundamentoParam || 'Artigos 5º, 9º, 40, 41, 63 e 67 da Lei Federal nº 14.133/2021 e Súmulas vinculantes do TCU'}

REGRAS DE REDAÇÃO FORENSE: Atue exclusivamente como Advogado(a) Especialista em Licitações Públicas. É PROIBIDO iniciar com saudações de IA ('Olá!', 'Que alegria...', 'Preparei a peça...'). Comece DIRETAMENTE pelo endereçamento formal ('AO ILMO. SR. PREGOEIRO...'). ATENÇÃO CRÍTICA: A ÚNICA empresa requerente/impugnante é **${empNome}** (CNPJ **${empCnpj}**, sede em **${empLocal}**). NUNCA use o nome ou CNPJ de nenhuma outra empresa.

Estrutura Obrigatória:
1. Endereçamento ao Ilmo. Sr. Pregoeiro / Agente de Contratação do órgão licitante (${edital.orgao || 'Órgão Licitante'}).
2. Qualificação da Impugnante (${empNome}, CNPJ ${empCnpj}) e referência exata ao edital.
3. DA TEMPESTIVIDADE: demonstrar o prazo de até 3 dias úteis anteriores à sessão pública nos termos do Art. 164 da Lei nº 14.133/2021.
4. DOS FATOS: transcrever literalmente o trecho, arquivo, página e cláusula impugnada.
5. DO DIREITO: argumentação jurídica aprofundada (princípios do Art. 5º, vedações da Lei 14.133/2021 e jurisprudência do TCU conectadas diretamente ao trecho).
6. DOS PEDIDOS (OBRIGATÓRIO estruturar EXATAMENTE nestes 4 subtópicos numerados e separados, sem omitir nenhum):
   - **I — DO PEDIDO CAUTELAR (TUTELA DE URGÊNCIA):** suspensão imediata da sessão pública até o julgamento definitivo da impugnação;
   - **II — DO PEDIDO PRINCIPAL:** recebimento tempestivo, acolhimento integral e retificação/exclusão da cláusula viciada;
   - **III — DO PEDIDO SUBSIDIÁRIO:** caso não acolha integralmente, esclarecimento vinculante, remessa à Autoridade Superior e ressalva de Representação ao Tribunal de Contas (Art. 170, § 4º da Lei 14.133/2021);
   - **IV — DO PEDIDO DE REPUBLICAÇÃO E REABERTURA INTEGRAL DO PRAZO:** republicação do edital retificado com reabertura integral do prazo legal nos termos do Art. 55, § 1º da Lei nº 14.133/2021.
NÃO use marcadores soltos como "- -" ou "---" antes dos títulos. Preserve a acentuação correta dos municípios brasileiros (ex.: São Paulo/SP).`;
    }

    try {
      await streamAiChat({
        endpoint: '/lex/impugnacao',
        noticeId: edital.id,
        pergunta: perguntaFinal,
        onChunk: (_chunk, accumulated) => {
          setStreamingAuditText(limparSaudacaoIa(accumulated, resolverDataSessaoEdital(edital)));
        },
        onDone: (fullText) => {
          let limpo = limparSaudacaoIa(fullText, resolverDataSessaoEdital(edital));
          if (limpo.trim().length >= 80) {
            // Garantia anti-truncamento: se o stream cortar antes dos 4 Pedidos ou da assinatura, completa automaticamente
            const faltaSubsidiario = !/PEDIDO SUBSIDI[ÁA]RIO/i.test(limpo);
            const faltaRepublicacao = !/REPUBLICA[ÇC][ÃA]O/i.test(limpo);
            const faltaFecho = !/Nestes termos|pede deferimento/i.test(limpo);
            if (faltaSubsidiario || faltaRepublicacao || faltaFecho) {
              const dataSessaoStr = resolverDataSessaoEdital(edital);
              const hojeStr = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
              const complementoPedidos = [
                '',
                '### DOS PEDIDOS COMPLEMENTARES E FECHO',
                ...(
                  (tipoPeca === 'IMPUGNACAO_SUSPENSIVA' || tipoPeca === 'REPRESENTACAO_TCU') &&
                  !/PEDIDO CAUTELAR/i.test(limpo)
                    ? [`**1. DO PEDIDO CAUTELAR (TUTELA DE URGÊNCIA):** A imediata suspensão cautelar da sessão pública (${dataSessaoStr}) até o julgamento definitivo desta peça.`]
                    : []
                ),
                ...(!/PEDIDO PRINCIPAL/i.test(limpo)
                  ? ['**2. DO PEDIDO PRINCIPAL:** O conhecimento tempestivo e o integral acolhimento da presente impugnação, com retificação/exclusão das cláusulas restritivas apontadas (Art. 164 da Lei nº 14.133/2021).']
                  : []),
                ...(faltaSubsidiario
                  ? ['**3. DO PEDIDO SUBSIDIÁRIO:** Caso não acolhida integralmente, requer-se esclarecimento vinculante mitigando o rigor restritivo, remessa imediata à Autoridade Superior e juntada aos autos, ressalvando-se Representação ao Tribunal de Contas competente (Art. 170, § 4º da Lei nº 14.133/2021).']
                  : []),
                ...(faltaRepublicacao
                  ? ['**4. DO PEDIDO DE REPUBLICAÇÃO E REABERTURA INTEGRAL DO PRAZO:** Acolhida a retificação do Edital, requer-se sua republicação oficial com reabertura integral do prazo para propostas (Art. 55, § 1º da Lei nº 14.133/2021).']
                  : []),
                '',
                'Nestes termos, pede deferimento.',
                '',
                `${empLocal}, ${hojeStr}.`,
                '',
                '_____________________________________________',
                `**${empNome}**`,
                `CNPJ: ${empCnpj}`,
              ].join('\n');
              limpo = `${limpo.trimEnd()}\n${complementoPedidos}`;
            }
            setStreamingAuditText(limpo);
            toast.success('Peça jurídica elaborada com sucesso!');
          } else {
            const pecaLocal = montarPecaDeterministica({
              tipoPeca,
              empNome,
              empCnpj,
              empLocal,
              orgao: edital.orgao || 'Órgão Licitante',
              numeroEdital: edital.numeroEdital || edital.numeroControlePNCP || 'Edital Oficial',
              dataSessao: resolverDataSessaoEdital(edital),
              apontamentos: apontamentosConsolidados.length > 0 ? apontamentosConsolidados : (vicioParam ? [{ titulo: vicioParam, arquivoOrigem: arquivoParam, pagina: paginaParam, clausula: clausulaParam, trechoLiteral: trechoParam, fundamentoLegal: fundamentoParam }] : []),
            });
            setStreamingAuditText(pecaLocal);
            toast.success('Peça jurídica consolidada gerada com sucesso!');
          }
          setIsAuditStreaming(false);
        },
        onError: () => {
          const pecaLocal = montarPecaDeterministica({
            tipoPeca,
            empNome,
            empCnpj,
            empLocal,
            orgao: edital.orgao || 'Órgão Licitante',
            numeroEdital: edital.numeroEdital || edital.numeroControlePNCP || 'Edital Oficial',
            dataSessao: resolverDataSessaoEdital(edital),
            apontamentos: apontamentosConsolidados.length > 0 ? apontamentosConsolidados : (vicioParam ? [{ titulo: vicioParam, arquivoOrigem: arquivoParam, pagina: paginaParam, clausula: clausulaParam, trechoLiteral: trechoParam, fundamentoLegal: fundamentoParam }] : []),
          });
          setStreamingAuditText((prev) => (prev && prev.trim().length > 200 ? prev : pecaLocal));
          setAnalisando(false);
          setIsAuditStreaming(false);
          toast.success('Peça jurídica consolidada gerada com base nos documentos auditados!');
        },
      });
    } catch {
      const pecaLocal = montarPecaDeterministica({
        tipoPeca,
        empNome,
        empCnpj,
        empLocal,
        orgao: edital.orgao || 'Órgão Licitante',
        numeroEdital: edital.numeroEdital || edital.numeroControlePNCP || 'Edital Oficial',
        dataSessao: resolverDataSessaoEdital(edital),
        apontamentos: apontamentosConsolidados.length > 0 ? apontamentosConsolidados : (vicioParam ? [{ titulo: vicioParam, arquivoOrigem: arquivoParam, pagina: paginaParam, clausula: clausulaParam, trechoLiteral: trechoParam, fundamentoLegal: fundamentoParam }] : []),
      });
      setStreamingAuditText((prev) => (prev && prev.trim().length > 200 ? prev : pecaLocal));
      toast.success('Peça jurídica consolidada gerada com base nos documentos auditados!');
    } finally {
      setAnalisando(false);
      setIsAuditStreaming(false);
    }
  };

  const handleSelectEdital = (ed: EditalOption) => {
    setEditalSelecionado(ed);
  };

  useEffect(() => {
    if (!urlEditalId || editalSelecionado) return;
    let active = true;
    noticesApi
      .getBasicSummary(urlEditalId)
      .then((res) => {
        if (!active) return;
        const d = res?.data?.data || res?.data;
        if (d) {
          setEditalSelecionado({
            id: String(d.id || urlEditalId),
            numeroEdital: String(d.noticeNumber || d.numeroControlePncp || d.externalId || 'Edital Oficial'),
            numeroControlePNCP: d.numeroControlePncp,
            orgao: String(d.buyerName || d.orgao || 'Órgão Licitante'),
            modalidade: String(d.modality || 'Pregão Eletrônico'),
            objeto: d.object || d.objeto,
            valorEstimado: d.estimatedValue ? Number(d.estimatedValue) : undefined,
            dataAbertura: d.openingAt || d.dataAbertura,
            dataEncerramento: d.closingAt || d.dataEncerramento,
            dataSessao: d.closingAt || d.dataSessao || d.dataEncerramento || d.openingAt,
            fonte: 'salvo',
          } as any);
        }
      })
      .catch(() => {
        if (active) {
          setEditalSelecionado({
            id: urlEditalId,
            numeroEdital: 'Edital Oficial',
            orgao: 'Órgão Licitante',
            modalidade: 'Pregão Eletrônico',
            fonte: 'padrao',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [urlEditalId, editalSelecionado]);

  useEffect(() => {
    if (urlEditalId && editalSelecionado && !autoTriggeredRef.current && !analisando) {
      autoTriggeredRef.current = true;
      void executarAnaliseImpugnacao(editalSelecionado);
    }
  }, [urlEditalId, editalSelecionado]);

  const copiarTexto = () => {
    if (!streamingAuditText) return;
    navigator.clipboard.writeText(streamingAuditText);
    toast.success('Minuta de impugnação copiada para a área de transferência!');
  };

  const baixarImpugnacaoPdfTimbrado = () => {
    if (!streamingAuditText) return;
    exportarPecaJuridicaPdf({
      tipoPeca: MAPA_TITULO_PECA[tipoPeca] || 'IMPUGNAÇÃO AO EDITAL',
      orgao: editalSelecionado?.orgao || 'Órgão Público Licitante',
      modalidade: editalSelecionado?.modalidade || 'Licitação Eletrônica',
      numeroEdital: editalSelecionado?.numeroEdital || editalSelecionado?.numeroControlePNCP || 'Edital Oficial',
      objeto: editalSelecionado?.objeto || 'Conforme instrumento convocatório',
      empresaNome: selectedCompany?.razaoSocial || 'Empresa Licitante',
      empresaCnpj: selectedCompany?.cnpj || '',
      empresaEndereco: selectedCompany?.endereco || [selectedCompany?.municipio, selectedCompany?.uf].filter(Boolean).join('/'),
      conteudo: streamingAuditText,
    });
    toast.success('Peça de Impugnação exportada em PDF Timbrado!');
  };

  const baixarImpugnacaoWord = () => {
    if (!streamingAuditText) return;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const htmlBody = streamingAuditText
      .split(/\r?\n/)
      .map((line) => {
        const t = line.trim();
        if (!t) return '<p style="margin:6pt 0;">&nbsp;</p>';
        const formatted = esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        if (/^###\s+/.test(t)) return `<h3 style="font-size:12pt;font-weight:bold;margin:16pt 0 6pt;padding-left:8pt;border-left:3pt solid #0B192C;color:#0B192C;text-transform:uppercase;">${formatted.replace(/^###\s+/, '')}</h3>`;
        if (/^##\s+/.test(t)) return `<h2 style="font-size:13pt;font-weight:bold;text-align:center;margin:16pt 0 10pt;color:#0B192C;">${formatted.replace(/^##\s+/, '')}</h2>`;
        if (/^>\s+/.test(t)) return `<blockquote style="margin:10pt 14pt;padding:10pt 14pt;border-left:3.5pt solid #EA580C;background:#F8FAFC;font-style:italic;color:#0F172A;">${formatted.replace(/^&gt;\s+/, '')}</blockquote>`;
        return `<p style="margin:6pt 0;text-align:justify;line-height:1.5;">${formatted}</p>`;
      })
      .join('\n');

    const docHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>Peça Jurídica</title>
<style>@page { size: A4; margin: 2.5cm 2.5cm 2.5cm 3cm; } body { font-family: "Times New Roman", Georgia, serif; font-size: 12pt; color: #111827; }</style>
</head><body>${htmlBody}</body></html>`;

    const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeEd = String(editalSelecionado?.numeroEdital || 'Edital').replace(/[^a-zA-Z0-9_-]+/g, '_');
    a.download = `${tipoPeca === 'ESCLARECIMENTO' ? 'Esclarecimento' : 'Impugnacao'}_${safeEd}.doc`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast.success('Peça jurídica exportada em Word (.doc) para edição!');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-6 md:p-8 lg:p-12 font-sans">
      {/* SELETOR DE EDITAL E LEITURA FUNDAMENTADA */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 md:p-8 shadow-sm space-y-6">
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <span className="p-2.5 bg-orange-600 text-white rounded-2xl shadow-md shrink-0">
                <ShieldAlert size={24} />
              </span>
              <div className="min-w-0">
                <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
                  Impugnação de Editais & Auditoria Preventiva
                </h1>
          <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-[11px] font-semibold text-amber-950">
            <span className="font-black uppercase tracking-wide text-amber-800">Regra do Art. 164 (Lei 14.133/2021):</span>
            <span>Impugnações e pedidos de esclarecimento devem ser protocolados até <strong>3 dias úteis antes</strong> da data de abertura do certame.</span>
          </div>
                <p className="text-xs text-slate-500 font-medium">
                  Audite ilegalidades, cláusulas restritivas e calcule tempestividade recursal sob a Lei 14.133/2021.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto lg:justify-end">
              <select
                value={tipoPeca}
                onChange={(e) => {
                  const novoTipo = e.target.value as TipoPecaJuridica;
                  usuarioAlterouTipoRef.current = true;
                  setTipoPeca(novoTipo);
                  if (streamingAuditText && editalSelecionado) {
                    const empNome = selectedCompany?.razaoSocial || 'EMPRESA LICITANTE';
                    const empCnpj = selectedCompany?.cnpj || 'CNPJ não informado';
                    const empLocal = [selectedCompany?.municipio, selectedCompany?.uf].filter(Boolean).join('/') || 'Brasil';
                    setStreamingAuditText(
                      montarPecaDeterministica({
                        tipoPeca: novoTipo,
                        orgao: editalSelecionado.orgao || 'Órgão Licitante',
                        numeroEdital: editalSelecionado.numeroEdital || editalSelecionado.id,
                        dataSessao: resolverDataSessaoEdital(editalSelecionado),
                        empNome,
                        empCnpj,
                        empLocal,
                        apontamentos: apontamentosAuditados,
                      }),
                    );
                  }
                }}
                className="w-full sm:w-auto max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-[#0B192C]"
              >
                <option value="IMPUGNACAO">Impugnação Consolidada — Art. 164</option>
                <option value="ESCLARECIMENTO">Pedido de Esclarecimento — Art. 164</option>
                <option value="IMPUGNACAO_SUSPENSIVA">Impugnação com Pedido de Suspensão e Republicação — Art. 55, § 1º</option>
                <option value="RECURSO_ADMINISTRATIVO">Recurso Administrativo — Art. 165, I</option>
                <option value="CONTRARRAZOES">Contrarrazões de Recurso — Art. 165, § 4º</option>
                <option value="REPRESENTACAO_TCU">Representação ao Tribunal de Contas — Art. 170, § 4º</option>
              </select>
              <button
                type="button"
                onClick={() => executarAnaliseImpugnacao()}
                disabled={analisando || !editalSelecionado}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#EA580C] hover:bg-orange-600 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white transition active:scale-95 disabled:opacity-50 shadow-md cursor-pointer shrink-0 whitespace-nowrap"
              >
                {analisando ? <Loader2 size={16} className="animate-spin" /> : <Gavel size={16} />}
                {analisando ? 'Auditando Edital...' : 'Auditar Impugnação'}
              </button>
            </div>
          </div>

          {editalSelecionado && (
            <div className="w-full max-w-full rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] leading-relaxed text-amber-950 break-words whitespace-normal">
              <span className="font-extrabold">Recomendação Estratégica: {recomendacaoJuridica.tituloCurto}</span> — {recomendacaoJuridica.justificativa}
            </div>
          )}
        </div>

        <EditalSelector
          label="Edital / Processo para Impugnação"
          selectedId={urlEditalId}
          onSelectEdital={handleSelectEdital}
        />

        {/* PAINEL DE LEITURA FUNDAMENTADA */}
        {(isAuditStreaming || streamingAuditText) && (
          <div className="bg-white border border-slate-300 rounded-2xl p-6 sm:p-8 shadow-md text-[#0F172A] space-y-4 animate-in fade-in">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-orange-50 border border-orange-200 rounded-lg">
                  <Scale className="w-5 h-5 text-orange-600" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#0B192C] tracking-wide">
                    Diagnóstico Jurídico para Impugnação
                  </h3>
                  <span className="text-xs text-slate-600">
                    Art. 164 da Lei 14.133/2021 — Prazo tempestivo: até 3 dias úteis antes da abertura
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 max-w-full">
                {isAuditStreaming ? (
                  <span className="flex items-center gap-1.5 text-[10px] text-orange-600 font-bold bg-orange-50 text-orange-800 px-2.5 py-1 rounded-full border border-orange-200">
                    <span className="h-2 w-2 rounded-full bg-orange-500 animate-ping" />
                    Lendo Edital no PNCP...
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[10px] text-emerald-800 font-bold bg-emerald-50 text-emerald-800 px-2.5 py-1 rounded-full border border-emerald-200">
                    <CheckCircle size={12} />
                    Leitura Concluída
                  </span>
                )}
                {streamingAuditText && (
                  <>
                    <button
                      type="button"
                      onClick={() => setModoEdicao((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 px-2.5 py-1 text-[11px] font-bold text-[#0B192C] transition cursor-pointer"
                      title="Editar ou acrescentar texto diretamente no sistema"
                    >
                      <Pencil size={13} />
                      {modoEdicao ? 'Visualizar Peça' : 'Editar Texto'}
                    </button>
                    <button
                      type="button"
                      onClick={baixarImpugnacaoWord}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0B192C] hover:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white transition cursor-pointer"
                      title="Baixar em Word (.doc) para editar"
                    >
                      <FileText size={13} />
                      Baixar Word
                    </button>
                    <button
                      type="button"
                      onClick={baixarImpugnacaoPdfTimbrado}
                      className="inline-flex items-center gap-1 rounded-lg bg-orange-600 hover:bg-orange-500 px-2.5 py-1 text-[11px] font-bold text-white transition cursor-pointer"
                      title="Exportar Impugnação em PDF Timbrado"
                    >
                      <Download size={13} />
                      PDF Timbrado
                    </button>
                    <button
                      type="button"
                      onClick={copiarTexto}
                      className="p-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg text-slate-700 hover:text-[#0B192C] transition cursor-pointer"
                      title="Copiar texto fundamentado"
                    >
                      <Copy size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="bg-white text-[#111827] p-6 sm:p-10 rounded-xl border border-slate-200 shadow-inner max-h-[680px] overflow-y-auto text-[14px] sm:text-[15px] leading-relaxed">
              {modoEdicao ? (
                <textarea
                  value={streamingAuditText}
                  onChange={(e) => setStreamingAuditText(e.target.value)}
                  className="w-full min-h-[520px] font-sans text-[14px] sm:text-[15px] text-[#111827] bg-white leading-relaxed focus:outline-none resize-y"
                />
              ) : (
                <div className="text-[#111827] prose prose-slate max-w-none">
                  <ChatMessage content={streamingAuditText} isStreaming={isAuditStreaming} />
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ESTEIRA DE GESTÃO DE IMPUGNAÇÕES */}
      <KanbanImpugnacao />
    </div>
  );
}
