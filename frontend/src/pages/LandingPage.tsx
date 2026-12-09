import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileStack,
  FolderSearch,
  Layers,
  ListChecks,
  Menu,
  Scale,
  Search,
  Settings2,
  ShieldCheck,
  Target,
  X,
} from 'lucide-react';

const BENEFITS = [
  {
    Icon: Target,
    title: 'Encontre oportunidades para sua empresa',
    text: 'Reúna as compras do governo que combinam com o seu negócio.',
  },
  {
    Icon: Settings2,
    title: 'Acompanhe tudo em um só lugar',
    text: 'Organize informações e acompanhe cada etapa com mais clareza.',
  },
  {
    Icon: ShieldCheck,
    title: 'Decida com mais confiança',
    text: 'Confira os detalhes antes de escolher quais oportunidades seguir.',
  },
];

const PROBLEMS = [
  {
    Icon: Search,
    title: 'Encontrar oportunidades',
    text: 'Facilite a busca por processos que possam interessar à sua empresa.',
  },
  {
    Icon: FileStack,
    title: 'Entender as informações',
    text: 'Consulte os detalhes sem começar sua pesquisa do zero a cada oportunidade.',
  },
  {
    Icon: Layers,
    title: 'Organizar a rotina',
    text: 'Tenha mais clareza ao acompanhar as informações importantes dos processos.',
  },
  {
    Icon: FolderSearch,
    title: 'Perceber pontos de atenção',
    text: 'Note detalhes que merecem um olhar cuidadoso antes de decidir.',
  },
];

const STEPS = [
  {
    Icon: Search,
    title: 'Encontre',
    text: 'Busque oportunidades de licitação usando a busca e os filtros por ramo e estado.',
    visual: ['Busca por palavra-chave', 'Filtro pelo seu ramo', 'Filtro por estado'],
  },
  {
    Icon: Scale,
    title: 'Consulte',
    text: 'Veja as informações do processo e entenda os principais detalhes com a Luli.',
    visual: ['Objeto da compra', 'Prazos de envio e disputa', 'Exigências de habilitação'],
  },
  {
    Icon: ClipboardCheck,
    title: 'Analise',
    text: 'Observe os pontos importantes e identifique o que precisa ser conferido com cuidado.',
    visual: ['Certidões verificadas', 'Fornecedores cotados', 'Margem protegida'],
  },
  {
    Icon: ListChecks,
    title: 'Decida',
    text: 'Use as informações reais para disputar com segurança e gerar sua proposta oficial.',
    visual: ['Proposta em PDF', 'Disputa organizada', 'Pós-vitória e contratos'],
  },
];

const SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() ||
  'suporte@expertiselicitatoria.com.br';
const SUPPORT_WHATSAPP =
  (import.meta.env.VITE_COMMERCIAL_WHATSAPP as string | undefined)?.replace(/\D/g, '') || '';
const COMPANY_LEGAL_NAME =
  (import.meta.env.VITE_COMPANY_LEGAL_NAME as string | undefined)?.trim() ||
  'Expertise Licitatória Tecnologia';
const COMPANY_CNPJ =
  (import.meta.env.VITE_COMPANY_CNPJ as string | undefined)?.trim() || '';

const PUBLIC_PLANS = [
  {
    id: 'basico',
    nome: 'Plano Básico',
    mensal: '99,99',
    anual: '79,99',
    destaque: false,
    resumo: 'Essencial para acompanhar oportunidades e manter sua habilitação em dia.',
    itens: [
      'Até 5 empresas na mesma conta',
      'Até 2 usuários na equipe',
      '15 editais monitorados simultâneos',
      'Radar de Licitações e Resumo Diário por e-mail',
      'Habilitação com 13 documentos e alertas de vencimento',
      'Prazos críticos, Sala de Disputa Assistida e Academia',
    ],
  },
  {
    id: 'avancado',
    nome: 'Plano Avançado',
    mensal: '199,99',
    anual: '159,99',
    destaque: true,
    resumo: 'Operação completa de análise de editais, precificação e propostas.',
    itens: [
      'Tudo do Plano Básico',
      'Até 10 empresas e 5 usuários na equipe',
      '50 editais monitorados simultâneos',
      'Leitor de Editais com 4 leituras profundas por mês',
      'Até 15 propostas comerciais geradas por mês',
      'Dispensa Eletrônica, Planos de Contratações, Precificação e Jurídico',
    ],
  },
  {
    id: 'master',
    nome: 'Plano Master',
    mensal: '499,99',
    anual: '399,99',
    destaque: false,
    resumo: 'Operação ilimitada de alta performance com Expertise Fiscal incluso.',
    itens: [
      'Tudo do Plano Avançado sem limites de leitura ou proposta',
      'Até 20 empresas e 10 usuários na equipe',
      '200 editais monitorados simultâneos',
      'Expertise Fiscal incluso sem custo adicional',
      'Engenharia e Obras, Auditoria de Concorrentes e Gestão Contratual',
      'Garantias Retidas, Aditivos e Reequilíbrio Financeiro',
    ],
  },
];

const FAQS = [
  {
    q: 'Como a Expertise Licitatória ajuda a não perder prazos e certidões?',
    a: 'O sistema acompanha suas certidões e as datas de cada licitação salva, avisando com antecedência por painel e e-mail para você não ser pego de surpresa.',
  },
  {
    q: 'Posso cadastrar mais de uma empresa ou CNPJ na mesma conta?',
    a: 'Sim. Você pode gerenciar várias empresas na mesma conta e alternar entre elas com um clique no topo da plataforma.',
  },
  {
    q: 'Como funciona o teste gratuito de 5 dias e o cancelamento?',
    a: 'Você testa todos os recursos por 5 dias sem precisar informar cartão de crédito. Não há fidelidade nem comissão sobre contratos ganhos: você pode cancelar a qualquer momento e seus dados continuam protegidos conforme a Política de Privacidade.',
  },
  {
    q: 'Como funciona o apoio da Assistente Luli e o suporte humano?',
    a: 'A Luli orienta você dentro da plataforma em linguagem simples sobre o edital aberto, prazos e documentos. Para atendimento humano, nossa equipe responde pelo e-mail de suporte de segunda a sexta, das 8h às 18h.',
  },
  {
    q: 'A plataforma segue a Nova Lei de Licitações nº 14.133/2021?',
    a: 'Sim. Todos os cálculos de prazo de impugnação, patrimônio líquido mínimo, garantia, inexequibilidade, dispensa eletrônica e modelos de peças seguem a Lei nº 14.133/2021.',
  },
];

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [autoStep, setAutoStep] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [cicloAnual, setCicloAnual] = useState(false);

  useEffect(() => {
    if (!autoStep) return;
    const timer = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % STEPS.length);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [autoStep]);

  const currentStep = STEPS[activeStep];

  return (
    <div className="min-h-screen bg-white text-[#081C3A]">
      {/* Cabeçalho */}
      <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-4 px-5">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Expertise Licitatória"
              className="h-10 w-auto object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <span className="text-base font-extrabold tracking-tight text-[#081C3A]">
              EXPERTISE LICITATÓRIA
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-[#081C3A] lg:flex">
            <a href="#inicio" className="hover:text-[#0070C0]">Início</a>
            <a href="#solucoes" className="hover:text-[#0070C0]">Soluções</a>
            <a href="#como-funciona" className="hover:text-[#0070C0]">Como funciona</a>
            <a href="#planos" className="hover:text-[#0070C0]">Planos</a>
            <a href="#duvidas" className="hover:text-[#0070C0]">Dúvidas</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              to="/login"
              className="hidden rounded-xl px-4 py-2 text-sm font-bold text-[#081C3A] hover:bg-slate-100 sm:inline-flex"
            >
              Entrar
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C2410C] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#9A3412] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070C0]"
            >
              Criar conta grátis
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="rounded-lg p-2 text-[#081C3A] lg:hidden"
              aria-label="Menu"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="border-t border-slate-100 bg-white px-5 pb-5 lg:hidden">
            {[
              { href: '#inicio', label: 'Início' },
              { href: '#solucoes', label: 'Soluções' },
              { href: '#como-funciona', label: 'Como funciona' },
              { href: '#planos', label: 'Planos e Preços' },
              { href: '#teste-gratis', label: 'Teste grátis' },
              { href: '#duvidas', label: 'Dúvidas' },
            ].map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setMenuOpen(false)}
                className="block border-b border-slate-100 py-3 text-sm font-semibold text-[#081C3A]"
              >
                {l.label}
              </a>
            ))}
            <div className="mt-4 flex gap-2">
              <Link to="/login" className="flex-1 rounded-xl border border-slate-200 py-2.5 text-center text-sm font-bold text-[#081C3A]">
                Entrar
              </Link>
              <Link to="/register" className="flex-1 rounded-xl bg-[#FF6600] py-2.5 text-center text-sm font-bold text-white">
                Criar conta
              </Link>
            </div>
          </nav>
        )}
      </header>

      {/* Hero moderno com painel vivo atualizado — sem maquete antiga */}
      <section id="inicio" className="relative overflow-hidden bg-gradient-to-br from-[#F4F7FB] via-white to-[#EEF4FA]">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 lg:grid-cols-12 lg:py-22">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center rounded-full bg-blue-50 px-3.5 py-1 text-xs font-bold text-[#0070C0]">
              Lei nº 14.133/2021 • Plataforma completa para licitantes
            </span>
            <h1 className="mt-4 text-4xl font-extrabold leading-[1.08] tracking-tight text-[#081C3A] lg:text-5xl">
              Transforme licitações em oportunidades de crescimento
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-600">
              Encontre compras do governo pelo Portal Nacional de Contratações Públicas, leia editais com base legal, acompanhe prazos e monte propostas com margem protegida em um só lugar.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-[#C2410C] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#9A3412]"
              >
                Testar grátis por 5 dias
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#planos"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-bold text-[#081C3A] transition hover:border-[#0070C0]"
              >
                Ver planos e preços
              </a>
            </div>
            <p className="mt-4 text-xs font-medium text-slate-500">
              Sem cartão de crédito no teste • Sem fidelidade • Sem comissão sobre contratos ganhos
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-slate-200 bg-[#081C3A] p-6 text-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-orange-400">
                    Painel Operacional • Lei nº 14.133/2021
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold text-white">
                    Visão consolidada da sua operação licitatória
                  </p>
                </div>
                <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-[11px] font-bold text-emerald-300">
                  Dados oficiais
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white/5 p-4 border border-white/10">
                  <p className="text-[11px] font-semibold text-slate-300">Leitor de Editais</p>
                  <p className="mt-1 text-lg font-extrabold text-white">Análise em minutos</p>
                  <p className="mt-1 text-[11px] text-slate-300">Patrimônio líquido, garantia, inexequibilidade e cláusulas críticas</p>
                </div>
                <div className="rounded-2xl bg-white/5 p-4 border border-white/10">
                  <p className="text-[11px] font-semibold text-slate-300">Prazos e Habilitação</p>
                  <p className="mt-1 text-lg font-extrabold text-white">Zero descuido</p>
                  <p className="mt-1 text-[11px] text-slate-300">Alertas de sessão, impugnação em 3 dias úteis e 13 documentos</p>
                </div>
                <div className="rounded-2xl bg-white/5 p-4 border border-white/10">
                  <p className="text-[11px] font-semibold text-slate-300">Precificação Real</p>
                  <p className="mt-1 text-lg font-extrabold text-white">Margem protegida</p>
                  <p className="mt-1 text-[11px] text-slate-300">Custo, frete, regime tributário e piso seguro antes da disputa</p>
                </div>
                <div className="rounded-2xl bg-white/5 p-4 border border-white/10">
                  <p className="text-[11px] font-semibold text-slate-300">Proposta e Pós-Vitória</p>
                  <p className="mt-1 text-lg font-extrabold text-white">Ciclo completo</p>
                  <p className="mt-1 text-[11px] text-slate-300">Exportação oficial, contratos, aditivos e Expertise Fiscal</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Faixa dos 3 Benefícios */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 py-8 md:grid-cols-3">
          {BENEFITS.map(({ Icon, title, text }) => (
            <div key={title} className="flex items-start gap-4 md:border-r md:border-slate-100 md:pr-6 last:border-0">
              <Icon className="mt-1 h-8 w-8 shrink-0 text-[#FF6600]" strokeWidth={1.7} />
              <div>
                <h2 className="text-base font-bold leading-snug text-[#081C3A]">{title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* O Desafio */}
      <section id="solucoes" className="bg-[#F8FAFC] py-16">
        <div className="mx-auto max-w-6xl px-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0070C0]">O desafio</p>
          <h2 className="mt-2 max-w-3xl text-3xl font-extrabold text-[#081C3A] sm:text-4xl">
            Quem trabalha com licitações conhece essa rotina
          </h2>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PROBLEMS.map((p) => (
              <article
                key={p.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1"
              >
                <p.Icon className="h-7 w-7 text-[#0070C0]" />
                <h3 className="mt-4 text-lg font-bold text-[#081C3A]">{p.title}</h3>
                <p className="mt-1.5 text-sm text-slate-500">{p.text}</p>
              </article>
            ))}
          </div>

          <p className="mx-auto mt-12 max-w-3xl text-center text-xl font-medium leading-relaxed text-[#081C3A] md:text-2xl">
            <span className="font-bold text-[#0070C0]">Mais clareza</span> para analisar oportunidades.{' '}
            <span className="font-bold text-[#FF6600]">Mais organização</span> para decidir os próximos passos.
          </p>
        </div>
      </section>

      {/* Como Funciona (4 passos interativos) */}
      <section id="como-funciona" className="bg-white py-16">
        <div className="mx-auto max-w-6xl px-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0070C0]">Como funciona</p>
          <h2 className="mt-2 text-3xl font-extrabold text-[#081C3A] sm:text-4xl">
            Quatro passos para uma rotina mais clara
          </h2>

          <div className="mt-12">
            <div className="relative grid grid-cols-4 gap-2">
              <div className="absolute left-[12.5%] right-[12.5%] top-7 h-1 rounded bg-slate-200" />
              <div
                className="absolute left-[12.5%] top-7 h-1 rounded bg-[#FF6600] transition-all duration-500"
                style={{ width: `${(activeStep / 3) * 75}%` }}
              />
              {STEPS.map((s, i) => (
                <button
                  key={s.title}
                  type="button"
                  onClick={() => {
                    setActiveStep(i);
                    setAutoStep(false);
                  }}
                  className="relative flex flex-col items-center gap-2 text-center"
                >
                  <span
                    className={`flex h-14 w-14 items-center justify-center rounded-full border-4 border-white transition-colors ${
                      i <= activeStep ? 'bg-[#081C3A] text-white' : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    <s.Icon className="h-6 w-6" />
                  </span>
                  <span
                    className={`text-sm font-extrabold uppercase md:text-lg ${
                      i === activeStep ? 'text-[#FF6600]' : 'text-[#081C3A]'
                    }`}
                  >
                    {i + 1}. {s.title}
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-10 grid items-center gap-8 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6 md:grid-cols-2 md:p-10">
              <div>
                <h3 className="text-2xl font-extrabold uppercase text-[#081C3A]">{currentStep.title}</h3>
                <p className="mt-3 text-base text-slate-600">{currentStep.text}</p>
              </div>
              <div className="grid gap-2.5">
                {currentStep.visual.map((v, idx) => (
                  <div key={v} className="flex items-center gap-3 rounded-xl bg-white p-3.5 shadow-sm">
                    <span className={`h-2.5 w-2.5 rounded-full ${idx === 0 ? 'bg-[#FF6600]' : 'bg-[#0070C0]'}`} />
                    <span className="text-sm font-semibold text-[#081C3A]">{v}</span>
                    <Check className="ml-auto h-4 w-4 text-emerald-600" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Planos e Preços Públicos — 100% transparentes antes do cadastro */}
      <section id="planos" className="bg-white py-16 border-t border-slate-100">
        <div className="mx-auto max-w-6xl px-5">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0070C0]">Planos transparentes</p>
            <h2 className="mt-2 text-3xl font-extrabold text-[#081C3A]">
              Escolha o plano ideal para o ritmo da sua empresa
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Todos os planos começam com 5 dias de teste gratuito. Sem fidelidade, sem multa de cancelamento e sem comissão sobre contratos.
            </p>

            <div className="mt-6 inline-flex items-center gap-1 rounded-full bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setCicloAnual(false)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
                  !cicloAnual ? 'bg-[#081C3A] text-white shadow-xs' : 'text-slate-600 hover:text-[#081C3A]'
                }`}
              >
                Mensal
              </button>
              <button
                type="button"
                onClick={() => setCicloAnual(true)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
                  cicloAnual ? 'bg-[#C2410C] text-white shadow-xs' : 'text-slate-600 hover:text-[#081C3A]'
                }`}
              >
                Anual com 20% de economia
              </button>
            </div>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {PUBLIC_PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`flex flex-col justify-between rounded-3xl p-7 transition ${
                  plan.destaque
                    ? 'bg-[#081C3A] text-white shadow-2xl ring-2 ring-[#C2410C]'
                    : 'border border-slate-200 bg-[#F8FAFC] text-[#081C3A]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xl font-extrabold">{plan.nome}</h3>
                    {plan.destaque && (
                      <span className="rounded-full bg-[#C2410C] px-3 py-1 text-[10px] font-black uppercase tracking-wider text-white">
                        Mais escolhido
                      </span>
                    )}
                  </div>
                  <p className={`mt-2 text-xs leading-relaxed ${plan.destaque ? 'text-slate-300' : 'text-slate-600'}`}>
                    {plan.resumo}
                  </p>
                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="text-sm font-bold">R$</span>
                    <span className="text-4xl font-black tracking-tight">
                      {cicloAnual ? plan.anual : plan.mensal}
                    </span>
                    <span className={`text-xs font-semibold ${plan.destaque ? 'text-slate-300' : 'text-slate-500'}`}>
                      /mês
                    </span>
                  </div>
                  <p className={`mt-1 text-[11px] ${plan.destaque ? 'text-slate-300' : 'text-slate-500'}`}>
                    {cicloAnual ? 'Cobrança anual com 20% de desconto' : 'Pagamento por Pix ou Cartão'}
                  </p>

                  <ul className="mt-6 space-y-2.5 text-xs">
                    {plan.itens.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2
                          className={`mt-0.5 h-4 w-4 shrink-0 ${plan.destaque ? 'text-orange-400' : 'text-emerald-600'}`}
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to="/register"
                  className={`mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-extrabold uppercase tracking-wider transition ${
                    plan.destaque
                      ? 'bg-[#C2410C] text-white hover:bg-[#9A3412]'
                      : 'bg-[#081C3A] text-white hover:bg-[#133b63]'
                  }`}
                >
                  Começar teste grátis de 5 dias
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ))}
          </div>

          <p className="mt-6 text-center text-xs text-slate-600">
            O módulo adicional <strong>Expertise Fiscal</strong> custa R$ 99,99 por mês por empresa no plano mensal ou R$ 79,99 no anual, e já está incluso gratuitamente no Plano Master.
          </p>
        </div>
      </section>

      {/* Teste Gratuito */}
      <section id="teste-gratis" className="bg-[#F8FAFC] py-16">
        <div className="mx-auto max-w-6xl px-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm md:p-12">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-2xl">
                <span className="inline-flex rounded-full bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-700">
                  Teste Gratuito • 5 Dias Liberados
                </span>
                <h2 className="mt-3 text-3xl font-extrabold text-[#081C3A]">
                  Prepare sua empresa para entrar na frente nas próximas licitações
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Crie sua conta grátis agora e teste por 5 dias o Radar de Editais do PNCP, Dispensa Eletrônica, Leitor de Editais, 13 Certidões, Precificação e Propostas com apoio da Assistente Luli.
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <Link
                  to="/register"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-7 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#9A3412] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070C0]"
                >
                  Testar grátis por 5 dias
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-bold text-[#081C3A] hover:border-[#0070C0]"
                >
                  Já tenho conta
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dúvidas */}
      <section id="duvidas" className="bg-white py-16">
        <div className="mx-auto max-w-3xl px-5">
          <p className="text-center text-xs font-bold uppercase tracking-wider text-[#0070C0]">Dúvidas comuns</p>
          <h2 className="mt-2 text-center text-3xl font-extrabold text-[#081C3A]">Perguntas frequentes</h2>

          <div className="mt-8 space-y-3">
            {FAQS.map((item, idx) => {
              const aberto = openFaq === idx;
              return (
                <div key={item.q} className="rounded-2xl border border-slate-200 bg-[#F8FAFC]">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(aberto ? null : idx)}
                    className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-bold text-[#081C3A]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${aberto ? 'rotate-180' : ''}`} />
                  </button>
                  {aberto && <p className="px-5 pb-4 text-sm text-slate-600">{item.a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Rodapé Institucional com Suporte Humano e Documentos Legais */}
      <footer className="bg-[#081C3A] py-12 text-white">
        <div className="mx-auto max-w-6xl px-5 space-y-8">
          <div className="grid gap-8 md:grid-cols-3 border-b border-white/10 pb-8">
            <div className="space-y-2">
              <span className="text-sm font-black tracking-tight text-white">EXPERTISE LICITATÓRIA</span>
              <p className="text-xs text-slate-300 leading-relaxed">
                Plataforma operacional brasileira para empresas que vendem ao governo sob a Lei nº 14.133/2021.
              </p>
              <p className="text-xs text-slate-400">
                {COMPANY_LEGAL_NAME}{COMPANY_CNPJ ? ` • CNPJ ${COMPANY_CNPJ}` : ''}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-black uppercase tracking-wider text-orange-400">Suporte Humano</p>
              <p className="text-xs text-slate-300">
                Atendimento de segunda a sexta, das 8h às 18h.
              </p>
              <p className="text-xs text-white font-semibold">
                E-mail:{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="underline hover:text-orange-300 transition">
                  {SUPPORT_EMAIL}
                </a>
              </p>
              {SUPPORT_WHATSAPP && (
                <p className="text-xs text-white font-semibold">
                  WhatsApp:{' '}
                  <a
                    href={`https://wa.me/${SUPPORT_WHATSAPP}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-emerald-300 transition"
                  >
                    Atendimento comercial
                  </a>
                </p>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-black uppercase tracking-wider text-orange-400">Transparência e Legal</p>
              <div className="flex flex-col gap-2 text-xs text-slate-300">
                <Link to="/termos" className="hover:text-white transition">Termos de Uso</Link>
                <Link to="/privacidade" className="hover:text-white transition">Política de Privacidade</Link>
                <a href="#planos" className="hover:text-white transition">Planos e Preços</a>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-between gap-3 text-xs text-slate-400 sm:flex-row">
            <span>© {new Date().getFullYear()} Expertise Licitatória. Todos os direitos reservados.</span>
            <span>Cancelamento sem fidelidade • Dados protegidos conforme a legislação brasileira</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
