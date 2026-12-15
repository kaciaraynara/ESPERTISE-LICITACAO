import { keywordsForCnae } from './cnae-to-keywords.service';

export type NivelViabilidade = 'PRONTO' | 'ATENCAO' | 'FORA';

export interface CompanyCnaeProfile {
  cnaePrincipal?: string | null;
  cnaesSecundarios?: string[] | null;
  palavrasChave?: string[] | null;
  nicho?: string[] | null;
  uf?: string | null;
  porte?: string | null;
}

export interface CnaeCompatibilityResult {
  cnaeCompativel: boolean;
  bloqueadoPorTermoNegativo: boolean;
  termoBloqueador?: string;
  termosEncontrados: string[];
  mensagemCnae: string;
}

export interface NoticeViabilityResult extends CnaeCompatibilityResult {
  nivel: NivelViabilidade;
  pontuacao: number;
  motivosPositivos: string[];
  alertas: string[];
}

interface SegmentRule {
  id: string;
  cnaePrefixes: RegExp;
  cnaeTextTriggers: string[];
  positiveTerms: string[];
  negativeBlockers: string[];
}

const SEGMENT_RULES: SegmentRule[] = [
  {
    id: 'vestuario',
    cnaePrefixes: /^(13|14|15|4641|4642|4781|4782)/,
    cnaeTextTriggers: ['vestuario', 'roupa', 'confeccao', 'uniforme', 'calcado', 'textil', 'tecido'],
    positiveTerms: [
      'vestuario', 'uniforme', 'uniformes', 'fardamento', 'roupa', 'roupas',
      'calcado', 'calcados', 'textil', 'tecido', 'confeccao', 'camisa', 'camiseta',
      'calca', 'jaleco', 'agasalho', 'bota', 'botina', 'tenis', 'meia', 'avental',
      'enxoval', 'toalha', 'lencol', 'epitecido', 'bone',
    ],
    negativeBlockers: [
      'lavadora de roupa', 'lavadora de roupas', 'maquina de lavar', 'maquina de lavar roupas', 'centrifuga de roupa', 'centrifuga de roupas', 'tanquinho', 'secadora de roupa', 'secadora de roupas', 'secadora industrial', 'calandra', 'passadeira', 'eletrodomestico',
      'papel toalha', 'papel higienico', 'dispenser de papel', 'dispensador de papel', 'dispensadores de papel', 'sabonete liquido', 'suporte para papel',
      'confeccao de placa', 'confeccao de placas', 'placa de honra', 'placas de honra', 'placa de homenagem', 'trofeu', 'trofeus', 'medalha', 'medalhas', 'carimbo', 'carimbos', 'banner', 'faixa', 'adesivo', 'impressao grafica', 'servicos graficos',
      'insumo hospitalar', 'insumos hospitalares', 'medicamento', 'medicamentos',
      'seringa', 'cateter', 'cirurgico', 'cirurgica', 'odontologico', 'laboratorial',
      'pavimentacao', 'asfalto', 'rede de esgoto', 'esgotamento sanitario', 'terraplenagem',
      'merenda escolar', 'genero alimenticio', 'generos alimenticios', 'combustivel',
      'licenca de software', 'desenvolvimento de software',
    ],
  },
  {
    id: 'engenharia',
    cnaePrefixes: /^(41|42|43|711)/,
    cnaeTextTriggers: ['engenharia', 'construcao', 'obra', 'edificacao', 'arquitetura', 'reforma', 'pavimentacao'],
    positiveTerms: [
      'obra', 'obras', 'construcao', 'engenharia', 'reforma', 'pavimentacao',
      'drenagem', 'edificacao', 'manutencao predial', 'saneamento', 'esgoto',
      'terraplenagem', 'arquitetura', 'projeto basico', 'projeto executivo',
      'infraestrutura', 'impermeabilizacao', 'instalacao eletrica', 'estrutura metalica',
      'alvenaria', 'pintura predial', 'asfaltica',
    ],
    negativeBlockers: [
      'genero alimenticio', 'generos alimenticios', 'merenda escolar', 'fornecimento de refeicao',
      'coffee break', 'cesta basica', 'medicamento', 'medicamentos', 'insumos hospitalares',
      'vestuario', 'uniformes escolares', 'fardamento', 'papelaria', 'cartucho de toner',
    ],
  },
  {
    id: 'ti_software',
    cnaePrefixes: /^(262|582|62|63|4651|4751|9511)/,
    cnaeTextTriggers: ['software', 'informatica', 'tecnologia da informacao', 'sistemas', 'computacao', 'processamento de dados', 'equipamentos de informatica'],
    positiveTerms: [
      'software', 'tecnologia da informacao', 'informatica', 'computador',
      'computadores', 'notebook', 'monitor', 'servidor de rede', 'servidores de rede', 'servidor rack', 'servidor torre', 'rede de dados', 'nuvem',
      'cloud', 'suporte tecnico', 'licenca de software', 'licenciamento', 'desenvolvimento de sistemas',
      'banco de dados', 'datacenter', 'ciberseguranca', 'impressora', 'periferico',
      'saas', 'erp', 'aplicativo', 'microcomputador', 'workstation', 'switch', 'roteador', 'nobreak',
    ],
    negativeBlockers: [
      'servidores publicos', 'servidor publico', 'folha de pagamento', 'instituicao financeira',
      'seguro automotivo', 'seguro veicular', 'instrumentos musicais', 'instrumento musical',
      'rede de esgoto', 'esgotamento sanitario', 'pavimentacao', 'asfalto', 'terraplenagem',
      'obra civil', 'merenda escolar', 'genero alimenticio', 'generos alimenticios',
      'medicamento', 'medicamentos', 'lavadora de roupa', 'vestuario', 'fardamento', 'aparelho auditivo',
    ],
  },
  {
    id: 'alimentos',
    cnaePrefixes: /^(10|11|463|472|56)/,
    cnaeTextTriggers: ['alimento', 'alimenticio', 'alimentacao', 'merenda', 'refeicao', 'restaurante', 'padaria', 'hortifruti'],
    positiveTerms: [
      'alimento', 'alimentos', 'alimenticio', 'alimenticios', 'alimentacao', 'merenda',
      'refeicao', 'refeicoes', 'hortifruti', 'carne', 'leite', 'pao', 'cafe',
      'coffee break', 'cesta basica', 'cestas basicas', 'bebida', 'agua mineral',
      'acucar', 'arroz', 'feijao', 'nutricao',
    ],
    negativeBlockers: [
      'engenharia', 'obra civil', 'pavimentacao', 'asfaltica', 'rede de esgoto',
      'software', 'licenciamento de sistema', 'medicamento', 'medicamentos',
      'insumos hospitalares', 'vestuario', 'fardamento',
    ],
  },
  {
    id: 'saude_medicamentos',
    cnaePrefixes: /^(21|4644|4645|4664|4771|4773|86)/,
    cnaeTextTriggers: ['medicamento', 'farmaceutic', 'hospitalar', 'saude', 'medico', 'odontologico', 'laboratorial'],
    positiveTerms: [
      'medicamento', 'medicamentos', 'hospitalar', 'hospitalares', 'medico', 'medicos',
      'odontologico', 'laboratorial', 'enfermagem', 'insumo hospitalar', 'farmaceutico',
      'reagente', 'seringa', 'curativo', 'equipamento medico', 'material hospitalar',
      'vacina', 'diagnostico', 'hemodialise',
    ],
    negativeBlockers: [
      'pavimentacao', 'asfalto', 'obra civil', 'terraplenagem', 'rede de esgoto',
      'merenda escolar', 'genero alimenticio', 'vestuario', 'fardamento',
      'licenca de software',
    ],
  },
  {
    id: 'financeiro_bancario',
    cnaePrefixes: /^(64|65|66)/,
    cnaeTextTriggers: ['banco', 'bancos', 'bancario', 'financeiro', 'financeira', 'credito', 'seguro', 'previdencia', 'arrecadacao'],
    positiveTerms: [
      'bancario', 'servicos bancarios', 'folha de pagamento', 'arrecadacao', 'credito',
      'emprestimo', 'consignado', 'conta corrente', 'pagamento de servidores',
      'vale alimentacao', 'vale refeicao', 'cartao corporativo', 'seguro', 'seguros',
      'previdencia', 'capitalizacao', 'instituicao financeira', 'fidelidade',
    ],
    negativeBlockers: [
      'conteiner', 'container', 'fogao', 'geladeira', 'piso vinilico', 'merenda escolar',
      'genero alimenticio', 'pavimentacao', 'asfalto', 'terraplenagem', 'medicamento',
      'seringa', 'web site', 'website', 'software', 'carteira escolar', 'carteiras escolares',
      'mudas', 'plantas ornamentais', 'refeicoes', 'self-service',
    ],
  },
  {
    id: 'eletrico_eletrodomesticos',
    cnaePrefixes: /^(4649|4753|4754)/,
    cnaeTextTriggers: ['equipamentos eletricos', 'eletrodomestico', 'eletrodomesticos', 'material eletrico', 'materiais eletricos'],
    positiveTerms: [
      'material eletrico', 'materiais eletricos', 'equipamento eletrico', 'equipamentos eletricos',
      'eletrodomestico', 'eletrodomesticos', 'luminaria', 'lampada', 'cabo eletrico', 'disjuntor',
      'quadro eletrico', 'ventilador', 'ar condicionado', 'geladeira', 'fogao', 'microondas',
      'bebedouro', 'freezer', 'tomada', 'interruptor',
    ],
    negativeBlockers: [
      'leiloeiro', 'leilao de bens', 'alienacao de bens moveis', 'bens inserviveis',
      'medicamento', 'medicamentos', 'merenda escolar', 'genero alimenticio',
      'pavimentacao', 'asfalto', 'show pirotecnico', 'controle de pragas',
    ],
  },
  {
    id: 'vestuario_calcados',
    cnaePrefixes: /^(141|142|153|4642|4643|4781|4782)/,
    cnaeTextTriggers: ['vestuario', 'roupa', 'roupas', 'uniforme', 'fardamento', 'calcado', 'calcados', 'confeccao de pecas do vestuario'],
    positiveTerms: [
      'uniforme', 'uniformes', 'fardamento', 'vestuario', 'camiseta', 'camisetas', 'calca', 'calcas',
      'jaleco', 'jalecos', 'colete', 'coletes', 'calcado', 'calcados', 'botina', 'botinas', 'bota',
      'tenis', 'enxoval', 'tecido', 'tecidos', 'epi vestuario', 'boné', 'bone',
    ],
    negativeBlockers: [
      'software', 'saas', 'sistema de informacao', 'licenciamento de software', 'gestao eletronica de documentos',
      'ged', 'tecnologia da informacao', 'implantacao de solucao', 'disponibilizacao continuada',
      'engenharia', 'obra civil', 'pavimentacao', 'asfalto', 'terraplenagem', 'serralheria',
      'medicamento', 'medicamentos', 'protese dentaria', 'merenda escolar', 'genero alimenticio',
      'servicos graficos', 'calendario', 'cracha', 'maquete', 'ferro de passar', 'maquina de lavar',
    ],
  },
];

function _normKwText(v: string): string {
  return String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function sanitizeProfileKeywordsForCnae(
  cnaePrincipal?: string | null,
  cnaesSecundarios?: string[] | null,
  palavrasChave?: string[] | null,
): string[] {
  const input = Array.isArray(palavrasChave)
    ? Array.from(new Set(palavrasChave.map((k) => String(k || '').trim()).filter(Boolean)))
    : [];
  if (input.length === 0) return [];

  const cnaesRaw = [cnaePrincipal, ...(Array.isArray(cnaesSecundarios) ? cnaesSecundarios : [])]
    .filter(Boolean)
    .map(String);
  const cnaeDigits = cnaesRaw.map((c) => c.replace(/\D/g, '')).filter(Boolean);
  const cnaeNorm = _normKwText(cnaesRaw.join(' '));
  if (!cnaeNorm) return input;

  const activeRules = SEGMENT_RULES.filter(
    (rule) =>
      cnaeDigits.some((d) => rule.cnaePrefixes.test(d)) ||
      rule.cnaeTextTriggers.some((t) => cnaeNorm.includes(_normKwText(t))),
  );

  if (activeRules.length === 0) return input;

  const activeRuleIds = new Set(activeRules.map((r) => r.id));
  const activePositives = new Set(activeRules.flatMap((r) => r.positiveTerms.map(_normKwText)));
  const activeBlockers = activeRules.flatMap((r) => r.negativeBlockers.map(_normKwText));
  const otherPositives = new Set(
    SEGMENT_RULES.filter((r) => !activeRuleIds.has(r.id)).flatMap((r) =>
      r.positiveTerms.map(_normKwText),
    ),
  );

  const sanitized = input.filter((kw) => {
    const k = _normKwText(kw);
    if (!k) return false;
    if (activeBlockers.some((b) => k.includes(b) || b.includes(k))) return false;
    if (cnaeNorm.includes(k)) return true;
    if (activePositives.has(k)) return true;
    if (otherPositives.has(k)) return false;
    return true;
  });

  if (sanitized.length > 0) return sanitized;
  if (cnaePrincipal) {
    return keywordsForCnae(cnaePrincipal).slice(0, 10);
  }
  return [];
}


const STOPWORDS = new Set([
  'para', 'como', 'mais', 'pelo', 'pela', 'comercio', 'servicos', 'servico',
  'varejista', 'atacadista', 'fabricacao', 'manutencao', 'geral', 'outros',
  'outras', 'atividade', 'atividades', 'empresa', 'ltda', 'eireli', 'cnpj',
  'artigos', 'produtos', 'materiais', 'equipamentos', 'fornecimento', 'aquisicao',
  'especificadas', 'especificado', 'anteriormente', 'multiplos', 'carteira',
  'sistema', 'sistemas', 'solucao', 'solucoes', 'gestao', 'controle', 'apoio',
  'prestacao', 'contratacao', 'especializada', 'acessorios', 'acessorio', 'diversos', 'diversas', 'pecas', 'itens', 'unidades',
  'comercial', 'gerais', 'nacional', 'brasil', 'demais', 'natural', 'naturais',
  'processamento', 'producao', 'extracao', 'distribuicao', 'especificados',
]);

const ACCENT_QUERY_VARIANTS: Record<string, string[]> = {
  informatica: ['informatica', 'informática'],
  construcao: ['construcao', 'construção'],
  manutencao: ['manutencao', 'manutenção'],
  refeicao: ['refeicao', 'refeição'],
  refeicoes: ['refeicoes', 'refeições'],
  alimentacao: ['alimentacao', 'alimentação'],
  alimenticio: ['alimenticio', 'alimentício'],
  alimenticios: ['alimenticios', 'alimentícios'],
  saude: ['saude', 'saúde'],
  educacao: ['educacao', 'educação'],
  vestuario: ['vestuario', 'vestuário'],
  calcado: ['calcado', 'calçado'],
  calcados: ['calcados', 'calçados'],
  confeccao: ['confeccao', 'confecção'],
  veiculo: ['veiculo', 'veículo'],
  veiculos: ['veiculos', 'veículos'],
  mobiliario: ['mobiliario', 'mobiliário'],
  eletronico: ['eletronico', 'eletrônico'],
  eletrica: ['eletrica', 'elétrica'],
  hidraulica: ['hidraulica', 'hidráulica'],
  quimico: ['quimico', 'químico'],
  farmacia: ['farmacia', 'farmácia'],
  odontologico: ['odontologico', 'odontológico'],
  cirurgico: ['cirurgico', 'cirúrgico'],
  bancario: ['bancario', 'bancário'],
  credito: ['credito', 'crédito'],
  arrecadacao: ['arrecadacao', 'arrecadação'],
  previdencia: ['previdencia', 'previdência'],
  cartao: ['cartao', 'cartão'],
  licenca: ['licenca', 'licença'],
  instalacao: ['instalacao', 'instalação'],
  edificacao: ['edificacao', 'edificação'],
  pavimentacao: ['pavimentacao', 'pavimentação'],
  impermeabilizacao: ['impermeabilizacao', 'impermeabilização'],
  tecnologia: ['tecnologia'],
  computador: ['computador'],
  software: ['software'],
};

export function expandSearchTermsWithAccents(terms: string[]): string[] {
  const out = new Set<string>();
  for (const t of terms) {
    const clean = String(t || '').trim();
    if (clean.length < 3) continue;
    out.add(clean);
    const norm = normalizeText(clean);
    const variants = ACCENT_QUERY_VARIANTS[norm];
    if (variants) {
      variants.forEach((v) => out.add(v));
    }
  }
  return Array.from(out);
}

export function normalizeText(value: string | null | undefined): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function containsWholeTerm(textNorm: string, termNorm: string): boolean {
  if (!termNorm || termNorm.length < 3) return false;
  const escaped = termNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(textNorm);
}

export function buildCompanyCnaeTerms(company: CompanyCnaeProfile): {
  cnaes: string[];
  positiveTerms: string[];
  negativeBlockers: string[];
} {
  const cnaes = [
    String(company.cnaePrincipal || '').trim(),
    ...(Array.isArray(company.cnaesSecundarios) ? company.cnaesSecundarios : []),
  ]
    .map((c) => String(c || '').trim())
    .filter(Boolean);

  const positive = new Set<string>();
  const negative = new Set<string>();
  const matchedSegments = new Set<string>();

  for (const cnae of cnaes) {
    const digits = cnae.replace(/\D/g, '');
    const textNorm = normalizeText(cnae);

    for (const rule of SEGMENT_RULES) {
      const prefixHit = Boolean(digits && rule.cnaePrefixes.test(digits));
      const textHit = rule.cnaeTextTriggers.some((t) => textNorm.includes(t));
      if (prefixHit || textHit) {
        matchedSegments.add(rule.id);
        rule.positiveTerms.forEach((t) => positive.add(normalizeText(t)));
        rule.negativeBlockers.forEach((b) => negative.add(normalizeText(b)));
      }
    }

    for (const kw of keywordsForCnae(cnae)) {
      const norm = normalizeText(kw);
      if (norm.length >= 4 && !STOPWORDS.has(norm)) {
        positive.add(norm);
      }
    }

    textNorm
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !STOPWORDS.has(w))
      .forEach((w) => positive.add(w));
  }

  for (const rawTerm of [...(company.palavrasChave || []), ...(company.nicho || [])]) {
    const norm = normalizeText(rawTerm);
    if (norm.length >= 3 && !STOPWORDS.has(norm)) {
      positive.add(norm);
    }
  }

  // Se uma empresa multi-CNAE tiver termos positivos explícitos de outro segmento,
  // não bloqueia termos que ela própria marcou como positivos.
  for (const pos of positive) {
    negative.delete(pos);
  }

  return {
    cnaes,
    positiveTerms: Array.from(positive),
    negativeBlockers: Array.from(negative),
  };
}

export function extractNoticeSearchableText(notice: {
  object?: string | null;
  objeto?: string | null;
  objetoCompra?: string | null;
  items?: Array<{ description?: string | null; descricao?: string | null; descricaoCompleta?: string | null }> | null;
  extractedItems?: Array<{ descricao?: string | null; description?: string | null }> | null;
  extractedTextSnippet?: string | null;
}): string {
  const parts: string[] = [
    String(notice.object || notice.objeto || notice.objetoCompra || ''),
  ];

  const allItems = [...(notice.items || []), ...(notice.extractedItems || [])];
  for (const it of allItems.slice(0, 40)) {
    const desc = it?.description || (it as any)?.descricao || (it as any)?.descricaoCompleta;
    if (desc) parts.push(String(desc));
  }

  if (notice.extractedTextSnippet) {
    parts.push(String(notice.extractedTextSnippet).slice(0, 4000));
  }

  return normalizeText(parts.join(' '));
}

export function evaluateCnaeCompatibility(
  company: CompanyCnaeProfile,
  searchableTextNorm: string,
): CnaeCompatibilityResult {
  const { cnaes, positiveTerms, negativeBlockers } = buildCompanyCnaeTerms(company);

  if (cnaes.length === 0 && positiveTerms.length === 0) {
    return {
      cnaeCompativel: false,
      bloqueadoPorTermoNegativo: false,
      termosEncontrados: [],
      mensagemCnae: 'Cadastre o CNAE principal ou palavras-chave da empresa para validar aderência.',
    };
  }

  const blockerFound = negativeBlockers.find((neg) => containsWholeTerm(searchableTextNorm, neg));
  if (blockerFound) {
    return {
      cnaeCompativel: false,
      bloqueadoPorTermoNegativo: true,
      termoBloqueador: blockerFound,
      termosEncontrados: [],
      mensagemCnae: `Fora do escopo do CNAE (${company.cnaePrincipal || cnaes[0] || 'empresa'}): edital contém termo incompatível ("${blockerFound}").`,
    };
  }

  const termosEncontrados = positiveTerms.filter((t) => containsWholeTerm(searchableTextNorm, t));
  const cnaeCompativel = termosEncontrados.length > 0;

  return {
    cnaeCompativel,
    bloqueadoPorTermoNegativo: false,
    termosEncontrados,
    mensagemCnae: cnaeCompativel
      ? `Compatível com a atividade econômica (${company.cnaePrincipal || cnaes[0] || 'segmento cadastrado'}): ${termosEncontrados.slice(0, 3).join(', ')}.`
      : `Objeto e itens do edital não correspondem aos CNAEs cadastrados (${cnaes.join(', ') || 'não informado'}).`,
  };
}

export function evaluateNoticeViability(
  notice: {
    object?: string | null;
    uf?: string | null;
    estimatedValue?: number | null;
    closingAt?: Date | string | null;
    openingAt?: Date | string | null;
    items?: Array<{ description?: string | null }> | null;
    extractedItems?: Array<{ descricao?: string | null }> | null;
    extractedTextSnippet?: string | null;
  },
  company: CompanyCnaeProfile,
  docsStats: {
    carregado: boolean;
    documentosCofre: number;
    certidoesValidas: number;
    certidoesPendentes: number;
  },
): NoticeViabilityResult {
  const searchableTextNorm = extractNoticeSearchableText(notice);
  const compat = evaluateCnaeCompatibility(company, searchableTextNorm);

  const motivosPositivos: string[] = [];
  const alertas: string[] = [];

  const valor = notice.estimatedValue != null && Number(notice.estimatedValue) > 0 ? Number(notice.estimatedValue) : null;
  const rawDate = notice.closingAt || notice.openingAt || null;
  let diasRestantes: number | null = null;
  if (rawDate) {
    const ms = new Date(rawDate).getTime();
    if (!Number.isNaN(ms)) {
      diasRestantes = Math.ceil((ms - Date.now()) / (1000 * 60 * 60 * 24));
    }
  }

  // Trava eliminatória: fora do CNAE ou termo bloqueador nunca pontua > 15% e nunca vira PRONTO/ATENCAO
  if (!compat.cnaeCompativel || compat.bloqueadoPorTermoNegativo) {
    alertas.push(compat.mensagemCnae);
    const capScore = compat.bloqueadoPorTermoNegativo ? 0 : 10;
    return {
      ...compat,
      nivel: 'FORA',
      pontuacao: capScore,
      motivosPositivos,
      alertas,
    };
  }

  // Guardrail anti-falso-positivo para ramos conflitantes (ex.: balistico/mobiliario/TI/funerario em vestuario)
  const objNorm = String(notice.object || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const cnaeDigits = String(company.cnaePrincipal || '').replace(/\D/g, '');
  const ehEmpresaVestuario = /^(141|142|4642|4781|4782)/.test(cnaeDigits);
  const falsoPositivoVestuario =
    ehEmpresaVestuario &&
    /\b(colete\s+balistico|balistico|persiana|persianas|mesa\s+de\s+madeira|mobiliario|moveis\s+de\s+escritorio|urna\s+funeraria|funerari|software|licenca\s+de\s+uso|informatica|computador|notebook|servidor\s+de\s+rede|pavimentacao|asfalto|medicamento|merenda\s+escolar)\b/.test(objNorm) &&
    !/\b(uniforme|uniformes|vestuario|fardamento|camiseta|camisa|calca|jaleco|avental|confeccao)\b/.test(objNorm);

  if (falsoPositivoVestuario) {
    alertas.push('Objeto principal de setor incompatível com o CNAE principal da empresa');
    return {
      ...compat,
      cnaeCompativel: false,
      bloqueadoPorTermoNegativo: true,
      nivel: 'FORA',
      pontuacao: 10,
      motivosPositivos,
      alertas,
    };
  }

  // Score granular de aderência ao CNAE (24 a 50 pontos) — evita scores massificados (83%/78%)
  const qtdTermos = compat.termosEncontrados.length;
  const bateuNoObjeto = compat.termosEncontrados.some((t) => {
    const tn = String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return tn.length >= 3 && objNorm.includes(tn);
  });
  let pontuacao = bateuNoObjeto
    ? Math.min(50, 32 + Math.min(qtdTermos, 4) * 4 + (qtdTermos >= 5 ? 2 : 0))
    : Math.min(36, 24 + Math.min(qtdTermos, 3) * 4);
  motivosPositivos.push(`Aderente ao CNAE (${compat.termosEncontrados.slice(0, 3).join(', ')})`);

  const temPendenciaDoc =
    docsStats.certidoesPendentes > 0 ||
    (docsStats.carregado && docsStats.certidoesValidas < 3);

  if (!docsStats.carregado) {
    pontuacao += 10;
  } else if (docsStats.certidoesPendentes > 0) {
    const bonusParcial = Math.min(15, Math.round((docsStats.certidoesValidas / 13) * 20));
    pontuacao += bonusParcial;
    alertas.push(`${docsStats.certidoesPendentes} de 13 certidão(ões) pendente(s) no Cofre`);
  } else if (docsStats.documentosCofre === 0 && docsStats.certidoesValidas === 0) {
    pontuacao += 5;
    alertas.push('Anexe documentos no Cofre para confirmar habilitação');
  } else {
    pontuacao += 20;
    motivosPositivos.push('Documentação e certidões em dia');
  }

  if (diasRestantes !== null) {
    if (diasRestantes >= 15) {
      pontuacao += 15;
      motivosPositivos.push(`Prazo amplo (${diasRestantes} dias restantes)`);
    } else if (diasRestantes >= 8) {
      pontuacao += 13;
      motivosPositivos.push(`Prazo estratégico (${diasRestantes} dias restantes)`);
    } else if (diasRestantes >= 5) {
      pontuacao += 11;
      motivosPositivos.push(`Prazo adequado (${diasRestantes} dias restantes)`);
    } else if (diasRestantes >= 3) {
      pontuacao += 8;
      alertas.push(`Prazo curto (${diasRestantes} dias restantes)`);
    } else if (diasRestantes >= 1) {
      pontuacao += 4;
      alertas.push(`Prazo crítico (${diasRestantes} dia(s) restante(s))`);
    } else if (diasRestantes === 0) {
      pontuacao += 1;
      alertas.push('Encerramento hoje');
    } else {
      pontuacao = 15;
      alertas.push('Prazo encerrado');
    }
  }

  const ufEmpresa = String(company.uf || '').trim().toUpperCase();
  const ufEdital = String(notice.uf || '').trim().toUpperCase();
  if (ufEmpresa && ufEdital === ufEmpresa) {
    pontuacao += 10;
    motivosPositivos.push(`Sede no mesmo Estado (${ufEmpresa})`);
  } else if (ufEdital) {
    motivosPositivos.push(`Abrangência em ${ufEdital}`);
  }

  const porteNorm = String(company.porte || '').toUpperCase();
  const ehMei = /\bMEI\b/.test(porteNorm);
  const ehMeEpp = !ehMei && (/\b(ME|EPP)\b|MICRO|PEQUENO/.test(porteNorm) && !/DEMAIS|GRANDE/.test(porteNorm));

  if (valor !== null) {
    if (ehMei && valor > 81000) {
      pontuacao -= 15;
      alertas.push('Valor estimado acima do teto anual de faturamento do MEI (R$ 81 mil)');
    } else if (ehMeEpp && valor > 4800000) {
      pontuacao -= 18;
      alertas.push('Valor estimado acima do teto anual de ME/EPP (R$ 4,8 milhões)');
    } else if (valor <= 80000 && (ehMei || ehMeEpp)) {
      pontuacao += 6;
      motivosPositivos.push('Faixa exclusiva ME/EPP (até R$ 80 mil)');
    } else if (valor <= 500000) {
      pontuacao += 3;
    }
  }

  const finalScore = Math.max(0, Math.min(100, pontuacao));
  const prazoValido = diasRestantes === null || diasRestantes >= 0;

  let nivel: NivelViabilidade = 'FORA';
  if (prazoValido) {
    nivel = !temPendenciaDoc && (diasRestantes === null || diasRestantes >= 3) && finalScore >= 65
      ? 'PRONTO'
      : 'ATENCAO';
  }

  return {
    ...compat,
    nivel,
    pontuacao: finalScore,
    motivosPositivos,
    alertas,
  };
}

export function filtrarAvaliacoesAderentes<
  T extends { cnaeCompativel: boolean; bloqueadoPorTermoNegativo: boolean }
>(avaliacoes: T[]): { aderentes: T[]; foraDoPerfil: T[] } {
  const aderentes = avaliacoes.filter(
    (a) => a.cnaeCompativel === true && a.bloqueadoPorTermoNegativo === false,
  );
  const foraDoPerfil = avaliacoes.filter(
    (a) => a.cnaeCompativel !== true || a.bloqueadoPorTermoNegativo === true,
  );
  return { aderentes, foraDoPerfil };
}
