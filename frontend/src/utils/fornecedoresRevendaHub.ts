export interface CanalFornecedorSugerido {
  nome: string;
  tipo: 'Licença / SaaS' | 'Revenda Oficial' | 'Distribuidor B2B' | 'Fabricante' | 'Atacado PJ' | 'Referência Oficial';
  url: string;
  instrucao: string;
  destaque?: boolean;
}

export interface GuiaRevendaItem {
  categoriaDetectada: string;
  precisaCredenciamento: boolean;
  canais: CanalFornecedorSugerido[];
  passosRapidos: string[];
  mensagemCotacaoPronta: string;
}

export function montarGuiaFornecedoresParaItem(params: {
  descricao: string;
  quantidade?: number;
  unidadeMedida?: string;
  numeroCertame?: string;
  orgaoLicitante?: string;
  empresaNome?: string;
  empresaCnpj?: string;
}): GuiaRevendaItem {
  const descricao = String(params.descricao || '').trim();
  const txt = descricao.toLowerCase();
  const lista: CanalFornecedorSugerido[] = [];
  let categoriaDetectada = 'Fornecimento Geral B2G';
  let precisaCredenciamento = false;

  // 1. Softwares, Licenças e SaaS
  if (/\bcanva\b/i.test(txt)) {
    categoriaDetectada = 'Licença de Software / SaaS (Canva)';
    precisaCredenciamento = true;
    lista.push({
      nome: 'Canva — Equipes e Corporativo (Comercial)',
      tipo: 'Licença / SaaS',
      url: 'https://www.canva.com/pt_br/equipes/',
      instrucao: 'Solicite proposta comercial/corporativa ou contato de parceiro autorizado para fornecimento a órgãos públicos.',
      destaque: true,
    });
  }

  if (/\b(microsoft|office|windows|azure|365|teams|power bi|sql server)\b/i.test(txt)) {
    categoriaDetectada = 'Licença de Software (Microsoft CSP)';
    precisaCredenciamento = true;
    lista.push({
      nome: 'Microsoft Partner Center (Programa CSP)',
      tipo: 'Revenda Oficial',
      url: 'https://partner.microsoft.com/pt-br/partnership',
      instrucao: 'Cadastre seu CNPJ gratuitamente como parceiro CSP e compre licenças via distribuidor oficial (Ingram/TD SYNNEX) com margem de revenda.',
      destaque: true,
    });
  }

  if (/\b(adobe|acrobat|photoshop|creative cloud|illustrator|premiere)\b/i.test(txt)) {
    categoriaDetectada = 'Licença de Software (Adobe)';
    precisaCredenciamento = true;
    lista.push({
      nome: 'Adobe Partner Connection (Revenda Governo)',
      tipo: 'Revenda Oficial',
      url: 'https://www.adobe.com/br/partners.html',
      instrucao: 'Credencie seu CNPJ para revender licenças Adobe VIP/Governo com tabela diferenciada.',
      destaque: true,
    });
  }

  if (/\b(google|workspace|gcp|chromebook)\b/i.test(txt)) {
    categoriaDetectada = 'Licença de Software / Nuvem (Google)';
    precisaCredenciamento = true;
    lista.push({
      nome: 'Google Cloud / Workspace Partner',
      tipo: 'Revenda Oficial',
      url: 'https://cloud.google.com/partners/become-a-partner?hl=pt-br',
      instrucao: 'Solicite credenciamento de revenda corporativa/governo.',
      destaque: true,
    });
  }

  if (/\b(autodesk|autocad|revit|corel|kaspersky|eset|bitdefender|fortinet|vmware|zoom)\b/i.test(txt)) {
    categoriaDetectada = 'Licença de Software Especializado';
    precisaCredenciamento = true;
    lista.push({
      nome: 'Adistec Brasil (Distribuidor Software & Segurança)',
      tipo: 'Distribuidor B2B',
      url: 'https://www.adistec.com/br/',
      instrucao: 'Distribuidora oficial de licenças corporativas, segurança e infraestrutura para revendas com CNPJ.',
      destaque: true,
    });
  }

  // 2. Biometria, Automação e Captura (ex: Leitor Biométrico, Coleta, Cadastro)
  if (/\b(biometr|digital|captura|coleta|facial|ponto eletr[oô]nico|reconhecimento|leitor)\b/i.test(txt)) {
    categoriaDetectada = 'Biometria, Automação e Captura de Dados';
    precisaCredenciamento = true;
    lista.push(
      {
        nome: 'FingerTech / Nitgen Brasil (Leitores Biométricos)',
        tipo: 'Fabricante',
        url: 'https://www.fingertech.com.br/',
        instrucao: 'Fabricante/distribuidor referência no Brasil em leitores biométricos homologados para órgãos públicos e Detrans.',
        destaque: true,
      },
      {
        nome: 'Control iD — Programa de Revendas',
        tipo: 'Fabricante',
        url: 'https://www.controlid.com.br/seja-uma-revenda/',
        instrucao: 'Cadastro direto para revenda de leitores biométricos, controle de acesso e dispositivos de captura.',
      },
    );
  }

  // 3. Hardware de TI, Equipamentos e Licenças (Distribuidores Nacionais)
  if (
    /\b(software|licen[çc]a|subscri[çc][ãa]o|biometr|equipamento|dispositivo|leitor|computador|notebook|impressora|servidor|rede|switch|c[âa]mera|monitor|tablet|scanner|nobreak|projetor|cen[aá]rio)\b/i.test(
      txt,
    )
  ) {
    if (categoriaDetectada === 'Fornecimento Geral B2G') {
      categoriaDetectada = 'Tecnologia, Hardware e Licenças de TI';
    }
    precisaCredenciamento = true;
    lista.push(
      {
        nome: 'Ingram Micro Brasil (Distribuidor TI & Licenças)',
        tipo: 'Distribuidor B2B',
        url: 'https://br.ingrammicro.com/seja-uma-revenda',
        instrucao: 'Maior distribuidora oficial de Microsoft, Adobe, Dell, Lenovo, HP e periféricos para revendedores com CNPJ.',
      },
      {
        nome: 'TD SYNNEX Brasil (Distribuidor Corporativo)',
        tipo: 'Distribuidor B2B',
        url: 'https://lac.tdsynnex.com/br/seja-um-parceiro/',
        instrucao: 'Cadastro rápido de revenda para cotação de softwares, licenças e hardware com emissão de Carta de Solidariedade.',
      },
      {
        nome: 'Agis Distribuição (Equipamentos & Automação)',
        tipo: 'Distribuidor B2B',
        url: 'https://www.agis.com.br/cadastro-revenda',
        instrucao: 'Atacado autorizado para revendedores de tecnologia, automação e equipamentos corporativos.',
      },
      {
        nome: 'Oderço Distribuidora (Informática & Eletrônicos)',
        tipo: 'Distribuidor B2B',
        url: 'https://www.oderco.com.br/seja-cliente',
        instrucao: 'Distribuidora nacional com estoque pronto e faturamento PJ para licitantes.',
      },
    );
  }

  // 4. Saúde, Odontológico e Hospitalar
  if (/\b(hospitalar|odontol[oó]g|m[eé]dic|medicamento|seringa|luva|cir[uú]rg|enfermagem|sa[uú]de|laborat[oó]r|autoclave|esteriliz)\b/i.test(txt)) {
    categoriaDetectada = 'Saúde, Odontológico e Hospitalar';
    lista.push(
      {
        nome: 'Dental Cremer (Atacado Odontológico PJ)',
        tipo: 'Distribuidor B2B',
        url: 'https://www.dentalcremer.com.br/',
        instrucao: 'Distribuidora nacional com linha completa de insumos odontológicos e nota fiscal para licitações.',
        destaque: true,
      },
      {
        nome: 'Cirúrgica Fernandes (Hospitalar B2B)',
        tipo: 'Distribuidor B2B',
        url: 'https://www.cfernandes.com.br/',
        instrucao: 'Distribuidora especializada em materiais médico-hospitalares com registro ANVISA.',
      },
    );
  }

  // 5. Escritório, Papelaria, Limpeza e Suprimentos
  if (/\b(papel|caneta|toner|cartucho|escrit[oó]rio|escolar|limpeza|detergente|higiene|descart[aá]vel|mobili[aá]rio|cadeira|mesa)\b/i.test(txt)) {
    categoriaDetectada = 'Suprimentos, Escritório e Mobiliário';
    lista.push(
      {
        nome: 'Gimba Corporativo (Suprimentos B2B)',
        tipo: 'Atacado PJ',
        url: 'https://www.gimba.com.br/',
        instrucao: 'Fornecedor corporativo de papelaria, informática, limpeza e descartáveis com atendimento a empresas.',
        destaque: true,
      },
      {
        nome: 'Kalunga Empresas (Vendas Corporativas)',
        tipo: 'Atacado PJ',
        url: 'https://www.kalunga.com.br/',
        instrucao: 'Cotação rápida para papelaria, suprimentos de informática e mobiliário de escritório.',
      },
    );
  }

  // 6. Construção, Engenharia, Elétrica e Ferramentas
  if (/\b(obra|engenharia|cimento|tinta|el[eé]tric|hidr[aá]ulic|ferramenta|constru[çc][ãa]o|ar[- ]condicionado|manuten[çc][ãa]o predial|reforma)\b/i.test(txt)) {
    categoriaDetectada = 'Engenharia, Obras e Manutenção Predial';
    lista.push(
      {
        nome: 'Obramax Pro (Atacarejo Construção PJ)',
        tipo: 'Atacado PJ',
        url: 'https://www.obramax.com.br/',
        instrucao: 'Atacado profissional de materiais de construção, elétrica e hidráulica com preço de volume.',
        destaque: true,
      },
      {
        nome: 'Tabela SINAPI / Caixa (Referência Oficial)',
        tipo: 'Referência Oficial',
        url: 'https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx',
        instrucao: 'Consulte composições e insumos oficiais de engenharia aceitos pelo TCU.',
      },
    );
  }

  // 7. Serviços, Consultoria, Locação e Terceirização
  if (/\b(servi[çc]o|manuten[çc][ãa]o|loca[çc][ãa]o|consultoria|treinamento|suporte|vigil[âa]ncia|terceiriza|transporte|limpeza)\b/i.test(txt) && lista.length === 0) {
    categoriaDetectada = 'Prestação de Serviços e Execução Técnica';
    lista.push({
      nome: 'Painel de Preços do Governo Federal',
      tipo: 'Referência Oficial',
      url: 'https://paineldeprecos.planejamento.gov.br/',
      instrucao: 'Consulte valores reais contratados por outros órgãos públicos para serviços similares ao seu.',
      destaque: true,
    });
  }

  // Sempre inclui pesquisa real de vencedores no PNCP e busca B2B direta no Google
  const termoLimpo = encodeURIComponent(descricao.split(/\s+/).slice(0, 6).join(' '));
  lista.push(
    {
      nome: 'Ver Empresas Vencedoras e Preços no PNCP',
      tipo: 'Referência Oficial',
      url: `https://pncp.gov.br/app/contratos?q=${termoLimpo}`,
      instrucao: 'Descubra quem já vendeu exatamente este item para o governo e por qual valor unitário.',
    },
    {
      nome: 'Buscar Distribuidor Autorizado no Brasil (CNPJ)',
      tipo: 'Distribuidor B2B',
      url: `https://www.google.com/search?q=${encodeURIComponent(`distribuidor autorizado atacado B2B CNPJ ${descricao.split(/\s+/).slice(0, 5).join(' ')}`)}`,
      instrucao: 'Pesquisa filtrada direto para atacadistas e distribuidores autorizados que vendem para revenda.',
    },
  );

  const passosRapidos = precisaCredenciamento
    ? [
        '1. Clique no link do fabricante ou distribuidor acima e faça o cadastro gratuito de revenda usando o CNPJ da sua empresa (leva de 5 a 15 minutos).',
        '2. Envie a mensagem de cotação pronta abaixo pelo WhatsApp ou e-mail comercial pedindo o preço B2G + prazo de entrega (e Carta de Solidariedade, se o edital exigir).',
        '3. Recebendo o valor do fornecedor, digite-o na coluna "Custo Direto" — a Expertise calcula automaticamente frete, impostos e seu lucro líquido.',
      ]
    : [
        '1. Abra o link de referência do PNCP ou atacadista B2B acima para confirmar o custo real de mercado.',
        '2. Use a mensagem pronta abaixo para solicitar 2 ou 3 orçamentos rápidos e garantir margem segura.',
        '3. Digite o menor custo confiável no campo "Custo Direto" para a Expertise calcular seu preço final sem risco de prejuízo.',
      ];

  const qtdTexto = `${params.quantidade || 1} ${params.unidadeMedida || 'UN'}`;
  const cnpjDigits = String(params.empresaCnpj || '').replace(/\D/g, '');
  const cnpjFormatado =
    cnpjDigits.length === 14
      ? cnpjDigits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
      : params.empresaCnpj || '';
  const mensagemCotacaoPronta = [
    `Olá! Sou da empresa ${params.empresaNome || '[Nome da sua empresa]'}${cnpjFormatado ? ` (CNPJ ${cnpjFormatado})` : ''}.`,
    `Estamos participando de uma licitação pública${params.orgaoLicitante ? ` (${params.orgaoLicitante}${params.numeroCertame ? ` — Edital ${params.numeroCertame}` : ''})` : ''} e gostaríamos de solicitar cotação para revenda/fornecimento:`,
    `• Item: ${descricao}`,
    `• Quantidade: ${qtdTexto}`,
    `Poderiam informar: (1) valor unitário para revenda/B2G, (2) prazo de entrega/disponibilidade e (3) condições de faturamento? Muito obrigado!`,
  ].join('\n');

  return {
    categoriaDetectada,
    precisaCredenciamento,
    canais: lista,
    passosRapidos,
    mensagemCotacaoPronta,
  };
}
