export interface QuizPergunta {
  pergunta: string;
  opcoes: string[];
  corretaIndex: number;
  explicacao: string;
}

export interface ConteudoDidaticoAula {
  resumoPratico: string;
  passoAPasso: string[];
  baseLegal: string;
  errosFatais: string[];
  checklist: string[];
  acaoPlataforma: {
    label: string;
    route: string;
  };
  quiz: QuizPergunta;
}

export interface TermoGlossario {
  sigla: string;
  nome: string;
  significado: string;
  dicaPratica: string;
  categoria: 'Documentos' | 'Modalidades' | 'Preços' | 'Jurídico' | 'Portais';
}

export const GLOSSARIO_LICITANTE: TermoGlossario[] = [
  {
    sigla: 'PNCP',
    nome: 'Portal Nacional de Contratações Públicas',
    significado: 'Portal oficial do governo federal criado pela Lei 14.133/2021 que centraliza editais, dispensas, atas, contratos e PCAs de todo o Brasil.',
    dicaPratica: 'A Expertise monitora o PNCP em tempo real para você não perder nenhum edital do seu CNAE.',
    categoria: 'Portais',
  },
  {
    sigla: 'SICAF',
    nome: 'Sistema de Cadastramento Unificado de Fornecedores',
    significado: 'Cadastro oficial de empresas fornecedoras do Governo Federal, exigido para participar de pregões e dispensas no Compras.gov.br.',
    dicaPratica: 'O cadastro é 100% gratuito via conta Gov.br (nível Prata ou Ouro) usando o CNPJ da sua empresa.',
    categoria: 'Portais',
  },
  {
    sigla: 'CNAE',
    nome: 'Classificação Nacional de Atividades Econômicas',
    significado: 'Códigos que indicam o que sua empresa está legalmente autorizada a vender ou executar.',
    dicaPratica: 'Só dispute editais compatíveis com seu CNAE principal ou secundário para evitar inabilitação.',
    categoria: 'Documentos',
  },
  {
    sigla: 'TR',
    nome: 'Termo de Referência',
    significado: 'Anexo técnico do edital que descreve exatamente o produto ou serviço, quantidades, prazos de entrega, garantia e critérios de aceitação.',
    dicaPratica: 'Nunca forme preço sem ler o TR — é lá que estão os custos ocultos como frete, instalação e garantia.',
    categoria: 'Documentos',
  },
  {
    sigla: 'ETP',
    nome: 'Estudo Técnico Preliminar',
    significado: 'Documento feito pelo órgão antes do edital para justificar a necessidade da compra e a solução escolhida.',
    dicaPratica: 'Ler o ETP ajuda a entender o real problema do órgão e a detectar exigências sem justificativa técnica.',
    categoria: 'Documentos',
  },
  {
    sigla: 'PCA',
    nome: 'Plano de Contratações Anual',
    significado: 'Planejamento oficial (Art. 12, VII da Lei 14.133/21) mostrando tudo que os órgãos públicos pretendem comprar ao longo do ano.',
    dicaPratica: 'Use a aba Planos de Contratações da Expertise para cotar fornecedores meses antes do edital sair.',
    categoria: 'Modalidades',
  },
  {
    sigla: 'Dispensa',
    nome: 'Dispensa Eletrônica (Art. 75)',
    significado: 'Compra direta rápida e online para valores menores (até ~R$ 65,4 mil em compras/serviços e ~R$ 130,9 mil em obras/engenharia, valores atualizados por decreto).',
    dicaPratica: 'É a melhor porta de entrada para iniciantes: menos burocracia, menos concorrentes e resultado rápido.',
    categoria: 'Modalidades',
  },
  {
    sigla: 'Pregão',
    nome: 'Pregão Eletrônico',
    significado: 'Modalidade obrigatória para bens e serviços comuns, com disputa de lances online (menor preço ou maior desconto).',
    dicaPratica: 'Envie sua proposta inicial perto do teto do edital e só baixe o valor durante a fase de lances.',
    categoria: 'Modalidades',
  },
  {
    sigla: 'SRP',
    nome: 'Sistema de Registro de Preços (Ata)',
    significado: 'Licitação em que o órgão registra o preço vencedor em uma Ata válida por 1 ano (prorrogável por mais 1) e pede conforme a necessidade.',
    dicaPratica: 'No SRP o órgão não é obrigado a comprar 100% de uma vez — planeje seu estoque e capital de giro.',
    categoria: 'Modalidades',
  },
  {
    sigla: 'ME / EPP',
    nome: 'Microempresa e Empresa de Pequeno Porte (LC 123/2006)',
    significado: 'Empresas com faturamento anual até R$ 4,8 milhões que têm benefícios exclusivos em licitações.',
    dicaPratica: 'Você tem licitações exclusivas até R$ 80 mil, empate ficto (até 5% no pregão) e 5 dias úteis extras para regularizar certidão fiscal vencida.',
    categoria: 'Jurídico',
  },
  {
    sigla: 'Exequibilidade',
    nome: 'Preço Exequível (Art. 59, III)',
    significado: 'Prova de que o preço ofertado cobre custos diretos, frete e impostos, sem ser irrisório ou impossível de cumprir.',
    dicaPratica: 'Nunca dê lances abaixo do seu Piso Zero Prejuízo na Expertise — além de dar prejuízo, pode gerar desclassificação.',
    categoria: 'Preços',
  },
  {
    sigla: 'Imposto por Dentro',
    nome: 'Cálculo Tributário sobre Faturamento',
    significado: 'No Brasil, Simples Nacional, PIS/COFINS, ISS e ICMS incidem sobre o valor final da Nota Fiscal, não sobre o custo de compra.',
    dicaPratica: 'A fórmula correta é Preço = (Custo + Frete) ÷ (1 − Impostos − Margem). A Expertise já faz essa conta automaticamente.',
    categoria: 'Preços',
  },
  {
    sigla: 'CIF',
    nome: 'Cost, Insurance and Freight (Frete Incluso)',
    significado: 'Modalidade padrão em licitações: o fornecedor entrega no endereço do órgão com frete, seguro e descarga já inclusos no preço.',
    dicaPratica: 'Sempre confira o município do órgão no edital e inclua o frete antes de enviar a proposta.',
    categoria: 'Preços',
  },
  {
    sigla: 'Atestado',
    nome: 'Atestado de Capacidade Técnica',
    significado: 'Declaração assinada por um cliente (público ou privado) comprovando que sua empresa já entregou produto ou serviço similar.',
    dicaPratica: 'Peça atestados de todas as vendas que você já fez (inclusive para empresas privadas) — eles valem na licitação!',
    categoria: 'Documentos',
  },
  {
    sigla: 'CND',
    nome: 'Certidão Negativa de Débitos (ou Positiva com Efeito de Negativa)',
    significado: 'Comprovante de regularidade fiscal perante Receita Federal, Estado, Município, FGTS e Justiça do Trabalho (CNDT).',
    dicaPratica: 'Mantenha todas as 13 certidões atualizadas no Cofre da Expertise para receber alertas antes do vencimento.',
    categoria: 'Documentos',
  },
  {
    sigla: 'Impugnação',
    nome: 'Pedido de Impugnação ao Edital (Art. 164)',
    significado: 'Instrumento formal para contestar cláusulas ilegais ou restritivas do edital até 3 dias úteis antes da abertura da sessão.',
    dicaPratica: 'O Radar de Nulidades da Expertise detecta vícios automaticamente e gera a minuta pronta para protocolo.',
    categoria: 'Jurídico',
  },
  {
    sigla: 'Recurso',
    nome: 'Recurso Administrativo (Art. 165)',
    significado: 'Contestação formal contra a desclassificação da sua empresa ou contra a habilitação irregular de um concorrente.',
    dicaPratica: 'Atenção: você precisa manifestar intenção de recorrer imediatamente no chat do pregão, no prazo aberto pelo pregoeiro.',
    categoria: 'Jurídico',
  },
  {
    sigla: 'BDI',
    nome: 'Benefícios e Despesas Indiretas',
    significado: 'Percentual aplicado sobre custos diretos em obras e engenharia para cobrir administração central, seguros, riscos, tributos e lucro.',
    dicaPratica: 'O TCU define faixas de referência de BDI (Acórdão 2622/2013) — use a Expertise Fiscal para não errar.',
    categoria: 'Preços',
  },
  {
    sigla: 'Reequilíbrio',
    nome: 'Reequilíbrio Econômico-Financeiro (Art. 124, II, d)',
    significado: 'Revisão do preço contratado quando ocorre evento imprevisível ou alta extraordinária de custos que desequilibra o contrato.',
    dicaPratica: 'Exige notas fiscais antigas e novas provando a variação real do insumo — nunca peça apenas com base em "achismo".',
    categoria: 'Jurídico',
  },
  {
    sigla: 'Aditivo 25%',
    nome: 'Acréscimo ou Supressão Contratual (Art. 125)',
    significado: 'Limite legal para o órgão aumentar ou reduzir quantidades do contrato em até 25% (ou até 50% em reformas de edifícios/equipamentos).',
    dicaPratica: 'O contratado é obrigado a aceitar acréscimos e supressões dentro desses limites nas mesmas condições contratuais.',
    categoria: 'Jurídico',
  },
];

interface RegraConteudo {
  match: RegExp;
  conteudo: ConteudoDidaticoAula;
}

const REGRAS_CONTEUDO: RegraConteudo[] = [
  {
    match: /cnpj|cnae|cadastro|sicaf|gov\.br|come[çc]ar do zero/i,
    conteudo: {
      resumoPratico:
        'Qualquer empresa legalmente constituída no Brasil — inclusive MEI, ME e EPP — pode vender para o governo. O segredo para começar sem travar é alinhar seu CNAE ao que você deseja vender e ativar seu cadastro gratuito no SICAF via Gov.br.',
      passoAPasso: [
        '1. Confira no seu Cartão CNPJ se o CNAE principal ou secundário cobre os produtos/serviços que você pretende fornecer.',
        '2. Acesse o Gov.br com o CPF do sócio administrador (nível Prata ou Ouro) e vincule o CNPJ da empresa.',
        '3. Faça o credenciamento gratuito no SICAF (Compras.gov.br) preenchendo os níveis I (Credenciamento), II (Habilitação Jurídica) e III (Regularidade Fiscal Federal).',
        '4. Cadastre sua empresa completa na Expertise (Dados da Empresa) para o sistema filtrar automaticamente editais 100% compatíveis com o seu CNAE.',
      ],
      baseLegal: 'Art. 62 a 70 da Lei 14.133/2021 e Lei Complementar 123/2006 (tratamento favorecido para ME/EPP/MEI).',
      errosFatais: [
        'Disputar edital cujo objeto não tem relação com nenhum CNAE do seu Contrato Social.',
        'Deixar para criar a conta Gov.br/SICAF no dia da licitação (o sistema pode levar até 24h para sincronizar).',
      ],
      checklist: [
        'CNPJ ativo e Contrato Social / CCMEI em PDF',
        'CNAE principal/secundário revisado',
        'Cadastro SICAF ativo no Compras.gov.br',
        'Empresa configurada com regime tributário na Expertise',
      ],
      acaoPlataforma: { label: 'Conferir Dados da Empresa', route: '/fornecedor/empresa' },
      quiz: {
        pergunta: 'Um MEI ou Microempresa recém-aberta pode participar de licitações públicas?',
        opcoes: [
          'Não, apenas empresas com mais de 2 anos de abertura podem participar.',
          'Sim, desde que esteja regular e tenha CNAE compatível com o objeto do edital.',
          'Apenas se tiver capital social acima de R$ 100.000,00.',
        ],
        corretaIndex: 1,
        explicacao:
          'A Lei 14.133/2021 e a LC 123/2006 garantem ampla participação de MEI, ME e EPP (inclusive com licitações exclusivas até R$ 80 mil), bastando regularidade documental e CNAE compatível.',
      },
    },
  },
  {
    match: /dispensa eletr[ôo]nica|primeira venda|compra direta/i,
    conteudo: {
      resumoPratico:
        'A Dispensa Eletrônica (Art. 75 da Lei 14.133/2021) é o caminho mais rápido para conquistar sua primeira vitória no governo: processos enxutos, menos concorrentes e contratação rápida para compras/serviços de menor valor.',
      passoAPasso: [
        '1. Abra a aba Dispensa Eletrônica na Expertise e filtre pelo seu estado ou por formato Remoto/Online.',
        '2. Clique em "Ler Edital" para conferir prazo de entrega, local e se há exigência de marca ou amostra.',
        '3. Cote rapidamente o custo direto do item (use o botão Cotar dentro da Proposta da Expertise).',
        '4. Cadastre sua proposta no portal oficial antes do horário limite e acompanhe a fase de lances (geralmente de 6 horas).',
      ],
      baseLegal: 'Art. 75, incisos I e II da Lei 14.133/2021 (limites atualizados anualmente por Decreto Federal) e IN SEGES/ME nº 67/2021.',
      errosFatais: [
        'Esquecer de incluir o frete até o município do órgão (o preço em licitação é sempre CIF — entregue no destino).',
        'Enviar lance abaixo do custo na empolgação da disputa e não conseguir entregar o produto (gera multa e impedimento de licitar).',
      ],
      checklist: [
        'Verificar se o prazo de entrega no Aviso de Dispensa é viável',
        'Confirmar se o frete cabe na margem',
        'Checar certidões federais, FGTS e Trabalhista (obrigatórias mesmo na dispensa)',
      ],
      acaoPlataforma: { label: 'Abrir Dispensa Eletrônica agora', route: '/fornecedor/dispensa-eletronica' },
      quiz: {
        pergunta: 'Por que a Dispensa Eletrônica é recomendada para quem está começando a vender para o governo?',
        opcoes: [
          'Porque não exige nenhuma certidão nem nota fiscal.',
          'Porque tem rito mais rápido, menor complexidade documental e menos concorrentes que grandes pregões.',
          'Porque não existe disputa de preços.',
        ],
        corretaIndex: 1,
        explicacao:
          'A Dispensa Eletrônica exige regularidade fiscal básica e nota fiscal, mas tem rito simplificado, menos burocracia e excelente taxa de conversão para iniciantes.',
      },
    },
  },
  {
    match: /certid[õo]es|habilita[çc][ãa]o|cofre|documentos obrigat/i,
    conteudo: {
      resumoPratico:
        'Mais de 40% das empresas que vencem o menor preço são desclassificadas na etapa seguinte por uma certidão vencida ou documento faltante. Manter seu Cofre de 13 Certidões em dia garante que você nunca perca uma vitória ganha.',
      passoAPasso: [
        '1. Reúna os 4 pilares da habilitação (Art. 62): Jurídica (Contrato Social/RG), Fiscal/Trabalhista (Receita, FGTS, CNDT, Estadual, Municipal), Econômico-Financeira (Falência/Balanço) e Técnica (Atestados).',
        '2. Envie cada documento no módulo Habilitação & Documentos da Expertise informando a data de validade.',
        '3. Acompanhe o Índice de Prontidão no Dashboard — o sistema avisa antes de qualquer certidão vencer.',
        '4. Se você é ME/EPP e alguma certidão fiscal vencer, lembre-se da LC 123/2006: você tem direito a 5 dias úteis prorrogáveis por mais 5 para regularizar após ser declarado vencedor!',
      ],
      baseLegal: 'Arts. 62 a 70 da Lei 14.133/2021 e Arts. 42 e 43 da Lei Complementar 123/2006.',
      errosFatais: [
        'Apresentar certidão vencida sem ser ME/EPP ou esquecer de enviar a CND Trabalhista (CNDT) e o CRF do FGTS.',
        'Achar que Atestado de Capacidade Técnica só vale se for de órgão público — atestados de clientes privados também são 100% válidos!',
      ],
      checklist: [
        'CND Federal (Receita + INSS) válida',
        'CRF do FGTS e CNDT (Trabalhista) válidas',
        'CND Estadual e Municipal em dia',
        'Certidão de Falência e Concordata + Contrato Social atualizado',
      ],
      acaoPlataforma: { label: 'Abrir Cofre de Certidões (13 Docs)', route: '/fornecedor/habilitacao' },
      quiz: {
        pergunta: 'Se uma Microempresa (ME) vencer o pregão com uma certidão fiscal vencida, o que diz a lei?',
        opcoes: [
          'É desclassificada imediatamente sem chance de regularização.',
          'Tem prazo legal de 5 dias úteis (prorrogáveis por mais 5) para regularizar a certidão fiscal (LC 123/2006).',
          'Fica proibida de licitar por 2 anos.',
        ],
        corretaIndex: 1,
        explicacao:
          'O Art. 43, §1º da LC 123/2006 assegura às ME/EPP o prazo de 5 dias úteis (prorrogável por igual período) para regularização fiscal e trabalhista após declaradas vencedoras.',
      },
    },
  },
  {
    match: /pre[çc]o|precifica|proposta|margem|imposto|simples nacional|b2g/i,
    conteudo: {
      resumoPratico:
        'O erro número 1 de quem vende para o governo é somar o imposto "por fora" sobre o custo. No Brasil, o imposto incide sobre o valor total da Nota Fiscal ("por dentro"). Formar o preço corretamente protege seu lucro e evita desclassificação por preço inexequível.',
      passoAPasso: [
        '1. Levante o Custo Direto real do produto ou serviço junto a distribuidores oficiais (use o botão Cotar dentro da tela de Propostas).',
        '2. Some o Frete/Logística CIF até o município do órgão (para softwares, licenças e serviços remotos, o frete é 0%).',
        '3. Aplique a fórmula oficial "por dentro": Preço = (Custo + Frete) ÷ (1 − Impostos% − Margem Líquida%).',
        '4. Envie a proposta inicial próxima ao teto do edital (ex.: 5% abaixo) e defina seu Piso Zero Prejuízo antes de entrar na sala de lances.',
      ],
      baseLegal: 'Art. 59, inciso III e §4º da Lei 14.133/2021 (critério de exequibilidade) e LC 123/2006 (Anexos do Simples Nacional).',
      errosFatais: [
        'Calcular 10% de imposto sobre o custo em vez de calcular sobre o preço final da nota fiscal.',
        'Esquecer custos de entrega, instalação, garantia de 12 meses ou taxas de emissão de garantia contratual.',
      ],
      checklist: [
        'Custo direto confirmado por cotação real',
        'Regime tributário correto configurado na empresa',
        'Frete CIF incluído (quando houver entrega física)',
        'Piso mínimo de segurança anotado antes dos lances',
      ],
      acaoPlataforma: { label: 'Montar Proposta com Raio-X do Preço', route: '/fornecedor/propostas/criar' },
      quiz: {
        pergunta: 'Qual é a fórmula correta para formar preço com impostos "por dentro" em licitações?',
        opcoes: [
          'Custo × (1 + Impostos% + Margem%)',
          '(Custo + Frete) ÷ (1 − Impostos% − Margem%)',
          'Preço do Edital ÷ 2',
        ],
        corretaIndex: 1,
        explicacao:
          'Como os tributos incidem sobre o faturamento bruto (valor da Nota Fiscal), a divisão por (1 − Impostos − Margem) garante que, após descontar os tributos da NF, sobre exatamente a margem líquida planejada.',
      },
    },
  },
  {
    match: /leitura|edital|termo de refer|nova lei|vis[ãa]o geral|modalidades/i,
    conteudo: {
      resumoPratico:
        'Você não precisa ler 120 páginas de juridiquês linha por linha para decidir se um edital vale a pena. Com o método de Leitura Estratégica em 5 Blocos (Objeto, Disputa/Prazos, Entrega, Habilitação e Pagamento), você decide em menos de 5 minutos.',
      passoAPasso: [
        '1. Abra o edital no Leitor de Editais da Expertise e comece pela aba "Visão Geral e Objeto" para validar aderência ao seu CNAE.',
        '2. Cheque "Auditoria Investigativa e Nulidades" para ver se há cláusulas abusivas ou direcionamento de marca.',
        '3. Em "Entrega e Execução", valide prazo, endereço exato e se há exigência de amostra, catálogo ou visita técnica.',
        '4. Use a "Conferência Lado a Lado" para abrir o Edital, o Termo de Referência (TR) e o ETP originais lado a lado com o resumo.',
      ],
      baseLegal: 'Arts. 25, 28 e 55 da Lei 14.133/2021 (regras do edital, modalidades e prazos mínimos de divulgação).',
      errosFatais: [
        'Ler apenas o resumo do portal sem abrir o Termo de Referência (onde ficam exigências de amostra e instalação).',
        'Confundir data de início de cadastro de propostas com a data/hora limite de abertura da sessão.',
      ],
      checklist: [
        'Objeto e quantidades conferidos no TR',
        'Formato verificado (Remoto, Híbrido ou Presencial)',
        'Exigências de amostra, garantia e prazo de entrega checadas',
        'Prazo de impugnação anotado em Prazos & Alertas',
      ],
      acaoPlataforma: { label: 'Abrir Leitor de Editais agora', route: '/fornecedor/leitor-editais' },
      quiz: {
        pergunta: 'Em qual documento anexo ao edital normalmente estão os detalhes técnicos, prazos de entrega e regras de amostra?',
        opcoes: [
          'Apenas na capa do Aviso de Licitação.',
          'No Termo de Referência (TR) ou Projeto Básico.',
          'Somente após a assinatura do contrato.',
        ],
        corretaIndex: 1,
        explicacao:
          'O Termo de Referência (TR) é o documento técnico central onde constam especificações completas, prazos, locais de entrega, garantias e critérios de aceitação.',
      },
    },
  },
  {
    match: /contrato|garantia|aditivo|fiscaliza|p[óo]s[- ]vit[óo]ria|25%/i,
    conteudo: {
      resumoPratico:
        'Vencer o pregão é só metade do caminho — o lucro real acontece na gestão impecável do contrato. Saber lidar com Ordem de Fornecimento, recebimento provisório/definitivo, aditivos de até 25% e prazos de pagamento protege sua empresa contra multas.',
      passoAPasso: [
        '1. Nunca entregue mercadoria nem inicie serviço apenas com "pedido verbal" — aguarde sempre a Nota de Empenho ou Ordem de Fornecimento formal.',
        '2. Confira se o edital exige Garantia Contratual (Art. 96, normalmente até 5%) e escolha a modalidade mais barata (Seguro-Garantia costuma ser a melhor opção para preservar caixa).',
        '3. Guarde todos os comprovantes de entrega assinados pelo fiscal do contrato para garantir o pagamento dentro da ordem cronológica (Art. 141).',
        '4. Controle aditivos de quantidade (até 25% em compras/serviços ou 50% em reformas — Art. 125) e prorrogações antes do vencimento da vigência.',
      ],
      baseLegal: 'Arts. 96, 105 a 114, 124, 125 e 141 da Lei 14.133/2021.',
      errosFatais: [
        'Entregar produtos sem Nota de Empenho prévia (o órgão pode recusar o pagamento por falta de lastro orçamentário).',
        'Deixar o contrato vencer sem solicitar formalmente a prorrogação por escrito com antecedência.',
      ],
      checklist: [
        'Nota de Empenho / Ordem de Fornecimento recebida',
        'Termo de Recebimento Provisório e Definitivo arquivados',
        'Prazo de pagamento monitorado em Gestão Contratual',
      ],
      acaoPlataforma: { label: 'Abrir Gestão Pós-Vitória', route: '/fornecedor/gestao-pos-vitoria' },
      quiz: {
        pergunta: 'Qual é o limite legal de acréscimo ou supressão quantitativa em contratos de compras e serviços (Art. 125 da Lei 14.133/21)?',
        opcoes: [
          'Até 10% do valor inicial atualizado.',
          'Até 25% do valor inicial atualizado (e até 50% para acréscimo em reforma de edifício ou equipamento).',
          'Não existe limite, depende apenas da vontade do gestor.',
        ],
        corretaIndex: 1,
        explicacao:
          'O Art. 125 da Lei 14.133/2021 fixa o limite unilateral em até 25% para obras, serviços e compras, e até 50% para acréscimos no caso específico de reforma de edifício ou equipamento.',
      },
    },
  },
  {
    match: /reequil[íi]brio|reajuste|repactua/i,
    conteudo: {
      resumoPratico:
        'Em contratos longos ou Atas de Registro de Preços, a inflação ou uma alta brusca de fornecedor pode corroer sua margem. A Lei 14.133/2021 garante 3 instrumentos diferentes para proteger seu lucro: Reajuste, Repactuação e Reequilíbrio.',
      passoAPasso: [
        '1. Reajuste (IPCA/INPC): automático a cada 12 meses contados da data do orçamento estimado — basta protocolar o pedido simples citando a cláusula do contrato.',
        '2. Repactuação: exclusiva para serviços contínuos com mão de obra dedicada (limpeza, vigilância, portaria), baseada na nova Convenção Coletiva de Trabalho (CCT).',
        '3. Reequilíbrio Econômico-Financeiro (Art. 124, II, d): para altas extraordinárias e imprevisíveis a qualquer tempo — exige dossiê com notas fiscais da época da proposta vs. notas fiscais atuais.',
        '4. Protocole sempre por escrito com planilha comparativa demonstrando o impacto exato no preço unitário.',
      ],
      baseLegal: 'Art. 25, §7º, Art. 92, §3º, Art. 124, II, "d" e Art. 135 da Lei 14.133/2021.',
      errosFatais: [
        'Pedir Reequilíbrio sem anexar notas fiscais de compra anteriores e atuais (o TCU rejeita pedidos genéricos).',
        'Assinar prorrogação contratual abrindo mão do reajuste anual sem fazer ressalva expressa (preclusão lógica).',
      ],
      checklist: [
        'Data-base do orçamento estimado conferida',
        'Planilha comparativa de custos montada',
        'Notas fiscais comprobatórias ou CCT anexadas',
      ],
      acaoPlataforma: { label: 'Abrir Expertise Fiscal & Planilhas', route: '/fornecedor/expertise-fiscal' },
      quiz: {
        pergunta: 'Qual documento é indispensável para um pedido de Reequilíbrio Econômico-Financeiro ser aprovado?',
        opcoes: [
          'Apenas uma carta dizendo que os preços subiram no mercado.',
          'Notas fiscais e planilhas demonstrando a variação real e extraordinária de custos entre a proposta e o momento atual.',
          'Apenas um print de notícia de jornal.',
        ],
        corretaIndex: 1,
        explicacao:
          'A jurisprudência consolidada do TCU exige prova documental concreta (notas fiscais da época da proposta comparadas às notas atuais + memória de cálculo) para deferir reequilíbrio.',
      },
    },
  },
  {
    match: /impugna|recurso|contrarraz|nulidade|v[íi]cio|concorrente/i,
    conteudo: {
      resumoPratico:
        'Editais com exigências ilegais (marca sem justificativa, atestado acima de 50%, vedação imotivada de consórcio) não precisam ser aceitos passivamente. Saber impugnar antes da sessão e recorrer com técnica após o pregão vira jogos aparentemente perdidos.',
      passoAPasso: [
        '1. Até 3 dias úteis antes da abertura da sessão (Art. 164): passe o edital no Radar de Nulidades da Expertise para identificar cláusulas restritivas e gere a minuta de Impugnação.',
        '2. Durante a sessão: se um concorrente vencer com preço inexequível, produto fora do TR ou certidão irregular, manifeste imediatamente sua intenção de recurso no chat do portal.',
        '3. Nos 3 dias úteis seguintes (Art. 165): protocole as Razões Recursais (ou Contrarrazões para defender sua vitória) com fundamentação objetiva na Lei 14.133/2021 e Súmulas do TCU.',
        '4. Use a Auditoria de Concorrentes na Expertise para checar histórico, porte e possíveis empresas ligadas.',
      ],
      baseLegal: 'Arts. 164 e 165 da Lei 14.133/2021 e Súmulas 263 e 272 do TCU.',
      errosFatais: [
        'Perder o prazo decadencial de 3 dias úteis antes da abertura para impugnar o edital.',
        'Esquecer de registrar a intenção de recorrer no chat do pregão (sem intenção prévia, o direito de recurso decai).',
      ],
      checklist: [
        'Edital auditado no Radar de Nulidades',
        'Prazo de 3 dias úteis antes da sessão respeitado',
        'Provas literais (página e cláusula do edital) citadas na peça',
      ],
      acaoPlataforma: { label: 'Abrir Central de Impugnação', route: '/fornecedor/impugnacao' },
      quiz: {
        pergunta: 'Qual é o prazo legal para protocolar Pedido de Impugnação ao Edital na Lei 14.133/2021 (Art. 164)?',
        opcoes: [
          'Até 1 dia útil antes da abertura.',
          'Até 3 dias úteis antes da data de abertura do certame.',
          'Até 10 dias depois do resultado.',
        ],
        corretaIndex: 1,
        explicacao:
          'O Art. 164 da Lei 14.133/2021 estabelece que qualquer pessoa é parte legítima para impugnar edital de licitação até 3 dias úteis antes da data de abertura do certame.',
      },
    },
  },
];

export function obterConteudoDidaticoAula(tituloAula: string, tituloCurso = ''): ConteudoDidaticoAula {
  const texto = `${tituloAula} ${tituloCurso}`;
  for (const regra of REGRAS_CONTEUDO) {
    if (regra.match.test(texto)) {
      return regra.conteudo;
    }
  }
  return REGRAS_CONTEUDO[4].conteudo; // Fallback rico: Leitura Estratégica do Edital
}
