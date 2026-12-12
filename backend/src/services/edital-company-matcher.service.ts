import { prisma } from '../database/prisma';
import { ExtractedSpecsFicha } from './edital-deep-analyzer.service';
import { evaluateCnaeCompatibility, extractNoticeSearchableText } from './cnae-compatibility.service';

export interface ItemChecklistEmpresa {
  requisito: string;
  categoria: 'JURIDICA' | 'FISCAL' | 'ECONOMICA' | 'TECNICA';
  status: 'PRONTO' | 'VENCIDO' | 'FALTANDO';
  documentoEmpresa?: string;
  validade?: string | null;
}

export interface EstrategiaPraticaEmpresa {
  resumoExecutivo: string;
  beneficiosLc123: string[];
  impactosCaixaEHabilitacao: string[];
  oportunidadesImpugnacao: string[];
  itensForaDoPerfil: string[];
}

export interface CruzamentoEmpresaResultado {
  empresaId: string;
  razaoSocial: string;
  porte: string;
  cnaeCompativel: boolean;
  mensagemCnae: string;
  beneficioMeEppAplicavel: boolean;
  mensagemMeEpp: string;
  checklistDocumentos: ItemChecklistEmpresa[];
  totalProntos: number;
  totalPendentes: number;
  veredito3Linhas: string[];
  estrategiaPratica: EstrategiaPraticaEmpresa;
}

export async function cruzarEditalComEmpresa(
  notice: any,
  ficha: ExtractedSpecsFicha | null,
  companyId?: string | null,
  userId?: string | null,
  sourceMode?: string | null,
): Promise<CruzamentoEmpresaResultado | null> {
  if (!companyId && !userId) return null;

  const company = await prisma.company.findFirst({
    where: companyId ? { id: companyId } : { userId: userId! },
    select: {
      id: true,
      razaoSocial: true,
      porte: true,
      cnaePrincipal: true,
      palavrasChave: true,
      nicho: true,
      uf: true,
    },
  });

  if (!company) return null;

  const now = new Date();
  const [docs, certs] = await Promise.all([
    prisma.document.findMany({
      where: { companyId: company.id },
      orderBy: { atualizadoEm: 'desc' },
      select: {
        nome: true,
        tipo: true,
        status: true,
        validade: true,
        atualizadoEm: true,
      },
    }),
    prisma.companyCertificate.findMany({
      where: { companyId: company.id },
      orderBy: { updatedAt: 'desc' },
      select: {
        type: true,
        status: true,
        expirationDate: true,
        updatedAt: true,
      },
    }),
  ]);

  // 1. Compatibilidade rigorosa de CNAE (Principal + Secundários + Objeto + Itens do Edital)
  const searchableTextNorm = extractNoticeSearchableText({
    object: notice?.object,
    items: notice?.items,
    extractedItems: ficha?.secoes?.objetoContratacao?.itensDetalhados || ficha?.itensDetalhados,
  });
  const cnaeResult = evaluateCnaeCompatibility(company, searchableTextNorm);
  const cnaeCompativel = cnaeResult.cnaeCompativel;
  const mensagemCnae = cnaeResult.mensagemCnae;

  // 2. Porte e ME/EPP (jamais presumir ME/EPP quando porte não estiver preenchido ou em S/A)
  const porteStr = String(company.porte || '').trim().toUpperCase();
  const razaoUpper = String(company.razaoSocial || '').trim().toUpperCase();
  const ehSociedadeAnonima = /\bS\s*\/?\s*A\.?\b|SOCIEDADE\s+AN[ÔO]NIMA/i.test(razaoUpper);
  const ehMeEpp =
    !ehSociedadeAnonima &&
    (porteStr.includes('MEI') ||
      porteStr === 'ME' ||
      /\bME\b/.test(porteStr) ||
      porteStr.includes('EPP') ||
      porteStr.includes('MICRO') ||
      porteStr.includes('PEQUENO'));
  const editalTemExclusividadeMeEpp = Boolean(ficha?.secoes?.beneficioMeEpp?.exclusivoOuCotaMeEpp);

  let beneficioMeEppAplicavel = true;
  let mensagemMeEpp = 'Ampla concorrência — sua empresa pode participar normalmente.';
  if (editalTemExclusividadeMeEpp) {
    if (ehMeEpp) {
      beneficioMeEppAplicavel = true;
      mensagemMeEpp = `Benefício aplicável: edital com exclusividade/cota para ME/EPP e sua empresa está enquadrada como ${company.porte || 'ME/EPP'}.`;
    } else {
      beneficioMeEppAplicavel = false;
      mensagemMeEpp = `Atenção: o edital prevê cota ou exclusividade para ME/EPP e o porte da empresa é ${company.porte || 'Geral'}.`;
    }
  }

  // 3. Checklist Real de Documentos da Empresa vs Exigências do Edital (fonte unificada: Document + CompanyCertificate)
  const checkDoc = (
    matchTerms: string[],
    certType?: 'RECEITA' | 'FGTS' | 'TRABALHISTA' | 'ESTADUAL' | 'MUNICIPAL',
    exigeValidadeObrigatoria = false,
  ): { status: 'PRONTO' | 'VENCIDO' | 'FALTANDO'; nome?: string; validade?: string | null } => {
    const foundDoc = docs.find((d) => {
      const txt = `${d.nome} ${d.tipo}`.toLowerCase();
      return matchTerms.some((t) => txt.includes(t));
    });
    const foundCert = certType
      ? certs.find((c) => String(c.type || '').toUpperCase() === certType)
      : undefined;

    if (!foundDoc && !foundCert) return { status: 'FALTANDO' };

    const docVal = foundDoc?.validade ? new Date(foundDoc.validade) : null;
    const certVal = foundCert?.expirationDate ? new Date(foundCert.expirationDate) : null;

    let validadeEfetiva: Date | null = docVal;
    if (certVal) {
      if (!validadeEfetiva) {
        validadeEfetiva = certVal;
      } else {
        const docTs = foundDoc?.atualizadoEm ? new Date(foundDoc.atualizadoEm).getTime() : 0;
        const certTs = foundCert?.updatedAt ? new Date(foundCert.updatedAt).getTime() : 0;
        if (certTs > docTs || certVal.getTime() < validadeEfetiva.getTime()) {
          validadeEfetiva = certVal;
        }
      }
    }

    const validadeStr = validadeEfetiva ? validadeEfetiva.toLocaleDateString('pt-BR') : null;
    const vencidoPorData = validadeEfetiva ? validadeEfetiva < now : false;
    const certExpirada = foundCert?.status === 'EXPIRED';
    const docInvalido = foundDoc ? foundDoc.status !== 'valido' : false;

    if (vencidoPorData || docInvalido || (certExpirada && (!docVal || docVal < now))) {
      return {
        status: 'VENCIDO',
        nome: foundDoc?.nome || `Certidão ${certType || ''}`.trim(),
        validade: validadeStr,
      };
    }

    if (exigeValidadeObrigatoria && !validadeEfetiva) {
      return {
        status: 'FALTANDO',
        nome: foundDoc?.nome,
        validade: null,
      };
    }

    return {
      status: 'PRONTO',
      nome: foundDoc?.nome || `Certidão ${certType || ''}`.trim(),
      validade: validadeStr,
    };
  };

  const checklist: ItemChecklistEmpresa[] = [];

  // Jurídica e CNPJ
  const resCnpj = checkDoc(['cnpj', 'contrato social', 'estatuto', 'ato constitutivo']);
  checklist.push({
    requisito: 'Habilitação Jurídica — CNPJ e Contrato Social',
    categoria: 'JURIDICA',
    status: resCnpj.status,
    documentoEmpresa: resCnpj.nome,
    validade: resCnpj.validade,
  });

  // Fiscal Federal, FGTS e Trabalhista
  const resFed = checkDoc(['federal', 'pgfn', 'receita', 'conjunta'], 'RECEITA', true);
  checklist.push({
    requisito: 'Certidão Conjunta Federal RFB e PGFN',
    categoria: 'FISCAL',
    status: resFed.status,
    documentoEmpresa: resFed.nome,
    validade: resFed.validade,
  });

  const resFgts = checkDoc(['fgts', 'crf'], 'FGTS', true);
  checklist.push({
    requisito: 'Regularidade do FGTS',
    categoria: 'FISCAL',
    status: resFgts.status,
    documentoEmpresa: resFgts.nome,
    validade: resFgts.validade,
  });

  const resCndt = checkDoc(['cndt', 'trabalhista'], 'TRABALHISTA', true);
  checklist.push({
    requisito: 'Certidão Negativa de Débitos Trabalhistas',
    categoria: 'FISCAL',
    status: resCndt.status,
    documentoEmpresa: resCndt.nome,
    validade: resCndt.validade,
  });

  const resEst = checkDoc(['estadual', 'sefaz', 'fazenda estadual'], 'ESTADUAL', true);
  checklist.push({
    requisito: 'Regularidade Fiscal Estadual',
    categoria: 'FISCAL',
    status: resEst.status,
    documentoEmpresa: resEst.nome,
    validade: resEst.validade,
  });

  const resMun = checkDoc(['municipal', 'prefeitura', 'fazenda municipal'], 'MUNICIPAL', true);
  checklist.push({
    requisito: 'Regularidade Fiscal Municipal',
    categoria: 'FISCAL',
    status: resMun.status,
    documentoEmpresa: resMun.nome,
    validade: resMun.validade,
  });

  // Balanço Patrimonial (somente se não for explicitamente dispensado)
  const balancoText = ficha?.secoes?.documentosExigidosHabilitacao?.balancoPatrimonial || '';
  const balancoDispensado = /dispensad|não exigido/i.test(balancoText);
  if (!balancoDispensado) {
    const resBal = checkDoc(['balanço', 'balanco', 'dre', 'contábil', 'contabil']);
    checklist.push({
      requisito: 'Balanço Patrimonial e Demonstrações Contábeis',
      categoria: 'ECONOMICA',
      status: resBal.status,
      documentoEmpresa: resBal.nome,
      validade: resBal.validade,
    });
  }

  // Atestado Técnico (se citado no edital)
  const atestadoText = ficha?.secoes?.documentosExigidosHabilitacao?.atestadoTecnico || '';
  if (!/não exigido/i.test(atestadoText)) {
    const resAt = checkDoc(['atestado', 'capacidade técnica', 'capacidade tecnica', 'cat']);
    checklist.push({
      requisito: 'Atestado de Capacidade Técnica compatível',
      categoria: 'TECNICA',
      status: resAt.status,
      documentoEmpresa: resAt.nome,
      validade: resAt.validade,
    });
  }

  const totalProntos = checklist.filter((i) => i.status === 'PRONTO').length;
  const totalPendentes = checklist.length - totalProntos;

  // 4. Veredito Prático de Decisão (3 linhas simples)
  const linha1 = cnaeCompativel && beneficioMeEppAplicavel
    ? `✅ Aderência positiva: objeto compatível com a empresa (${company.razaoSocial}) e enquadramento regular.`
    : `⚠️ Atenção à aderência: ${!cnaeCompativel ? 'verifique a compatibilidade do CNAE com o objeto.' : mensagemMeEpp}`;

  const pendenciasNomes = checklist.filter((i) => i.status !== 'PRONTO').map((i) => i.requisito.split(' (')[0]);
  const linha2 = totalPendentes === 0
    ? `✅ Documentação em dia: todos os ${totalProntos} documentos principais estão válidos e prontos no seu cofre.`
    : `⚠️ Documentação: ${totalProntos} de ${checklist.length} prontos. Pendente/vencido: ${pendenciasNomes.slice(0, 3).join(', ')}${pendenciasNomes.length > 3 ? '...' : ''}.`;

  const temPdfReal = sourceMode === 'PDF_ANEXO_REAL';
  const totalVicios = ficha?.auditoria?.totalVicios || 0;
  const noticeMeta = (notice?.metadata && typeof notice.metadata === 'object' ? notice.metadata : {}) as Record<string, any>;
  const faltamAnexosTecnicos = Boolean(noticeMeta?.faltamAnexosTecnicos);
  const secoes = ficha?.secoes;
  const isFaltante = (v?: string | null) =>
    !v || /não especificado|remetido ao termo|verificar cláusula/i.test(v);
  const secoesEssenciaisIncompletas =
    !secoes ||
    isFaltante(secoes.documentosExigidosHabilitacao?.balancoPatrimonial) ||
    isFaltante(secoes.documentosExigidosHabilitacao?.atestadoTecnico) ||
    isFaltante(secoes.financeiroEContrato?.condicoesPagamento) ||
    isFaltante(secoes.financeiroEContrato?.vigenciaContrato);

  const linha3 = !temPdfReal
    ? 'Auditoria de cláusulas pendente: apenas os dados básicos do portal foram publicados. Anexe o documento do edital para checar exigências e riscos antes de disputar.'
    : totalVicios > 0
      ? `Alerta Jurídico: foram detectadas ${totalVicios} cláusula(s) restritiva(s) passíveis de impugnação antes da disputa.`
      : faltamAnexosTecnicos || secoesEssenciaisIncompletas
        ? 'Leitura parcial: o edital principal foi lido, mas seções essenciais (como Termo de Referência, Habilitação ou Pagamento) não foram detalhadas ou faltam anexos no portal. Confira os anexos ou protocole pedido de esclarecimento antes de precificar.'
        : 'Segurança Jurídica: todos os anexos publicados foram lidos e auditados integralmente — nenhuma cláusula restritiva encontrada nos arquivos analisados.';

  // 5. Estratégia Prática Direcionada à Empresa Ativa
  const valorEstimado = Number(notice?.estimatedValue || 0);
  const modalidadeNorm = String(notice?.modality || '').toLowerCase();
  const ehConcorrencia = modalidadeNorm.includes('concorr');
  const beneficiosLc123: string[] = [];

  if (ehMeEpp) {
    if (valorEstimado > 0 && valorEstimado <= 80000) {
      beneficiosLc123.push(
        `Exclusividade ME/EPP (Art. 48, I da LC 123/2006): valor estimado de R$ ${valorEstimado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} enquadra-se no limite de até R$ 80.000,00.`,
      );
    }
    if (editalTemExclusividadeMeEpp) {
      beneficiosLc123.push(
        'Cota reservada de até 25% ou item exclusivo previsto no edital para ME/EPP (Art. 48, III da LC 123/2006).',
      );
    }
    beneficiosLc123.push(
      `Empate ficto (Arts. 44 e 45 da LC 123/2006): direito de cobrir a melhor oferta em até 5 minutos se a diferença for de até ${ehConcorrencia ? '10% (Concorrência)' : '5% (Pregão)'}.`,
    );
  } else if (editalTemExclusividadeMeEpp) {
    beneficiosLc123.push(
      company.porte
        ? `Atenção ao porte (${company.porte}): este certame prevê itens exclusivos ou cota reservada de 25% para ME/EPP — participe apenas dos lotes de ampla concorrência.`
        : 'Porte da empresa não informado em Minha Empresa: defina se sua empresa é MEI, ME, EPP ou Demais para validar corretamente o enquadramento nos lotes exclusivos.',
    );
  } else {
    beneficiosLc123.push(
      company.porte
        ? `Empresa enquadrada como ${company.porte}: participação em ampla concorrência; atenção ao direito de desempate das ME/EPPs concorrentes na fase final.`
        : 'Porte da empresa não informado em Minha Empresa: complete o cadastro para ativar a validação automática de benefícios da LC 123/2006.',
    );
  }

  const textoSecoesConsolidado = [
    secoes?.documentosExigidosHabilitacao?.balancoPatrimonial,
    secoes?.documentosExigidosHabilitacao?.exigenciaIndicesContabeis,
    secoes?.documentosExigidosHabilitacao?.atestadoTecnico,
    secoes?.financeiroEContrato?.garantiaContratual,
    secoes?.financeiroEContrato?.condicoesPagamento,
    ficha?.explicacaoProfessor?.bloco2DisputaEPrazos?.resumoDidatico,
    ficha?.explicacaoProfessor?.bloco4GarantiasECustosOcultos?.resumoDidatico,
  ]
    .filter(Boolean)
    .join(' ');

  const garantiaDispensada =
    /(?:garantia\s+(?:de\s+proposta|contratual)|cau[cç][aã]o|seguro-garantia|fian[cç]a)[^.\n]{0,55}(?:n[ãa]o\s+(?:ser[áa]\s+)?exigid|dispensad|isenta|n[ãa]o\s+h[áa]\s+exig|n[ãa]o\s+se\s+aplica|sem\s+exig[êe]ncia)/i.test(
      textoSecoesConsolidado,
    ) ||
    /(?:dispensad[ao]|n[ãa]o\s+(?:ser[áa]\s+)?exigid[ao])[^.\n]{0,40}(?:garantia\s+(?:de\s+proposta|contratual)|cau[cç][aã]o)/i.test(
      textoSecoesConsolidado,
    );
  const planilhaDispensada =
    /(?:planilha\s+(?:de\s+)?(?:custos|composi[cç][aã]o)|bdi)[^.\n]{0,55}(?:n[ãa]o\s+h[áa]\s+exig|n[ãa]o\s+(?:ser[áa]\s+)?exigid|dispensad|n[ãa]o\s+se\s+aplica)/i.test(
      textoSecoesConsolidado,
    );

  const garantiaPropRaw = String((ficha as any)?.secoes?.financeiroEContrato?.garantiaProposta || '').trim();
  const garantiaNegadaExplicita =
    garantiaDispensada ||
    /(?:n[ãa]o\s+(?:ser[áa]\s+)?exigid|n[ãa]o\s+h[áa]\s+exig|dispensad|isent[ao]|sem\s+exig[êe]ncia|n[ãa]o\s+se\s+aplica|vedad[ao])/i.test(garantiaPropRaw) ||
    /garantia\s+(?:da\s+|de\s+)?(?:proposta|contratual|execu[çc][ãa]o)[^.\n]{0,55}(?:n[ãa]o\s+(?:ser[áa]\s+)?exigid|n[ãa]o\s+h[áa]\s+exig|dispensad|isent[ao]|n[ãa]o\s+se\s+aplica)/i.test(textoSecoesConsolidado);

  const impactosCaixaEHabilitacao: string[] = [];
  if (
    !garantiaNegadaExplicita &&
    /garantia\s+(?:de\s+proposta|contratual)|cau[cç][aã]o|seguro-garantia|fian[cç]a/i.test(textoSecoesConsolidado)
  ) {
    impactosCaixaEHabilitacao.push(
      'Garantia / Caução (Art. 58 ou 96 da Lei 14.133/2021): o edital menciona exigência de garantia financeira — provisione seguro-garantia, fiança ou caução antes da sessão.',
    );
  }
  if (!balancoDispensado) {
    const statusBal = checklist.find((c) => c.categoria === 'ECONOMICA')?.status;
    impactosCaixaEHabilitacao.push(
      statusBal === 'PRONTO'
        ? 'Qualificação Econômico-Financeira (Art. 69): Balanço Patrimonial localizado em dia no seu Cofre.'
        : 'Qualificação Econômico-Financeira (Art. 69): providencie ou atualize o Balanço Patrimonial e índices contábeis no Cofre antes da disputa.',
    );
  }
  if (!/não exigido/i.test(atestadoText)) {
    const statusAt = checklist.find((c) => c.categoria === 'TECNICA')?.status;
    impactosCaixaEHabilitacao.push(
      statusAt === 'PRONTO'
        ? 'Qualificação Técnica (Art. 67): Atestado de Capacidade Técnica localizado no Cofre — valide se o quantitativo atende ao exigido no Termo de Referência.'
        : 'Qualificação Técnica (Art. 67): o certame exige atestado técnico e não há atestado válido identificado no Cofre.',
    );
  }
  if (/amostra|prova\s+de\s+conceito|poc/i.test(textoSecoesConsolidado) && !/amostra[^.\n]{0,45}(?:n[ãa]o\s+(?:ser[áa]\s+)?exigid|dispensad)/i.test(textoSecoesConsolidado)) {
    impactosCaixaEHabilitacao.push(
      'Amostra / Prova de Conceito: preveja custo logístico e prazo de apresentação no cálculo do seu preço mínimo.',
    );
  }
  if (!planilhaDispensada && /planilha\s+(?:de\s+)?(?:custos|composi[cç][aã]o)|bdi/i.test(textoSecoesConsolidado)) {
    impactosCaixaEHabilitacao.push(
      'Planilha de Custos / BDI: prepare a planilha analítica detalhada antes da disputa para envio rápido na fase de proposta readequada.',
    );
  }

  const itensLista = ficha?.secoes?.objetoContratacao?.itensDetalhados || ficha?.itensDetalhados || [];
  const itensForaDoPerfil: string[] = [];
  if (Array.isArray(itensLista) && itensLista.length > 0 && !cnaeCompativel) {
    itensForaDoPerfil.push(
      `Os ${itensLista.length} item(ns) do certame exigem validação de compatibilidade com o CNAE ${company.cnaePrincipal || 'da empresa'}.`,
    );
  }

  const oportunidadesImpugnacao: string[] = (ficha?.auditoria?.apontamentos || []).map(
    (ap) => `${ap.titulo} (${ap.fundamentoLegal}) — Ação sugerida: ${ap.acaoRecomendada}`,
  );

  const porteTextoResumo = company.porte
    ? ` — porte ${company.porte}`
    : ehSociedadeAnonima
      ? ' — Sociedade Anônima'
      : ' — porte não informado';
  const pendenciasTexto =
    totalPendentes > 0
      ? ` e ${totalPendentes} ${totalPendentes === 1 ? 'pendência' : 'pendências'} a regularizar`
      : '';
  const resumoExecutivo = cnaeCompativel
    ? `Para ${company.razaoSocial}${porteTextoResumo}, o objeto é aderente ao CNAE. Você possui ${totalProntos} de ${checklist.length} requisitos documentais prontos no Cofre${pendenciasTexto}.`
    : `Atenção para ${company.razaoSocial}: há alerta de aderência de CNAE para o objeto deste certame. Confira os itens e o objeto antes de assumir compromisso.`;

  return {
    empresaId: company.id,
    razaoSocial: company.razaoSocial,
    porte: company.porte || 'Porte não informado',
    cnaeCompativel,
    mensagemCnae,
    beneficioMeEppAplicavel,
    mensagemMeEpp,
    checklistDocumentos: checklist,
    totalProntos,
    totalPendentes,
    veredito3Linhas: [linha1, linha2, linha3],
    estrategiaPratica: {
      resumoExecutivo,
      beneficiosLc123,
      impactosCaixaEHabilitacao,
      oportunidadesImpugnacao,
      itensForaDoPerfil,
    },
  };
}
