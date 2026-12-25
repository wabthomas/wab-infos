export const APP_THEME_STORAGE_KEY = 'wab-app-theme';
export const APP_THEME_OVERRIDE_STORAGE_KEY = 'wab-app-theme-override';
export const APP_THEME_DEFAULT_VERSION_STORAGE_KEY = 'wab-app-theme-default-ver';
export const APP_THEME_EVENT = 'wab-app-theme-change';

export type AppThemeMode = 'light' | 'dark' | 'system';

export function isAppThemeMode(value: unknown): value is AppThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export type AppThemeId =
  | 'wab-signature'
  | 'christmas'
  | 'navy-command'
  | 'crimson-carbon'
  | 'emerald-fintech'
  | 'editorial-paper';

export interface AppThemePreviewPalette {
  bg: string;
  card: string;
  primary: string;
  secondary: string;
  muted: string;
  border: string;
  text: string;
  statusColor: string;
  heroGradient: string;
}

export interface AppThemeDefinition {
  id: AppThemeId;
  name: string;
  subtitle: string;
  badge: string;
  light: AppThemePreviewPalette;
  dark: AppThemePreviewPalette;
}

export const DEFAULT_APP_THEME: AppThemeId = 'wab-signature';

export const APP_THEMES: readonly AppThemeDefinition[] = [
  {
    id: 'wab-signature',
    name: 'WAB Signature',
    subtitle: 'Carmin officiel, bleu nuit & verre studio lumineux',
    badge: 'Par défaut',
    light: {
      bg: '#fbf7f8',
      card: '#ffffff',
      primary: '#c41e3a',
      secondary: '#1d3557',
      muted: '#f3eaec',
      border: '#ebd8dc',
      text: '#111827',
      statusColor: '#fbf7f8',
      heroGradient: 'linear-gradient(135deg, #c41e3a 0%, #8f1636 48%, #1d3557 100%)',
    },
    dark: {
      bg: '#08070d',
      card: '#12101a',
      primary: '#e63946',
      secondary: '#3b82f6',
      muted: '#1c1826',
      border: '#2b2438',
      text: '#f4f4f5',
      statusColor: '#0e0b18',
      heroGradient: 'linear-gradient(135deg, #b91c3b 0%, #5b1433 50%, #10254a 100%)',
    },
  },
  {
    id: 'christmas',
    name: 'Noël & Fêtes',
    subtitle: 'Sapin émeraude, rouge festif & or hivernal',
    badge: 'Festif',
    light: {
      bg: '#f3faf6',
      card: '#ffffff',
      primary: '#b91c1c',
      secondary: '#15803d',
      muted: '#e2f2e7',
      border: '#cbe4d3',
      text: '#0f2419',
      statusColor: '#f3faf6',
      heroGradient: 'linear-gradient(135deg, #b91c1c 0%, #991b1b 38%, #14532d 76%, #ca8a04 100%)',
    },
    dark: {
      bg: '#05100a',
      card: '#0b1d14',
      primary: '#ef4444',
      secondary: '#22c55e',
      muted: '#122b1e',
      border: '#1d412d',
      text: '#ecfdf5',
      statusColor: '#071a10',
      heroGradient: 'linear-gradient(135deg, #991b1b 0%, #14532d 58%, #a16207 100%)',
    },
  },
  {
    id: 'navy-command',
    name: 'Bleu Nuit Tech',
    subtitle: 'Dégradé cobalt atmosphérique façon IA & cockpit',
    badge: 'Tech IA',
    light: {
      bg: '#eef5ff',
      card: '#ffffff',
      primary: '#1d4ed8',
      secondary: '#0284c7',
      muted: '#dfeafb',
      border: '#cbdcf4',
      text: '#0f172a',
      statusColor: '#e6f0ff',
      heroGradient: 'linear-gradient(135deg, #0284c7 0%, #1d4ed8 52%, #0b1638 100%)',
    },
    dark: {
      bg: '#040a18',
      card: '#0b1428',
      primary: '#38bdf8',
      secondary: '#3b82f6',
      muted: '#13203d',
      border: '#1d2f54',
      text: '#f1f5f9',
      statusColor: '#071a3f',
      heroGradient: 'linear-gradient(135deg, #0369a1 0%, #1d4ed8 50%, #070f28 100%)',
    },
  },
  {
    id: 'crimson-carbon',
    name: 'Carbone & Carmin',
    subtitle: 'Noir OLED architectural, néon rose & bordeaux',
    badge: 'OLED',
    light: {
      bg: '#f4f3f6',
      card: '#ffffff',
      primary: '#9e172e',
      secondary: '#6d28d9',
      muted: '#e8e5ed',
      border: '#d6d1de',
      text: '#09090b',
      statusColor: '#f4f3f6',
      heroGradient: 'linear-gradient(135deg, #9e172e 0%, #6b133d 52%, #18181b 100%)',
    },
    dark: {
      bg: '#030306',
      card: '#0b0b10',
      primary: '#f43f5e',
      secondary: '#a855f7',
      muted: '#15151f',
      border: '#252534',
      text: '#fafafa',
      statusColor: '#08050d',
      heroGradient: 'linear-gradient(135deg, #be123c 0%, #581c87 55%, #09090f 100%)',
    },
  },
  {
    id: 'emerald-fintech',
    name: 'Émeraude Finance',
    subtitle: 'Aurora émeraude, cyan profond & trésorerie',
    badge: 'Fintech',
    light: {
      bg: '#eef8f5',
      card: '#ffffff',
      primary: '#0f766e',
      secondary: '#0369a1',
      muted: '#dcf0ea',
      border: '#c5e2d9',
      text: '#0f1f1c',
      statusColor: '#e7f6f1',
      heroGradient: 'linear-gradient(135deg, #0d9488 0%, #0f766e 50%, #0f3443 100%)',
    },
    dark: {
      bg: '#040e0c',
      card: '#091916',
      primary: '#10b981',
      secondary: '#06b6d4',
      muted: '#102721',
      border: '#193b32',
      text: '#ecfdf5',
      statusColor: '#061d18',
      heroGradient: 'linear-gradient(135deg, #059669 0%, #0f766e 50%, #082026 100%)',
    },
  },
  {
    id: 'editorial-paper',
    name: 'Papier Éditorial',
    subtitle: 'Ivoire chaud, ambre doux & rouge presse',
    badge: 'Presse',
    light: {
      bg: '#f8f4eb',
      card: '#fffdf8',
      primary: '#b91c1c',
      secondary: '#b45309',
      muted: '#eee6d8',
      border: '#e2d7c5',
      text: '#1c1917',
      statusColor: '#f8f4eb',
      heroGradient: 'linear-gradient(135deg, #b91c1c 0%, #92400e 52%, #292524 100%)',
    },
    dark: {
      bg: '#100d0a',
      card: '#1a1511',
      primary: '#ef4444',
      secondary: '#f59e0b',
      muted: '#261f19',
      border: '#362d24',
      text: '#f5f5f4',
      statusColor: '#16110d',
      heroGradient: 'linear-gradient(135deg, #b91c1c 0%, #78350f 52%, #1c1917 100%)',
    },
  },
] as const;

const VALID_THEME_IDS = new Set<string>(APP_THEMES.map((item) => item.id));

export function isAppThemeId(value: unknown): value is AppThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value);
}

export function getAppThemeDefinition(id: unknown): AppThemeDefinition {
  return APP_THEMES.find((item) => item.id === id) ?? APP_THEMES[0];
}
