import React from 'react';

export interface ExpertiseIconProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
  weight?: string;
}

const baseProps = (size: number | string = 20, className = '') => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className: `shrink-0 ${className}`.trim(),
  'aria-hidden': true as const,
});

/** Painel Executivo — grade arquitetônica assimétrica */
export const PainelIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <rect x="3" y="3" width="8" height="10" rx="2" fill="currentColor" fillOpacity="0.12" />
    <rect x="14" y="3" width="7" height="6" rx="2" />
    <rect x="14" y="12" width="7" height="9" rx="2" fill="currentColor" fillOpacity="0.12" />
    <rect x="3" y="16" width="8" height="5" rx="2" />
  </svg>
);

/** Radar de Oportunidades — bússola institucional de precisão */
export const RadarIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.08" />
    <circle cx="12" cy="12" r="4.5" />
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" />
  </svg>
);

/** Dispensa Eletrônica — janela rápida de contratação direta */
export const DispensaIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M13 3L5 13h6l-1 8 9-11h-6l0-7z" fill="currentColor" fillOpacity="0.12" />
  </svg>
);

/** PCA — planejamento anual em colunas temporais */
export const PcaIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <rect x="3" y="4" width="18" height="17" rx="2.5" fill="currentColor" fillOpacity="0.08" />
    <path d="M8 2.5v3M16 2.5v3M3 9h18" />
    <path d="M7.5 13.5h3M13.5 13.5h3M7.5 17h6" />
  </svg>
);

/** Análise de Viabilidade — quadrante geográfico e decisão */
export const ViabilidadeIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.08" />
    <polygon points="15.5,8.5 13.4,13.4 8.5,15.5 10.6,10.6" fill="currentColor" fillOpacity="0.2" />
  </svg>
);

/** Leitor de Editais — dossiê documental com lupa analítica */
export const LeitorIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M6 3h8l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="currentColor" fillOpacity="0.08" />
    <path d="M14 3v4h4" />
    <path d="M8 11h5M8 15h3" />
    <circle cx="15.5" cy="15.5" r="2.5" fill="currentColor" fillOpacity="0.16" />
    <path d="M17.5 17.5L19.5 19.5" />
  </svg>
);

/** Habilitação & Certidões — escudo de conformidade documental */
export const HabilitacaoIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6L12 3z" fill="currentColor" fillOpacity="0.12" />
    <path d="M9 12l2 2 4-4.2" />
  </svg>
);

/** Quadro de Disputas — colunas Kanban de acompanhamento */
export const QuadroDisputasIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <rect x="3" y="4" width="5" height="16" rx="1.5" fill="currentColor" fillOpacity="0.12" />
    <rect x="9.5" y="4" width="5" height="11" rx="1.5" />
    <rect x="16" y="4" width="5" height="14" rx="1.5" fill="currentColor" fillOpacity="0.12" />
  </svg>
);

/** Precificação Estratégica — calculadora financeira executiva */
export const PrecificacaoIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <rect x="4" y="3" width="16" height="18" rx="2.5" fill="currentColor" fillOpacity="0.08" />
    <rect x="7.5" y="6.5" width="9" height="3.5" rx="1" fill="currentColor" fillOpacity="0.18" />
    <path d="M8 14h2M14 14h2M8 17.5h2M14 17.5h2" />
  </svg>
);

/** Engenharia & Obras — edificação técnica e esquadro */
export const EngenhariaIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M4 20h16" />
    <path d="M6 20V6l6-3 6 3v14" fill="currentColor" fillOpacity="0.1" />
    <path d="M10 10h4M10 14h4M12 20v-3" />
  </svg>
);

/** Propostas Comerciais — documento assinado oficial */
export const PropostaIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M6 3h9l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="currentColor" fillOpacity="0.08" />
    <path d="M15 3v4h4M8 11h7M8 15h5" />
    <path d="M13 18.5l2-2 2.5 2.5" />
  </svg>
);

/** Sala de Disputa — martelo institucional de pregão */
export const SalaDisputaIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M14.5 4.5l5 5-3.5 3.5-5-5 3.5-3.5z" fill="currentColor" fillOpacity="0.16" />
    <path d="M12.5 11.5L5 19" />
    <path d="M4 20h9" />
  </svg>
);

/** Impugnação & Jurídico — balança clássica da legalidade */
export const ImpugnacaoIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M12 3v17M7 20h10M5 7h14" />
    <path d="M5 7l-2.5 6h5L5 7zM19 7l-2.5 6h5L19 7z" fill="currentColor" fillOpacity="0.14" />
  </svg>
);

/** Radar de Nulidades — prisma de auditoria preventiva */
export const NulidadesIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M12 3L3.5 19h17L12 3z" fill="currentColor" fillOpacity="0.1" />
    <path d="M12 9.5v4.5" />
    <circle cx="12" cy="16.5" r="0.8" fill="currentColor" />
  </svg>
);

/** Recursos & Contrarrazões — peça formal numerada */
export const RecursosIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <rect x="4" y="3" width="16" height="18" rx="2" fill="currentColor" fillOpacity="0.08" />
    <path d="M8 8h8M8 12h8M8 16h5" />
  </svg>
);

/** Histórico & Auditoria de Concorrentes — gráfico comparativo */
export const ConcorrentesIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <circle cx="9" cy="8.5" r="3" fill="currentColor" fillOpacity="0.14" />
    <path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
    <circle cx="16.5" cy="9.5" r="2.2" />
    <path d="M16.5 14.5c2.2 0 4 1.4 4 4.5" />
  </svg>
);

/** Prazos & Alertas — relógio de prazo fatal */
export const PrazosIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.08" />
    <path d="M12 7v5l3.5 2" />
  </svg>
);

/** Catálogo CATMAT/CATSER — etiqueta de especificação */
export const CatalogoIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M4 11V5a1 1 0 0 1 1-1h6l9 9-6 6-10-8z" fill="currentColor" fillOpacity="0.12" />
    <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" />
  </svg>
);

/** Garantias & Cauções — cofre de proteção contratual */
export const GarantiasIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <rect x="4" y="10" width="16" height="11" rx="2.5" fill="currentColor" fillOpacity="0.12" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    <circle cx="12" cy="15.5" r="1.2" fill="currentColor" />
  </svg>
);

/** Gestão Contratual — contrato vigente com selo */
export const ContratosIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <rect x="4" y="3" width="13" height="18" rx="2" fill="currentColor" fillOpacity="0.08" />
    <path d="M8 8h5M8 12h5M8 16h3" />
    <circle cx="17" cy="16" r="3" fill="currentColor" fillOpacity="0.18" />
  </svg>
);

/** Notas Fiscais e Impostos — comprovante fiscal estruturado */
export const FiscalIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3z" fill="currentColor" fillOpacity="0.08" />
    <path d="M8.5 8h7M8.5 12h7M8.5 16h4" />
  </svg>
);

/** Registro de Preços (SRP) — ata registrada */
export const SrpIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <rect x="4" y="4" width="16" height="16" rx="2.5" fill="currentColor" fillOpacity="0.08" />
    <path d="M8 9h8M8 13h5M15 16l1.5 1.5L19 15" />
  </svg>
);

/** Relatórios e Resultados — barras de desempenho executivo */
export const RelatoriosIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M4 20h16" />
    <rect x="5.5" y="12" width="3" height="8" rx="1" fill="currentColor" fillOpacity="0.14" />
    <rect x="10.5" y="8" width="3" height="12" rx="1" fill="currentColor" fillOpacity="0.2" />
    <rect x="15.5" y="4" width="3" height="16" rx="1" fill="currentColor" fillOpacity="0.14" />
  </svg>
);

/** Academia do Licitante — capelo institucional */
export const AcademiaIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <polygon points="12,4 2,9 12,14 22,9" fill="currentColor" fillOpacity="0.14" />
    <path d="M6 11.5v4.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5" />
    <path d="M22 9v6" />
  </svg>
);

/** Minha Empresa — sede corporativa */
export const EmpresaIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M4 20h16" />
    <rect x="5" y="4" width="10" height="16" rx="1.5" fill="currentColor" fillOpacity="0.1" />
    <path d="M15 10h4v10" />
    <path d="M8.5 8h3M8.5 12h3M8.5 16h3" />
  </svg>
);

/** Configurações — ajustes de precisão */
export const ConfiguracoesIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <path d="M4 7h16M4 17h16" />
    <circle cx="9" cy="7" r="2.2" fill="currentColor" fillOpacity="0.18" />
    <circle cx="15" cy="17" r="2.2" fill="currentColor" fillOpacity="0.18" />
  </svg>
);

/** Planos & Assinatura — cartão corporativo */
export const PlanosIcon: React.FC<ExpertiseIconProps> = ({ size = 20, className, ...rest }) => (
  <svg {...baseProps(size, className)} {...rest}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" fill="currentColor" fillOpacity="0.1" />
    <path d="M3 10h18M7 15h4" />
  </svg>
);
