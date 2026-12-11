import { useEffect, useState } from 'react';
import { Bell, CalendarBlank, List, X } from '@phosphor-icons/react';
import { Link, useLocation } from 'react-router-dom';
import BrandLogo from '@components/brand/BrandLogo';
import { useAuthStore } from '@/store/auth.store';
import { useCompany } from '@/contexts/CompanyContext';
import { notificacoesApi } from '@/services/api';
import CompanySelector from './CompanySelector';
import { getPlanDisplayLabel, resolveUserPlanTier } from './Sidebar';

export interface HeaderProps {
  onToggleMobileMenu?: () => void;
  mobileMenuOpen?: boolean;
}

const HEADER_TITLES: Record<string, string> = {
  '/fornecedor/engenharia-obras': 'Engenharia & Obras',
  '/fornecedor/dashboard': 'Página Inicial',
  '/fornecedor/radar': 'Radar de Oportunidades',
  '/fornecedor/score-viabilidade': 'Análise de Viabilidade',
  '/fornecedor/historico-concorrentes': 'Histórico de Concorrentes',
  '/fornecedor/investigacao': 'Inteligência Competitiva',
  '/fornecedor/disputas': 'Gestão de Disputas',
  '/fornecedor/propostas': 'Gerador de Propostas',
  '/fornecedor/robo-lances': 'Sala de Disputa Assistida',
  '/fornecedor/disputa-ao-vivo': 'Disputa Ao Vivo',
  '/fornecedor/srp': 'Registro de Preços',
  '/fornecedor/catalogo': 'Catálogo de Produtos',
  '/fornecedor/precificacao': 'Precificação Estratégica',
  '/fornecedor/fornecedores': 'Rede de Fornecedores',
  '/fornecedores': 'Rede de Fornecedores',
  '/fornecedor/leitor-editais': 'Leitor Inteligente de Editais',
  '/fornecedor/lex': 'Análise com a Luli',
  '/fornecedor/impugnacao': 'Impugnação de Editais',
  '/fornecedor/recursos': 'Recursos Administrativos',
  '/fornecedor/defesas-recursos': 'Central de Defesas e Recursos',
  '/fornecedor/radar-nulidades': 'Radar de Nulidades',
  '/fornecedor/cofre': 'Cofre de Documentos',
  '/fornecedor/documentos': 'Meus Documentos',
  '/fornecedor/certidoes': 'Certidões Negativas',
  '/fornecedor/habilitacao': 'Documentos de Habilitação',
  '/fornecedor/prazos': 'Prazos Fatais e Alertas',
  '/fornecedor/gestao-pos-vitoria': 'Gestão Pós-Vitória',
  '/fornecedor/contratos': 'Gestão Contratual',
  '/fornecedor/expertise-fiscal': 'Expertise Fiscal',
  '/fornecedor/academia': 'Academia do Licitante',
  '/fornecedor/relatorios': 'Relatórios Estratégicos',
  '/fornecedor/empresa': 'Minha Empresa',
  '/fornecedor/planos': 'Planos e Assinatura',
  '/fornecedor/configuracoes': 'Configurações',
  '/fornecedor/pca': 'Planos de Contratações Anuais',
  '/fornecedor/dispensa-eletronica': 'Dispensa Eletrônica',
  '/fornecedor/sicaf-credenciamento': 'SICAF e Certificação',
  '/fornecedor/integracoes': 'Integrações Oficiais',
  '/fornecedor/propostas/criar': 'Nova Proposta Comercial',
  '/fornecedor/expertise-intelligence': 'Auditoria de Concorrentes',
};

export function Header({ onToggleMobileMenu, mobileMenuOpen }: HeaderProps) {
  const { pathname } = useLocation();
  const { selectedCompany } = useCompany();
  const user = useAuthStore((state) => state.user);

  const dateLabel = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  // Consumo estrito do contexto real da empresa e usuário ativo
  const companyNomeFantasia =
    selectedCompany?.nomeFantasia ||
    selectedCompany?.nome_fantasia ||
    selectedCompany?.razaoSocial ||
    selectedCompany?.razao_social ||
    'Empresa';

  const rawPlanLevel = String(user?.planLevel || '').trim();
  const normalizedPlanLevel =
    /trial\s*enterprise/i.test(rawPlanLevel)
      ? 'Teste Gratuito'
      : rawPlanLevel;

  const userPlanLevel =
    normalizedPlanLevel ||
    (user?.isTrialActive
      ? 'Teste Gratuito'
      : getPlanDisplayLabel(resolveUserPlanTier(user)));

  const userName = user?.nome?.trim() || 'Usuário';

  const [notificacoesOpen, setNotificacoesOpen] = useState(false);
  const [notificacoes, setNotificacoes] = useState<Array<{ id: string; titulo: string; mensagem: string; lida: boolean; link?: string | null; enviada_em?: string }>>([]);
  const [naoLidas, setNaoLidas] = useState(0);

  useEffect(() => {
    let active = true;
    const carregarNotificacoes = async () => {
      try {
        const res = await notificacoesApi.listar({ pagina: 1, limite: 8 });
        if (!active) return;
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        setNotificacoes(list);
        const totalNaoLidas = Number((res.data as any)?.meta?.nao_lidas ?? list.filter((n: any) => !n.lida).length);
        setNaoLidas(Number.isFinite(totalNaoLidas) ? totalNaoLidas : 0);
      } catch {
        // Falha silenciosa para não interromper navegação
      }
    };
    void carregarNotificacoes();
    const timer = window.setInterval(() => { void carregarNotificacoes(); }, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pathname]);

  // Fecha o popover de notificações automaticamente ao trocar de página
  useEffect(() => {
    setNotificacoesOpen(false);
  }, [pathname]);

  const marcarTodasComoLidas = async () => {
    setNotificacoes((prev) => prev.map((n) => ({ ...n, lida: true })));
    setNaoLidas(0);
    try {
      await notificacoesApi.marcarTodasComoLidas();
    } catch {
      // ignora falha silenciosa
    }
  };

  const resolverLinkNotificacao = (rawLink?: string | null) => {
    if (!rawLink) return '/fornecedor/prazos';
    if (rawLink === '/licitacoes' || rawLink.startsWith('/licitacoes?')) {
      return rawLink.replace(/^\/licitacoes/, '/fornecedor/radar');
    }
    return rawLink;
  };

  const headerTitle =
    HEADER_TITLES[pathname] ||
    (pathname.startsWith('/fornecedor/propostas/') ? 'Proposta Comercial' : 'Visão Geral do Mercado');

  const initial = (
    userName.charAt(0) ||
    companyNomeFantasia.trim().charAt(0) ||
    'U'
  ).toUpperCase();

  return (
    <header className="z-30 flex h-20 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 shadow-sm sm:px-6 xl:px-8">
      {/* Lado Esquerdo: Mobile Menu + Título Superior */}
      <div className="flex min-w-0 items-center gap-3">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
            aria-label={mobileMenuOpen ? 'Fechar navegação' : 'Abrir navegação'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-brand-blue md:hidden cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" weight="bold" />
            ) : (
              <List className="h-5 w-5" weight="bold" />
            )}
          </button>
        )}

        <Link
          to="/fornecedor/dashboard"
          className="flex items-center gap-2 md:hidden"
          aria-label="EXPERTISE Licitatória, Página Inicial"
        >
          <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5">
            <BrandLogo imageClassName="h-full w-full object-contain" />
          </div>
          <span className="hidden text-sm font-black tracking-[0.16em] text-brand-blue sm:block">
            EXPERTISE
          </span>
        </Link>

        {/* Título Superior (usa <p> para manter único <h1> semântico por página no <main>) */}
        <div className="hidden min-w-0 items-center gap-3 md:flex">
          <span className="h-7 w-1 rounded-full bg-[#C2410C]" aria-hidden="true" />
          <p className="truncate text-base font-black text-brand-dark tracking-tight">
            {headerTitle}
          </p>
        </div>
      </div>

      {/* Lado Direito: Seletor de Empresa + Notificações em Tempo Real + Data + Usuário */}
      <div className="flex min-w-0 items-center gap-3">
        <div
          data-tour="company-selector"
          onClick={() => setNotificacoesOpen(false)}
        >
          <CompanySelector />
        </div>

        {/* Central de Notificações e Alertas em Tempo Real */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotificacoesOpen((v) => !v)}
            aria-label={naoLidas > 0 ? `Notificações — ${naoLidas} ${naoLidas === 1 ? 'não lida' : 'não lidas'}` : 'Notificações e alertas'}
            aria-expanded={notificacoesOpen}
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070C0] cursor-pointer"
          >
            <Bell className="h-5 w-5" weight={naoLidas > 0 ? 'fill' : 'bold'} aria-hidden="true" />
            {naoLidas > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#C2410C] px-1 text-[10px] font-black text-white shadow-sm">
                {naoLidas > 9 ? '9+' : naoLidas}
              </span>
            )}
          </button>

          {notificacoesOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 bg-slate-50 gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#081C3A]">
                  Alertas em Tempo Real
                </span>
                <div className="flex items-center gap-3">
                  {naoLidas > 0 && (
                    <button
                      type="button"
                      onClick={() => void marcarTodasComoLidas()}
                      className="text-xs font-bold text-slate-600 hover:text-[#081C3A] cursor-pointer"
                    >
                      Marcar lidas
                    </button>
                  )}
                  <Link
                    to="/fornecedor/prazos"
                    onClick={() => setNotificacoesOpen(false)}
                    className="text-xs font-bold text-[#0070C0] hover:underline"
                  >
                    Ver Prazos
                  </Link>
                </div>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                {notificacoes.length === 0 ? (
                  <div className="p-4 text-xs text-slate-600 space-y-2">
                    <p className="font-semibold text-[#081C3A]">Nenhum alerta pendente no momento.</p>
                    <p>Acompanhe prazos fatais, certidões e novas licitações aderentes ao seu CNAE aqui.</p>
                  </div>
                ) : (
                  notificacoes.map((n) => (
                    <Link
                      key={n.id}
                      to={resolverLinkNotificacao(n.link)}
                      onClick={() => setNotificacoesOpen(false)}
                      className={`block px-4 py-3 text-xs hover:bg-slate-50 transition ${!n.lida ? 'bg-blue-50/40' : ''}`}
                    >
                      <p className="font-bold text-[#081C3A] line-clamp-1">{n.titulo}</p>
                      <p className="text-slate-600 line-clamp-2 mt-0.5">{n.mensagem}</p>
                    </Link>
                  ))
                )}
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 bg-slate-50 text-xs">
                <Link
                  to="/fornecedor/habilitacao"
                  onClick={() => setNotificacoesOpen(false)}
                  className="font-bold text-[#081C3A] hover:text-[#0070C0]"
                >
                  13 Certidões
                </Link>
                <Link
                  to="/fornecedor/configuracoes?tab=alertas"
                  onClick={() => setNotificacoesOpen(false)}
                  className="font-bold text-[#C2410C] hover:underline"
                >
                  Configurar WhatsApp / E-mail
                </Link>
              </div>
            </div>
          )}
        </div>

        <p className="hidden items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600 md:flex">
          <CalendarBlank className="h-4 w-4" weight="bold" aria-hidden="true" />
          <span className="first-letter:uppercase">{dateLabel}</span>
        </p>

        {/* Dados Reais do Contexto: Nome Pessoal do Usuário e Empresa/Plano */}
        <div className="hidden min-w-0 text-right sm:block">
          <p
            className="max-w-56 truncate text-sm font-black text-slate-900"
            title={userName}
          >
            {userName}
          </p>
          <p
            className="max-w-56 truncate text-xs font-semibold text-slate-600"
            title={companyNomeFantasia}
          >
            {companyNomeFantasia} • <span className="font-bold text-[#C2410C] uppercase">{userPlanLevel}</span>
          </p>
        </div>

        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C2410C] text-sm font-black text-white shadow-sm"
          title={`${userName} (${companyNomeFantasia})`}
        >
          {initial}
        </span>
      </div>
    </header>
  );
}

export default Header;

