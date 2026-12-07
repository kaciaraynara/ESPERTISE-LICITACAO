import {
  SignOut,
  CaretDown,
  X,
} from '@phosphor-icons/react';
import { Pin, PinOff, Lock } from 'lucide-react';
import {
  PainelIcon,
  RadarIcon,
  DispensaIcon,
  PcaIcon,
  ViabilidadeIcon,
  LeitorIcon,
  HabilitacaoIcon,
  QuadroDisputasIcon,
  PrecificacaoIcon,
  EngenhariaIcon,
  PropostaIcon,
  SalaDisputaIcon,
  ImpugnacaoIcon,
  NulidadesIcon,
  RecursosIcon,
  ConcorrentesIcon,
  PrazosIcon,
  CatalogoIcon,
  GarantiasIcon,
  ContratosIcon,
  FiscalIcon,
  SrpIcon,
  RelatoriosIcon,
  AcademiaIcon,
  EmpresaIcon,
  ConfiguracoesIcon,
  PlanosIcon,
  type ExpertiseIconProps,
} from '@components/icons/ExpertiseIcons';
import type React from 'react';

type SidebarIconComponent = React.ComponentType<ExpertiseIconProps>;
import { Link, useLocation } from 'react-router-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

import BrandLogo from '@components/brand/BrandLogo';
import { useLogout } from '@/hooks';
import { FORNECEDOR_ROUTES } from '@/routes';
import { useAuthStore } from '@/store/auth.store';
import { useCompany } from '@/contexts/CompanyContext';
import { useNavigationStore } from '@/store/navigation.store';
import type { User } from '@/types';
import { getUserDisplayName } from '@/utils';

export type CommercialPlanTier = 'BASICO' | 'AVANCADO' | 'MASTER';

export const TRIAL_DURATION_DAYS = 10;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;

const ROUTE_PREFETCH_MAP: Record<string, () => Promise<unknown>> = {
  [FORNECEDOR_ROUTES.dashboard]: () => import('@/pages/DashboardPage'),
  [FORNECEDOR_ROUTES.radar]: () => import('@/pages/LicitacoesPage'),
  [FORNECEDOR_ROUTES.dispensa_eletronica]: () => import('@/pages/DispensaEletronicaPage'),
  [FORNECEDOR_ROUTES.historico_concorrentes]: () => import('@/pages/HistoricoConcorrentesPage'),
  [FORNECEDOR_ROUTES.disputa_ao_vivo]: () => import('@/pages/DisputaAoVivoPage'),
  [FORNECEDOR_ROUTES.disputas]: () => import('@/pages/CrmKanbanPage'),
  [FORNECEDOR_ROUTES.robo_lances]: () => import('@/pages/RoboPage'),
  [FORNECEDOR_ROUTES.precificacao_estrategica]: () => import('@/pages/Precificacao/PrecificacaoPage'),
  [FORNECEDOR_ROUTES.engenharia_obras]: () => import('@/pages/Engenharia/EngenhariaObrasPage'),
  [FORNECEDOR_ROUTES.propostas]: () => import('@/pages/Propostas/PropostasPage'),
  [FORNECEDOR_ROUTES.catalogo]: () => import('@/pages/Catalogo/CatalogoPage'),
  [FORNECEDOR_ROUTES.prazos_alertas]: () => import('@/pages/PrazosAlertas/PrazosAlertasPage'),
  [FORNECEDOR_ROUTES.defesas_recursos]: () => import('@/pages/Contencioso/ContenciosoHubPage'),
  [FORNECEDOR_ROUTES.lex]: () => import('@/pages/Lex/LexAnalisePage'),
  [FORNECEDOR_ROUTES.impugnacao]: () => import('@/pages/ImpugnacaoPage'),
  [FORNECEDOR_ROUTES.recursos]: () => import('@/pages/RecursosPage'),
  [FORNECEDOR_ROUTES.leitor_editais]: () => import('@/pages/LeitorEditaisPage'),
  [FORNECEDOR_ROUTES.radar_nulidades]: () => import('@/pages/Nulidades/NulidadesPage'),
  [FORNECEDOR_ROUTES.academia]: () => import('@/pages/Academia/AcademiaPage'),
  [FORNECEDOR_ROUTES.gestao_pos_vitoria]: () => import('@/pages/GestaoPosVitoriaPage'),
  [FORNECEDOR_ROUTES.gestao_contratual]: () => import('@/pages/GestaoContratualPage'),
  [FORNECEDOR_ROUTES.expertise_fiscal]: () => import('@/pages/ExpertiseFiscalPage'),
  [FORNECEDOR_ROUTES.cofre]: () => import('@/pages/CofrePage'),
  [FORNECEDOR_ROUTES.certidoes]: () => import('@/pages/CertidoesPage'),
  [FORNECEDOR_ROUTES.habilitacao]: () => import('@/pages/HabilitacaoPage'),
  [FORNECEDOR_ROUTES.srp]: () => import('@/pages/Srp/SrpPage'),
  [FORNECEDOR_ROUTES.relatorios_estrategicos]: () => import('@/pages/Relatorios/RelatoriosPage'),
  [FORNECEDOR_ROUTES.empresa]: () => import('@/pages/EmpresaPage'),
  [FORNECEDOR_ROUTES.integracoes]: () => import('@/pages/IntegracoesPage'),
  [FORNECEDOR_ROUTES.planos]: () => import('@/pages/PlanosPage'),
  [FORNECEDOR_ROUTES.configuracoes]: () => import('@/pages/Configuracoes/ConfiguracoesPage'),
};

export function prefetchRoute(path: string) {
  const loader = ROUTE_PREFETCH_MAP[path];
  if (loader) {
    loader().catch(() => { });
  }
}

export function isUserTrialActive(user?: User | null): boolean {
  const targetUser = user ?? useAuthStore.getState().user;
  if (!targetUser) return false;

  if (targetUser.isTrialActive === true) {
    return true;
  }

  const now = Date.now();

  if (targetUser.trialEndsAt) {
    const trialEndsMs = new Date(targetUser.trialEndsAt).getTime();
    if (!Number.isNaN(trialEndsMs)) {
      return trialEndsMs > now;
    }
  }

  const rawCreatedAt =
    targetUser.created_at ||
    (targetUser as User & { createdAt?: string }).createdAt;

  if (rawCreatedAt) {
    const createdAtMs = new Date(rawCreatedAt).getTime();
    if (!Number.isNaN(createdAtMs)) {
      return now - createdAtMs < TRIAL_DURATION_MS;
    }
  }

  return targetUser.isTrialActive !== false;
}

export function getTrialDaysLeft(user?: User | null): number {
  const targetUser = user ?? useAuthStore.getState().user;
  if (!targetUser) return 0;

  if (typeof targetUser.daysLeftTrial === 'number' && targetUser.daysLeftTrial > 0) {
    return Math.min(TRIAL_DURATION_DAYS, targetUser.daysLeftTrial);
  }

  const now = Date.now();

  if (targetUser.trialEndsAt) {
    const trialEndsMs = new Date(targetUser.trialEndsAt).getTime();
    if (!Number.isNaN(trialEndsMs) && trialEndsMs > now) {
      return Math.min(TRIAL_DURATION_DAYS, Math.max(1, Math.ceil((trialEndsMs - now) / (1000 * 60 * 60 * 24))));
    }
  }

  const rawCreatedAt =
    targetUser.created_at ||
    (targetUser as User & { createdAt?: string }).createdAt;

  if (rawCreatedAt) {
    const createdAtMs = new Date(rawCreatedAt).getTime();
    if (!Number.isNaN(createdAtMs)) {
      const expiresAtMs = createdAtMs + TRIAL_DURATION_MS;
      if (expiresAtMs > now) {
        return Math.min(TRIAL_DURATION_DAYS, Math.max(1, Math.ceil((expiresAtMs - now) / (1000 * 60 * 60 * 24))));
      }
      return 0;
    }
  }

  return isUserTrialActive(targetUser) ? TRIAL_DURATION_DAYS : 0;
}

export function hasActivePaidPlan(user?: User | null, activePlanIdOverride?: string | null): boolean {
  const access = useAuthStore.getState();
  const effectivePlanRaw = String(
    activePlanIdOverride ??
    (access.planAccessLoaded ? access.activePlanId : user?.planType || user?.plano || 'free'),
  )
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const paidPlans = new Set([
    'basic',
    'basico',
    'starter',
    'avancado',
    'medium',
    'medio',
    'pro',
    'profissional',
    'professional',
    'premium',
    'master',
    'enterprise',
  ]);

  return paidPlans.has(effectivePlanRaw);
}

export function resolveUserPlanTier(user?: User | null): CommercialPlanTier {
  if (isUserTrialActive(user)) {
    return 'MASTER';
  }

  const access = useAuthStore.getState();
  const raw = String(access.planAccessLoaded ? access.activePlanId : user?.planType || user?.plano || 'free')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (raw === 'master' || raw === 'enterprise') {
    return 'MASTER';
  }

  if (
    raw === 'avancado' ||
    raw === 'medium' ||
    raw === 'medio' ||
    raw === 'pro' ||
    raw === 'profissional' ||
    raw === 'professional' ||
    raw === 'premium'
  ) {
    return 'AVANCADO';
  }

  return 'BASICO';
}

export function getPlanDisplayLabel(tier: CommercialPlanTier): string {
  if (tier === 'MASTER') return 'Plano Master';
  if (tier === 'AVANCADO') return 'Plano Avançado';
  return 'Plano Básico';
}

export function hasUserPlanFeature(user: User | null | undefined, requiredFeature?: string): boolean {
  if (!requiredFeature) return true;
  if (isUserTrialActive(user)) return true;
  const access = useAuthStore.getState();
  if (isUserTrialActive(access.user)) return true;
  if (!access.planAccessLoaded) return true;
  return access.activePlanFeatures.includes(requiredFeature);
}

export interface StrategicSubItem {
  path: string;
  label: string;
  icon: SidebarIconComponent;
  exact?: boolean;
  requiredFeature?: string;
}

export interface StrategicHubConfig {
  id: string;
  label: string;
  subtitle: string;
  icon: SidebarIconComponent;
  items: StrategicSubItem[];
}

export const STRATEGIC_HUBS: StrategicHubConfig[] = [
  {
    id: 'empresa_habilitacao',
    label: 'Empresa & Habilitação',
    subtitle: 'Cadastro & 13 Certidões',
    icon: HabilitacaoIcon,
    items: [
      { path: FORNECEDOR_ROUTES.habilitacao, label: 'Habilitação & Documentos', icon: HabilitacaoIcon, requiredFeature: 'habilitacao' },
      { path: FORNECEDOR_ROUTES.empresa, label: 'Dados da Empresa', icon: EmpresaIcon },
    ],
  },
  {
    id: 'radar',
    label: 'Captação & Leitura',
    subtitle: 'Editais & Análise Documental',
    icon: RadarIcon,
    items: [
      { path: FORNECEDOR_ROUTES.radar, label: 'Radar de Licitações', icon: RadarIcon, requiredFeature: 'radar_editais' },
      { path: FORNECEDOR_ROUTES.leitor_editais, label: 'Leitor de Editais', icon: LeitorIcon, requiredFeature: 'leitor_editais' },
      { path: FORNECEDOR_ROUTES.dispensa_eletronica, label: 'Dispensa Eletrônica', icon: DispensaIcon, requiredFeature: 'dispensa_eletronica' },
      { path: '/fornecedor/pca', label: 'Planos de Contratações', icon: PcaIcon, requiredFeature: 'pca_planejamento' },
      { path: FORNECEDOR_ROUTES.score_viabilidade, label: 'Análise de Viabilidade', icon: ViabilidadeIcon, requiredFeature: 'score_oportunidade' },
    ],
  },
  {
    id: 'defesas_recursos',
    label: 'Jurídico & Concorrentes',
    subtitle: 'Defesas & Inteligência',
    icon: ImpugnacaoIcon,
    items: [
      { path: FORNECEDOR_ROUTES.impugnacao, label: 'Impugnação de Edital', icon: ImpugnacaoIcon, requiredFeature: 'impugnacao_edital' },
      { path: FORNECEDOR_ROUTES.recursos, label: 'Recursos & Contrarrazões', icon: RecursosIcon, requiredFeature: 'recursos_administrativos' },
      { path: FORNECEDOR_ROUTES.radar_nulidades, label: 'Radar de Nulidades', icon: NulidadesIcon, requiredFeature: 'radar_erros_edital' },
      { path: FORNECEDOR_ROUTES.historico_concorrentes, label: 'Histórico de Concorrentes', icon: ConcorrentesIcon, requiredFeature: 'historico_concorrentes' },
      { path: '/fornecedor/expertise-intelligence', label: 'Auditoria de Concorrentes', icon: GarantiasIcon, requiredFeature: 'inteligencia_concorrentes' },
    ],
  },
  {
    id: 'disputas',
    label: 'Preço, Proposta & Disputa',
    subtitle: 'Custos, Propostas & Lances',
    icon: QuadroDisputasIcon,
    items: [
      { path: FORNECEDOR_ROUTES.precificacao_estrategica, label: 'Precificação Estratégica', icon: PrecificacaoIcon, requiredFeature: 'precificacao_estrategica' },
      { path: FORNECEDOR_ROUTES.engenharia_obras, label: 'Engenharia & Obras', icon: EngenhariaIcon, requiredFeature: 'engenharia_obras' },
      { path: '/fornecedor/propostas/criar', label: 'Criar Proposta', icon: PropostaIcon, requiredFeature: 'fabrica_propostas' },
      { path: FORNECEDOR_ROUTES.catalogo, label: 'Catálogo de Produtos & Preços', icon: CatalogoIcon, requiredFeature: 'catalogo_produtos' },
      { path: '/fornecedor/fornecedores', label: 'Rede de Fornecedores', icon: CatalogoIcon, requiredFeature: 'catalogo_produtos' },
      { path: FORNECEDOR_ROUTES.disputas, label: 'Quadro de Etapas', icon: QuadroDisputasIcon, requiredFeature: 'crm_kanban' },
      { path: FORNECEDOR_ROUTES.prazos_alertas, label: 'Prazos & Alertas Críticos', icon: PrazosIcon, requiredFeature: 'prazos_alertas' },
      { path: FORNECEDOR_ROUTES.robo_lances, label: 'Sala de Disputa & Lances', icon: SalaDisputaIcon, requiredFeature: 'robo_lances' },
    ],
  },
  {
    id: 'pos_vitoria',
    label: 'Pós-Vitória & Fiscal',
    subtitle: 'Contratos, Tributos & Resultados',
    icon: ContratosIcon,
    items: [
      { path: FORNECEDOR_ROUTES.gestao_contratual, label: 'Gestão Contratual & Aditivos', icon: ContratosIcon, requiredFeature: 'gestao_contratual' },
      { path: FORNECEDOR_ROUTES.gestao_pos_vitoria, label: 'Garantias & Cauções Retidas', icon: GarantiasIcon, requiredFeature: 'gestao_garantias' },
      { path: FORNECEDOR_ROUTES.srp, label: 'Registro de Preços', icon: SrpIcon, requiredFeature: 'srp_carona' },
      { path: FORNECEDOR_ROUTES.expertise_fiscal, label: 'Expertise Fiscal (NF-e e Impostos)', icon: FiscalIcon, requiredFeature: 'expertise_fiscal' },
      { path: FORNECEDOR_ROUTES.relatorios_estrategicos, label: 'Relatórios e Resultados', icon: RelatoriosIcon, requiredFeature: 'relatorios_estrategicos' },
    ],
  },
];

const MASTER_ONLY_FEATURES = new Set([
  'engenharia_obras',
  'analise_concorrentes',
  'gestao_garantias',
  'gestao_contratual',
]);

function getLockedFeatureBadge(requiredFeature?: string): { label: string; className: string } {
  if (requiredFeature === 'expertise_fiscal') {
    return {
      label: 'ADD-ON',
      className: 'bg-amber-500/20 text-amber-300 border border-amber-400/30',
    };
  }
  if (requiredFeature && MASTER_ONLY_FEATURES.has(requiredFeature)) {
    return {
      label: 'MASTER',
      className: 'bg-orange-500/20 text-orange-300 border border-orange-400/30',
    };
  }
  return {
    label: 'PRO',
    className: 'bg-sky-500/20 text-sky-300 border border-sky-400/30',
  };
}

interface NavigationSubLinkProps {
  item: StrategicSubItem;
  isCollapsed: boolean;
  isLocked?: boolean;
  onNavigate?: () => void;
}

function NavigationSubLink({ item, isCollapsed, isLocked = false, onNavigate }: NavigationSubLinkProps) {
  const location = useLocation();
  const active = item.exact
    ? location.pathname === item.path
    : location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);

  const Icon = item.icon;
  const badge = isLocked ? getLockedFeatureBadge(item.requiredFeature) : null;

  return (
    <Link
      to={item.path}
      onClick={onNavigate}
      onMouseEnter={() => { if (!isLocked) prefetchRoute(item.path); }}
      aria-current={active ? 'page' : undefined}
      title={isCollapsed ? `${item.label}${isLocked ? ` (${badge?.label})` : ''}` : undefined}
      className={`group relative flex items-center ${isCollapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2 gap-2.5'
        } rounded-lg text-xs font-semibold transition-all duration-150 ${active
          ? 'bg-brand-orange/15 text-white font-bold border-l-2 border-brand-orange'
          : isLocked
            ? 'text-slate-400/75 hover:bg-white/[0.05] hover:text-slate-200'
            : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
        }`}
    >
      <Icon
        className={`h-4.5 w-4.5 shrink-0 transition-colors ${active
          ? 'text-brand-orange'
          : isLocked
            ? 'text-slate-500 group-hover:text-slate-300'
            : 'text-slate-400 group-hover:text-slate-200'
          }`}
        weight={active ? 'fill' : 'regular'}
        aria-hidden="true"
      />
      {!isCollapsed && (
        <span className="min-w-0 flex-1 truncate transition-opacity duration-300">
          {item.label}
        </span>
      )}
      {!isCollapsed && isLocked && badge && (
        <span className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-black tracking-wider ${badge.className}`}>
          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
          {badge.label}
        </span>
      )}
    </Link>
  );
}

interface StrategicHubNodeProps {
  hub: StrategicHubConfig;
  isCollapsed: boolean;
  isExpanded: boolean;
  isItemLocked?: (item: StrategicSubItem) => boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}

function StrategicHubNode({ hub, isCollapsed, isExpanded, isItemLocked, onToggle, onNavigate }: StrategicHubNodeProps) {
  const location = useLocation();
  const Icon = hub.icon;

  const isAnyChildActive = hub.items.some(
    (item) => location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
  );

  return (
    <div className="mb-1.5">
      <button
        type="button"
        onClick={onToggle}
        title={isCollapsed ? `${hub.label} — ${hub.subtitle}` : undefined}
        aria-expanded={isExpanded}
        className={`w-full group relative flex items-center ${isCollapsed ? 'justify-center p-2.5' : 'px-3 py-2.5 gap-3'
          } rounded-xl text-left transition-all duration-200 cursor-pointer ${isAnyChildActive
            ? 'bg-white/[0.08] text-white border border-brand-blue/30 shadow-sm'
            : 'text-slate-300 hover:bg-white/[0.05] hover:text-white border border-transparent'
          }`}
      >
        {isAnyChildActive && (
          <span
            className="absolute left-0 inset-y-1.5 w-1 rounded-r-full bg-brand-orange"
            aria-hidden="true"
          />
        )}

        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105 ${isAnyChildActive
            ? 'bg-brand-orange text-white shadow-md shadow-brand-orange/20'
            : 'bg-white/5 text-slate-400 group-hover:bg-white/10 group-hover:text-white'
            }`}
        >
          <Icon className="h-4.5 w-4.5" weight={isAnyChildActive ? 'bold' : 'regular'} />
        </div>

        {!isCollapsed && (
          <div className="min-w-0 flex-1 transition-opacity duration-300">
            <span className="block truncate text-xs font-black tracking-tight text-white">
              {hub.label}
            </span>
            <p className="truncate text-[10px] font-semibold text-slate-400">
              {hub.subtitle}
            </p>
          </div>
        )}

        {!isCollapsed && (
          <CaretDown
            className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${isExpanded ? 'rotate-180 text-white' : ''
              }`}
            weight="bold"
          />
        )}
      </button>

      <AnimatePresence initial={false}>
        {isExpanded && !isCollapsed && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden mt-1 space-y-0.5 pl-3.5 ml-3.5 border-l border-white/10"
          >
            {hub.items.map((subItem) => (
              <NavigationSubLink
                key={subItem.path}
                item={subItem}
                isCollapsed={isCollapsed}
                isLocked={isItemLocked ? isItemLocked(subItem) : false}
                onNavigate={onNavigate}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export default function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const activePlanFeatures = useAuthStore((state) => state.activePlanFeatures);
  const planAccessLoaded = useAuthStore((state) => state.planAccessLoaded);
  const { selectedCompany } = useCompany();
  const cnaeTexto = [selectedCompany?.cnaePrincipal, ...(Array.isArray((selectedCompany as any)?.cnaesSecundarios) ? (selectedCompany as any).cnaesSecundarios : [])].filter(Boolean).join(' ').toLowerCase();
  const isEmpresaEngenharia = /(?:^|\D)(41|42|43|71)\d{2}/.test(cnaeTexto) || /(engenharia|constru|obra|alvenaria|arquitetura|paviment|eletric|saneamento|manutencao predial)/.test(cnaeTexto);
  const isTrialActive = isUserTrialActive(user);
  const trialDaysLeft = getTrialDaysLeft(user);
  const logout = useLogout();
  const displayName = getUserDisplayName(user, 'Executivo');
  const currentPlanTier = resolveUserPlanTier(user);
  const currentPlanLabel = getPlanDisplayLabel(currentPlanTier);

  const [isPinned, setIsPinned] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem('expertise_sidebar_pinned_v2') !== 'false';
  });

  const [isHovered, setIsHovered] = useState(false);
  const openTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isOpen = isPinned || isHovered;
  const isCollapsed = !isOpen;

  const handleMouseEnter = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    if (isPinned || isHovered) return;
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (openTimeoutRef.current) {
      clearTimeout(openTimeoutRef.current);
      openTimeoutRef.current = null;
    }
    if (isPinned) return;

    closeTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
      closeTimeoutRef.current = null;
    }, 150);
  };

  useEffect(() => {
    return () => {
      if (openTimeoutRef.current) clearTimeout(openTimeoutRef.current);
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const togglePin = () => {
    setIsPinned((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('expertise_sidebar_pinned_v2', String(next));
      }
      if (next) setIsHovered(true);
      return next;
    });
  };

  const expandedHubs = useNavigationStore((state) => state.expandedHubs);
  const toggleHub = useNavigationStore((state) => state.toggleHub);
  const expandHub = useNavigationStore((state) => state.expandHub);

  useEffect(() => {
    const activeHub = STRATEGIC_HUBS.find((hub) =>
      hub.items.some(
        (item) => location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
      )
    );
    const abertos = Object.values(expandedHubs).filter(Boolean).length;
    if (activeHub && (!expandedHubs[activeHub.id] || abertos > 1)) {
      expandHub(activeHub.id);
    }
  }, [location.pathname]);

  const isSuperAdmin = useMemo(() => {
    const role = String((user as any)?.role || '').toLowerCase();
    return role === 'super_admin' || String((user as any)?.email || '').toLowerCase() === 'kaciaraynara@gmail.com';
  }, [user]);

  // Vitrine PLG: exibe todos os hubs e módulos na Sidebar; itens fora do plano atual aparecem com cadeado + selo
  const visibleHubs = useMemo(() => STRATEGIC_HUBS, []);

  const isItemLocked = useMemo(() => {
    return (item: StrategicSubItem): boolean => {
      if (isSuperAdmin || isTrialActive || !planAccessLoaded) return false;
      if (!item.requiredFeature) return false;
      return !activePlanFeatures.includes(item.requiredFeature);
    };
  }, [isSuperAdmin, isTrialActive, planAccessLoaded, activePlanFeatures]);

  const isDashboardActive =
    location.pathname === FORNECEDOR_ROUTES.dashboard ||
    location.pathname === '/dashboard';

  const footerItems = useMemo(
    () => [
      { path: FORNECEDOR_ROUTES.academia, label: 'Academia do Licitante', icon: AcademiaIcon, requiredFeature: 'academia_licitante' },
      { path: FORNECEDOR_ROUTES.planos, label: 'Planos & Assinatura', icon: PlanosIcon },
      { path: FORNECEDOR_ROUTES.configuracoes, label: 'Configurações', icon: ConfiguracoesIcon },
      ...(isSuperAdmin
        ? [{ path: '/master-admin-vault', label: 'Painel Super Admin', icon: ViabilidadeIcon }]
        : []),
    ],
    [isSuperAdmin],
  );

  const renderSidebarContent = (collapsedView: boolean, isMobileMode: boolean) => {
    const closeIfMobile = isMobileMode ? onCloseMobile : undefined;

    return (
      <>
        <div
          className={`border-b border-white/10 py-3.5 transition-all duration-300 ${collapsedView ? 'px-2.5 flex justify-center' : 'px-4'
            }`}
        >
          <div className={`flex items-center ${collapsedView ? 'justify-center' : 'justify-between'}`}>
            <Link
              to={FORNECEDOR_ROUTES.dashboard}
              onClick={closeIfMobile}
              className={`flex items-center rounded-xl focus-visible:ring-2 focus-visible:ring-brand-orange ${collapsedView ? 'justify-center' : 'gap-2.5'
                }`}
              aria-label="EXPERTISE Licitatória — Página Inicial"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-md">
                <BrandLogo imageClassName="h-full w-full object-contain" />
              </div>
              {!collapsedView && (
                <div className="min-w-0 overflow-hidden whitespace-nowrap transition-opacity duration-300">
                  <span className="block text-sm font-black tracking-wider text-white">EXPERTISE</span>
                </div>
              )}
            </Link>

            {isMobileMode && onCloseMobile ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Fechar menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" weight="bold" />
              </button>
            ) : (
              !collapsedView && (
                <button
                  type="button"
                  onClick={togglePin}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${isPinned
                    ? 'bg-brand-orange text-white shadow-xs'
                    : 'text-slate-400 hover:text-white hover:bg-white/10'
                    }`}
                  title={isPinned ? 'Desafixar menu' : 'Fixar menu aberto'}
                  aria-label={isPinned ? 'Desafixar menu' : 'Fixar menu'}
                >
                  {isPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                </button>
              )
            )}
          </div>
        </div>

        <div
          className={`border-b border-white/10 py-3 transition-all duration-300 ${collapsedView ? 'px-2.5 flex justify-center' : 'px-4'
            }`}
        >
          <div className={`flex min-w-0 items-center ${collapsedView ? 'justify-center' : 'gap-2.5'}`}>
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-orange text-xs font-black text-white shadow-sm"
              title={collapsedView ? displayName : undefined}
            >
              {displayName.charAt(0).toUpperCase() || 'E'}
            </span>
            {!collapsedView && (
              <div className="min-w-0 overflow-hidden whitespace-nowrap transition-opacity duration-300">
                <p className="truncate text-xs font-black text-white">{displayName}</p>
                <p className="truncate text-[10px] font-bold text-brand-orange">
                  {isTrialActive
                    ? `Teste Gratuito · ${trialDaysLeft} dias`
                    : currentPlanLabel}
                </p>
              </div>
            )}
          </div>
        </div>

        <nav
          data-tour="strategic-hubs"
          aria-label={isMobileMode ? 'Navegação móvel' : 'Navegação principal'}
          className={`flex-1 overflow-y-auto overflow-x-hidden py-3 transition-all duration-300 scrollbar-thin scrollbar-thumb-white/10 ${collapsedView ? 'px-1.5' : 'px-3'
            }`}
        >
          <div className="mb-2">
            <Link
              to={FORNECEDOR_ROUTES.dashboard}
              onClick={closeIfMobile}
              title={collapsedView ? 'Página Inicial' : undefined}
              className={`group relative flex items-center ${collapsedView ? 'justify-center p-2.5' : 'px-3 py-2.5 gap-3'
                } rounded-xl font-bold transition-all duration-150 ${isDashboardActive
                  ? 'bg-brand-orange text-white shadow-md shadow-brand-orange/20'
                  : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                }`}
            >
              <PainelIcon className="h-5 w-5 shrink-0" />
              {!collapsedView && (
                <div className="min-w-0 flex-1 transition-opacity duration-300">
                  <span className="block text-xs font-black tracking-tight">Página Inicial</span>
                </div>
              )}
            </Link>
          </div>

          {!collapsedView && (
            <p className="px-3 pb-2 pt-1 text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 transition-opacity duration-300">
              Centrais Estratégicas
            </p>
          )}

          <div className="space-y-1">
            {visibleHubs.map((hub) => (
              <StrategicHubNode
                key={hub.id}
                hub={{ ...hub, items: hub.items.filter((sub) => sub.path !== FORNECEDOR_ROUTES.engenharia_obras || isEmpresaEngenharia) }}
                isCollapsed={collapsedView}
                isExpanded={Boolean(expandedHubs[hub.id])}
                isItemLocked={isItemLocked}
                onToggle={() => toggleHub(hub.id)}
                onNavigate={closeIfMobile}
              />
            ))}
          </div>

          <div className="my-2.5 border-t border-white/10" />

          <div className="space-y-1">
            {footerItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={closeIfMobile}
                  onMouseEnter={() => prefetchRoute(item.path)}
                  aria-current={active ? 'page' : undefined}
                  title={collapsedView ? item.label : undefined}
                  className={`flex items-center ${collapsedView ? 'justify-center p-2.5' : 'px-3 py-2 gap-2.5'
                    } rounded-lg text-xs font-semibold transition ${active
                      ? 'bg-brand-orange/15 text-white font-bold border-l-2 border-brand-orange'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                    }`}
                >
                  <Icon
                    className={`h-4.5 w-4.5 shrink-0 ${active ? 'text-brand-orange' : 'text-slate-400'}`}
                    weight={active ? 'fill' : 'regular'}
                  />
                  {!collapsedView && <span className="truncate transition-opacity duration-300">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        </nav>

        <div
          className={`border-t border-white/10 p-3 transition-all duration-300 ${collapsedView ? 'flex justify-center' : ''
            }`}
        >
          <button
            type="button"
            onClick={() => {
              if (closeIfMobile) closeIfMobile();
              void logout();
            }}
            title={collapsedView ? 'Encerrar sessão' : undefined}
            className={`flex items-center rounded-xl border border-red-400/20 bg-red-500/[0.06] py-2 text-xs font-bold text-red-200 transition hover:border-red-300/30 hover:bg-red-500/15 hover:text-white cursor-pointer ${collapsedView ? 'justify-center px-2.5' : 'w-full gap-2.5 px-3'
              }`}
          >
            <SignOut className="h-4.5 w-4.5 shrink-0" weight="bold" aria-hidden="true" />
            {!collapsedView && (
              <span className="overflow-hidden whitespace-nowrap transition-opacity duration-300">
                Encerrar sessão
              </span>
            )}
          </button>
        </div>
      </>
    );
  };

  return (
    <>
      <div
        className={`hidden md:block shrink-0 transition-[width] duration-[380ms] ${isPinned ? 'w-68' : 'w-16'
          }`}
        aria-hidden="true"
      />

      {/* Sidebar Desktop */}
      <aside
        data-tour="sidebar-menu"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onFocus={handleMouseEnter}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            handleMouseLeave();
          }
        }}
        aria-label="Menu Principal da Plataforma"
        style={{
          transition: 'width 380ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 380ms ease',
        }}
        className={`${isPinned ? 'md:sticky md:top-0 shrink-0' : 'fixed left-0 top-0 bottom-0'} z-40 hidden md:flex h-screen flex-col border-r border-white/10 bg-brand-dark text-white select-none ${isOpen ? 'w-68 shadow-2xl shadow-black/50' : 'w-16 shadow-md'
          }`}
      >
        {renderSidebarContent(isCollapsed, false)}
      </aside>

      {/* Drawer Mobile Unificado com animação deslizante suave */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.aside
              id="mobile-navigation"
              aria-label="Menu Principal Mobile da Plataforma"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="relative z-10 flex h-full w-[85vw] max-w-[300px] flex-col border-r border-white/10 bg-brand-dark text-white shadow-2xl select-none"
            >
              {renderSidebarContent(false, true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
