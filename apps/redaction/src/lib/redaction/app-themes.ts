export const APP_THEME_STORAGE_KEY = 'wab-app-theme';
export const APP_THEME_EVENT = 'wab-app-theme-change';

export type AppThemeId =
  | 'wab-signature'
  | 'navy-command'
  | 'crimson-carbon'
  | 'emerald-fintech'
  | 'editorial-paper';

export interface AppThemePreviewPalette {
  bg: string;
  card: string;
  primary: string;
  muted: string;
  border: string;
  text: string;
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
    subtitle: 'Charte officielle rouge carmin & studio contrasté',
    badge: 'Par défaut',
    light: { bg: '#fafafa', card: '#ffffff', primary: '#c41e3a', muted: '#f3f4f6', border: '#e5e7eb', text: '#111827' },
    dark: { bg: '#09090f', card: '#12121a', primary: '#e63946', muted: '#18181f', border: '#27272f', text: '#f4f4f5' },
  },
  {
    id: 'navy-command',
    name: 'Bleu Nuit Tech',
    subtitle: 'Bleu nuit WAB & cobalt haute lisibilité',
    badge: 'Tech',
    light: { bg: '#f4f7fb', card: '#ffffff', primary: '#1d3557', muted: '#e6edf6', border: '#d5e0ec', text: '#0f172a' },
    dark: { bg: '#070d19', card: '#0f172a', primary: '#3b82f6', muted: '#162238', border: '#1e293b', text: '#f1f5f9' },
  },
  {
    id: 'crimson-carbon',
    name: 'Carbone & Carmin',
    subtitle: 'Contraste architectural & OLED bordeaux',
    badge: 'OLED',
    light: { bg: '#f3f4f6', card: '#ffffff', primary: '#9e172e', muted: '#e5e7eb', border: '#d1d5db', text: '#09090b' },
    dark: { bg: '#030305', card: '#0c0c10', primary: '#f43f5e', muted: '#14141b', border: '#22222c', text: '#fafafa' },
  },
  {
    id: 'emerald-fintech',
    name: 'Émeraude Finance',
    subtitle: 'Inspiré Mobile Money, paie & trésorerie',
    badge: 'Fintech',
    light: { bg: '#f3f8f6', card: '#ffffff', primary: '#0f766e', muted: '#e3efeb', border: '#cfe0da', text: '#0f1f1c' },
    dark: { bg: '#06110e', card: '#0c1b17', primary: '#10b981', muted: '#132822', border: '#1c3a32', text: '#ecfdf5' },
  },
  {
    id: 'editorial-paper',
    name: 'Papier Éditorial',
    subtitle: 'Ton ivoire chaud conçu pour la lecture & rédaction',
    badge: 'Presse',
    light: { bg: '#f8f5ef', card: '#fffdf9', primary: '#b91c1c', muted: '#efe9de', border: '#e2dacd', text: '#1c1917' },
    dark: { bg: '#110f0d', card: '#1b1815', primary: '#ef4444', muted: '#26211d', border: '#332d27', text: '#f5f5f4' },
  },
] as const;

const VALID_THEME_IDS = new Set<string>(APP_THEMES.map((item) => item.id));

export function isAppThemeId(value: unknown): value is AppThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value);
}

export function getAppThemeDefinition(id: unknown): AppThemeDefinition {
  return APP_THEMES.find((item) => item.id === id) ?? APP_THEMES[0];
}
