'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Check, Globe, Loader2, Monitor, Moon, Palette, Sparkles, Sun } from 'lucide-react';
import { syncThemeColorMeta, useGlobalAppThemeDefaults } from '@/components/providers/theme-provider';
import { useToast } from '@/components/ui/toast';
import {
  APP_THEMES,
  APP_THEME_EVENT,
  APP_THEME_OVERRIDE_STORAGE_KEY,
  APP_THEME_STORAGE_KEY,
  DEFAULT_APP_THEME,
  getAppThemeDefinition,
  isAppThemeId,
  type AppThemeId,
  type AppThemeMode,
} from '@/lib/redaction/app-themes';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { cn } from '@/lib/utils';

const MODES = [
  { value: 'light', label: 'Clair', icon: Sun },
  { value: 'dark', label: 'Sombre', icon: Moon },
  { value: 'system', label: 'Système', icon: Monitor },
] as const;

export function applyAppTheme(id: AppThemeId, markOverride = true): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.wabTheme = id;
  try {
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, id);
    if (markOverride) {
      window.localStorage.setItem(APP_THEME_OVERRIDE_STORAGE_KEY, '1');
    }
  } catch {}
  syncThemeColorMeta(id);
  window.dispatchEvent(new CustomEvent(APP_THEME_EVENT, { detail: id }));
}

export function useAppTheme(): {
  appTheme: AppThemeId;
  setAppTheme: (id: AppThemeId) => void;
  activeDefinition: ReturnType<typeof getAppThemeDefinition>;
  mounted: boolean;
} {
  const serverDefaults = useGlobalAppThemeDefaults();
  const [appTheme, setAppThemeState] = useState<AppThemeId>(serverDefaults.defaultTheme || DEFAULT_APP_THEME);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const read = () => {
      try {
        const hasOverride = window.localStorage.getItem(APP_THEME_OVERRIDE_STORAGE_KEY) === '1';
        const fromDom = document.documentElement.dataset.wabTheme;
        const fromStorage = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
        const candidate =
          hasOverride && isAppThemeId(fromStorage)
            ? fromStorage
            : isAppThemeId(fromDom)
              ? fromDom
              : serverDefaults.defaultTheme;
        setAppThemeState(candidate);
      } catch {}
    };
    read();
    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<unknown>).detail;
      if (isAppThemeId(next)) setAppThemeState(next);
    };
    window.addEventListener(APP_THEME_EVENT, onCustom);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(APP_THEME_EVENT, onCustom);
      window.removeEventListener('storage', read);
    };
  }, [serverDefaults.defaultTheme]);

  return {
    appTheme,
    setAppTheme: (id: AppThemeId) => {
      setAppThemeState(id);
      applyAppTheme(id);
    },
    activeDefinition: getAppThemeDefinition(appTheme),
    mounted,
  };
}

export function WhatsAppAppearancePicker({
  compact = false,
  canManageGlobalDefault = false,
}: {
  compact?: boolean;
  canManageGlobalDefault?: boolean;
}) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { appTheme, setAppTheme, mounted } = useAppTheme();
  const serverDefaults = useGlobalAppThemeDefaults();
  const toast = useToast();
  const [globalTheme, setGlobalTheme] = useState<AppThemeId>(serverDefaults.defaultTheme);
  const [globalMode, setGlobalMode] = useState<AppThemeMode>(serverDefaults.defaultMode);
  const [resetOverrides, setResetOverrides] = useState(true);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const isDarkPreview = mounted && resolvedTheme === 'dark';

  useEffect(() => {
    setGlobalTheme(serverDefaults.defaultTheme);
    setGlobalMode(serverDefaults.defaultMode);
  }, [serverDefaults.defaultMode, serverDefaults.defaultTheme]);

  async function saveGlobalDefault() {
    setSavingGlobal(true);
    try {
      const selectedMode: AppThemeMode =
        theme === 'dark' || theme === 'light' || theme === 'system' ? theme : globalMode;
      const res = await fetchRedaction('/api/redaction/app-theme', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultTheme: appTheme,
          defaultMode: selectedMode,
          resetUserOverrides: resetOverrides,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        defaults?: { defaultTheme: AppThemeId; defaultMode: AppThemeMode };
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Enregistrement impossible.');
      if (data.defaults) {
        setGlobalTheme(data.defaults.defaultTheme);
        setGlobalMode(data.defaults.defaultMode);
      }
      toast.success(
        'Thème par défaut mis à jour',
        `${getAppThemeDefinition(appTheme).name} sera appliqué à toute l’équipe.`,
      );
    } catch (error) {
      toast.error('Erreur thème global', error instanceof Error ? error.message : undefined);
    } finally {
      setSavingGlobal(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex items-center gap-2">
          <Palette className="h-4 w-4 text-primary" aria-hidden="true" />
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Mode d’affichage</p>
        </div>
        {!mounted ? (
          <div className="h-12 rounded-2xl bg-muted" />
        ) : (
          <div role="radiogroup" aria-label="Mode d’affichage" className="grid grid-cols-3 gap-2 rounded-2xl bg-muted/70 p-1">
            {MODES.map(({ value, label, icon: Icon }) => {
              const active = (theme ?? 'system') === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setTheme(value)}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-bold transition-all',
                    active ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Thèmes visuels WAB</p>
          </div>
          <span className="text-[11px] font-medium text-muted-foreground">
            {APP_THEMES.length} thèmes
          </span>
        </div>

        <div className={cn('grid gap-3', compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')}>
          {APP_THEMES.map((item) => {
            const palette = isDarkPreview ? item.dark : item.light;
            const selected = appTheme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setAppTheme(item.id)}
                className={cn(
                  'group relative flex flex-col overflow-hidden rounded-2xl border p-2.5 text-left transition-all',
                  selected
                    ? 'border-primary bg-primary/[0.06] ring-2 ring-primary/25 shadow-md'
                    : 'border-border bg-card hover:border-primary/40 hover:shadow-sm',
                )}
              >
                {/* Mini aperçu interface tech avec barre de statut & carte dégradée */}
                <div
                  className="relative mb-2.5 h-28 w-full overflow-hidden rounded-xl border p-2 transition-transform duration-200 group-hover:scale-[1.01]"
                  style={{
                    backgroundColor: palette.bg,
                    backgroundImage: `radial-gradient(circle at 20% 0%, ${palette.primary}38, transparent 60%), radial-gradient(circle at 90% 10%, ${palette.secondary}30, transparent 55%)`,
                    borderColor: palette.border,
                  }}
                >
                  <div className="mb-1.5 flex items-center justify-between px-0.5 text-[7px] font-bold opacity-75" style={{ color: palette.text }}>
                    <span>9:41</span>
                    <span className="flex items-center gap-1">
                      <span className="h-1.5 w-2.5 rounded-sm" style={{ backgroundColor: palette.primary }} />
                    </span>
                  </div>
                  <div className="mb-1.5 h-7 w-full rounded-lg p-1.5 shadow-sm" style={{ backgroundImage: palette.heroGradient }}>
                    <div className="h-1.5 w-10 rounded-full bg-white/90" />
                    <div className="mt-1 h-1 w-6 rounded-full bg-white/60" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="flex-1 rounded-lg px-2 py-1" style={{ backgroundColor: palette.card, border: `1px solid ${palette.border}` }}>
                      <div className="h-1.5 w-9 rounded-full opacity-80" style={{ backgroundColor: palette.text }} />
                    </div>
                    <span className="h-4 w-6 rounded-md" style={{ backgroundColor: palette.primary }} />
                  </div>
                  {selected && (
                    <span className="absolute bottom-1.5 left-1.5 grid h-5 w-5 place-items-center rounded-full text-white shadow" style={{ backgroundColor: palette.primary }}>
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-bold text-foreground">{item.name}</span>
                  <span className="flex shrink-0 items-center gap-0.5">
                    <span className="h-2.5 w-2.5 rounded-full border border-black/10" style={{ backgroundColor: palette.primary }} />
                    <span className="h-2.5 w-2.5 rounded-full border border-black/10" style={{ backgroundColor: palette.bg }} />
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {item.subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {canManageGlobalDefault && (
        <div className="rounded-2xl border border-primary/25 bg-primary/[0.04] p-3.5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <Globe className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                Thème par défaut pour toute l’application
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Actuel global : <strong className="text-foreground">{getAppThemeDefinition(globalTheme).name}</strong> ({globalMode === 'dark' ? 'Sombre' : globalMode === 'system' ? 'Système' : 'Clair'}).
              </p>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2 text-[11px] text-muted-foreground">
            <input
              type="checkbox"
              checked={resetOverrides}
              onChange={(e) => setResetOverrides(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-border accent-primary"
            />
            <span>
              Appliquer aussi aux comptes ayant déjà choisi un thème personnalisé (recommandé lors d’un changement officiel).
            </span>
          </label>

          <button
            type="button"
            disabled={savingGlobal}
            onClick={() => void saveGlobalDefault()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-60"
          >
            {savingGlobal ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Définir « {getAppThemeDefinition(appTheme).name} » par défaut pour tous
          </button>
        </div>
      )}
    </div>
  );
}
