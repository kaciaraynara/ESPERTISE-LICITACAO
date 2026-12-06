export type TamanhoFonteA11y = 'padrao' | 'grande' | 'extra';

export interface PreferenciasAcessibilidade {
  tamanhoFonte: TamanhoFonteA11y;
  altoContraste: boolean;
  reduzirMovimento: boolean;
  focoTecladoReforcado: boolean;
  espacamentoLeitura: boolean;
  sublinharLinks: boolean;
  vlibrasAtivo: boolean;
  leitorVozAtivo: boolean;
  atalhosEmagAtivos: boolean;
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
let atalhosRegistrados = false;

export const PADRAO_ACESSIBILIDADE: PreferenciasAcessibilidade = {
  tamanhoFonte: 'padrao',
  altoContraste: false,
  reduzirMovimento: false,
  focoTecladoReforcado: true,
  espacamentoLeitura: false,
  sublinharLinks: false,
  vlibrasAtivo: true,
  leitorVozAtivo: false,
  atalhosEmagAtivos: true,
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
  root.classList.toggle('a11y-vlibras-hidden', !prefs.vlibrasAtivo);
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

export function lerTextoEmVozAlta(texto?: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    const selecao = window.getSelection?.()?.toString()?.trim();
    const conteudo = (texto || selecao || document.querySelector('main')?.textContent || document.body?.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1800);
    if (!conteudo) return false;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(conteudo);
    utterance.lang = 'pt-BR';
    utterance.rate = 1.0;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function pararLeituraVoz(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignora
    }
  }
}

export function inicializarAcessibilidade(): void {
  const prefs = carregarPreferenciasAcessibilidade();
  aplicarPreferenciasAcessibilidade(prefs);

  if (typeof window !== 'undefined' && !atalhosRegistrados) {
    atalhosRegistrados = true;
    window.addEventListener('keydown', (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const atual = carregarPreferenciasAcessibilidade();
      if (!atual.atalhosEmagAtivos) return;

      if (e.key === '1') {
        e.preventDefault();
        const main = (document.getElementById('main-content') || document.querySelector('main')) as HTMLElement | null;
        if (main) {
          main.setAttribute('tabindex', '-1');
          main.focus();
          main.scrollIntoView({ behavior: atual.reduzirMovimento ? 'auto' : 'smooth' });
        }
      } else if (e.key === '2') {
        e.preventDefault();
        const nav = (document.querySelector('aside nav a, aside a, nav a')) as HTMLElement | null;
        nav?.focus();
      } else if (e.key === '3') {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: atual.reduzirMovimento ? 'auto' : 'smooth' });
      } else if (e.key === '4') {
        e.preventDefault();
        salvarPreferenciasAcessibilidade({ ...atual, altoContraste: !atual.altoContraste });
      }
    });
  }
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
