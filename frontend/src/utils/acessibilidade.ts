export type TamanhoFonteA11y = 'padrao' | 'grande' | 'extra';

export interface PreferenciasAcessibilidade {
  tamanhoFonte: TamanhoFonteA11y;
  altoContraste: boolean;
  reduzirMovimento: boolean;
  focoTecladoReforcado: boolean;
  espacamentoLeitura: boolean;
  sublinharLinks: boolean;
}

export interface PreferenciasOperacionais {
  margemAlvoPadrao: number;
  validadePropostaPadrao: number;
  prazoEntregaPadrao: number;
  confirmarDeclaracoesUmClique: boolean;
  fusoHorario: string;
  alertaInApp: boolean;
  alertaPushNavegador: boolean;
  alertaEmailDiario: boolean;
  alertaWhatsappUrgente: boolean;
  eventoSessao24h: boolean;
  eventoSessao1h: boolean;
  eventoCertidoesVencendo: boolean;
  eventoPrazosJuridicos: boolean;
  eventoNovosEditaisCnae: boolean;
}

const STORAGE_A11Y_KEY = 'expertise_a11y_prefs_v1';
const STORAGE_OPS_KEY = 'expertise_ops_prefs_v1';

export const PADRAO_ACESSIBILIDADE: PreferenciasAcessibilidade = {
  tamanhoFonte: 'padrao',
  altoContraste: false,
  reduzirMovimento: false,
  focoTecladoReforcado: true,
  espacamentoLeitura: false,
  sublinharLinks: false,
};

export const PADRAO_OPERACIONAL: PreferenciasOperacionais = {
  margemAlvoPadrao: 20,
  validadePropostaPadrao: 60,
  prazoEntregaPadrao: 15,
  confirmarDeclaracoesUmClique: true,
  fusoHorario: 'America/Sao_Paulo',
  alertaInApp: true,
  alertaPushNavegador: false,
  alertaEmailDiario: true,
  alertaWhatsappUrgente: true,
  eventoSessao24h: true,
  eventoSessao1h: true,
  eventoCertidoesVencendo: true,
  eventoPrazosJuridicos: true,
  eventoNovosEditaisCnae: true,
};

export function carregarPreferenciasAcessibilidade(): PreferenciasAcessibilidade {
  if (typeof window === 'undefined') return { ...PADRAO_ACESSIBILIDADE };
  try {
    const raw = localStorage.getItem(STORAGE_A11Y_KEY);
    if (!raw) return { ...PADRAO_ACESSIBILIDADE };
    const parsed = JSON.parse(raw);
    return { ...PADRAO_ACESSIBILIDADE, ...parsed };
  } catch {
    return { ...PADRAO_ACESSIBILIDADE };
  }
}

export function aplicarPreferenciasAcessibilidade(prefs: PreferenciasAcessibilidade): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const fontSizeMap: Record<TamanhoFonteA11y, string> = {
    padrao: '16px',
    grande: '18px',
    extra: '20px',
  };
  root.style.fontSize = fontSizeMap[prefs.tamanhoFonte] || '16px';

  root.classList.toggle('a11y-high-contrast', Boolean(prefs.altoContraste));
  root.classList.toggle('a11y-reduced-motion', Boolean(prefs.reduzirMovimento));
  root.classList.toggle('a11y-focus-ring', Boolean(prefs.focoTecladoReforcado));
  root.classList.toggle('a11y-readable-spacing', Boolean(prefs.espacamentoLeitura));
  root.classList.toggle('a11y-underline-links', Boolean(prefs.sublinharLinks));
}

export function salvarPreferenciasAcessibilidade(prefs: PreferenciasAcessibilidade): void {
  aplicarPreferenciasAcessibilidade(prefs);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_A11Y_KEY, JSON.stringify(prefs));
    } catch {
      // ignora erro de quota
    }
  }
}

export function inicializarAcessibilidade(): void {
  const prefs = carregarPreferenciasAcessibilidade();
  aplicarPreferenciasAcessibilidade(prefs);
}

export function carregarPreferenciasOperacionais(): PreferenciasOperacionais {
  if (typeof window === 'undefined') return { ...PADRAO_OPERACIONAL };
  try {
    const raw = localStorage.getItem(STORAGE_OPS_KEY);
    if (!raw) return { ...PADRAO_OPERACIONAL };
    const parsed = JSON.parse(raw);
    return { ...PADRAO_OPERACIONAL, ...parsed };
  } catch {
    return { ...PADRAO_OPERACIONAL };
  }
}

export function salvarPreferenciasOperacionais(prefs: PreferenciasOperacionais): void {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_OPS_KEY, JSON.stringify(prefs));
    } catch {
      // ignora erro de quota
    }
  }
}
