'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';
import {
  APP_THEME_DEFAULT_VERSION_STORAGE_KEY,
  APP_THEME_EVENT,
  APP_THEME_OVERRIDE_STORAGE_KEY,
  APP_THEME_STORAGE_KEY,
  DEFAULT_APP_THEME,
  getAppThemeDefinition,
  isAppThemeId,
  type AppThemeId,
  type AppThemeMode,
} from '@/lib/redaction/app-themes';

export interface ClientAppThemeDefaults {
  defaultTheme: AppThemeId;
  defaultMode: AppThemeMode;
  forceVersion: number;
}

const DEFAULT_CLIENT_DEFAULTS: ClientAppThemeDefaults = {
  defaultTheme: DEFAULT_APP_THEME,
  defaultMode: 'light',
  forceVersion: 1,
};

const GlobalAppThemeDefaultsContext = createContext<ClientAppThemeDefaults>(DEFAULT_CLIENT_DEFAULTS);

export function useGlobalAppThemeDefaults(): ClientAppThemeDefaults {
  return useContext(GlobalAppThemeDefaultsContext);
}

export function syncThemeColorMeta(themeId: string): void {
  if (typeof document === 'undefined') return;
  const def = getAppThemeDefinition(themeId);
  const isDark = document.documentElement.classList.contains('dark');
  const activeColor = isDark ? def.dark.statusColor : def.light.statusColor;
  document.documentElement.dataset.wabStatusColor = activeColor;

  let metas = document.querySelectorAll('meta[name="theme-color"]');
  if (metas.length === 0 && document.head) {
    const created = document.createElement('meta');
    created.setAttribute('name', 'theme-color');
    document.head.appendChild(created);
    metas = document.querySelectorAll('meta[name="theme-color"]');
  }
  metas.forEach((meta) => {
    const media = meta.getAttribute('media') || '';
    if (media.includes('dark')) meta.setAttribute('content', def.dark.statusColor);
    else if (media.includes('light')) meta.setAttribute('content', def.light.statusColor);
    else meta.setAttribute('content', activeColor);
  });

  const bridge = (
    window as unknown as {
      AndroidBridge?: {
        requestStatusBarSync?: () => void;
        setStatusBarColor?: (colorHex: string) => void;
      };
    }
  ).AndroidBridge;
  try {
    bridge?.setStatusBarColor?.(activeColor);
    bridge?.requestStatusBarSync?.();
  } catch {}
}

function AppThemeSynchronizer({ serverDefaults }: { serverDefaults: ClientAppThemeDefaults }) {
  const { resolvedTheme, setTheme } = useTheme();

  useEffect(() => {
    const sync = () => {
      try {
        const storedVer = Number(window.localStorage.getItem(APP_THEME_DEFAULT_VERSION_STORAGE_KEY) || '0');
        let id: AppThemeId = serverDefaults.defaultTheme;

        if (storedVer < serverDefaults.forceVersion) {
          window.localStorage.removeItem(APP_THEME_STORAGE_KEY);
          window.localStorage.removeItem(APP_THEME_OVERRIDE_STORAGE_KEY);
          window.localStorage.setItem(
            APP_THEME_DEFAULT_VERSION_STORAGE_KEY,
            String(serverDefaults.forceVersion),
          );
          if (serverDefaults.defaultMode) {
            setTheme(serverDefaults.defaultMode);
          }
          window.dispatchEvent(new CustomEvent(APP_THEME_EVENT, { detail: id }));
        } else {
          const hasOverride = window.localStorage.getItem(APP_THEME_OVERRIDE_STORAGE_KEY) === '1';
          const stored = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
          id = hasOverride && isAppThemeId(stored) ? stored : serverDefaults.defaultTheme;
        }

        document.documentElement.dataset.wabTheme = id;
        syncThemeColorMeta(id);
      } catch {
        document.documentElement.dataset.wabTheme = serverDefaults.defaultTheme;
        syncThemeColorMeta(serverDefaults.defaultTheme);
      }
    };
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener(APP_THEME_EVENT, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(APP_THEME_EVENT, sync);
    };
  }, [resolvedTheme, serverDefaults.defaultMode, serverDefaults.defaultTheme, serverDefaults.forceVersion, setTheme]);

  return null;
}

export function ThemeProvider({
  children,
  serverDefaults = DEFAULT_CLIENT_DEFAULTS,
}: {
  children: ReactNode;
  serverDefaults?: ClientAppThemeDefaults;
}) {
  return (
    <GlobalAppThemeDefaultsContext.Provider value={serverDefaults}>
      <NextThemesProvider
        attribute="class"
        defaultTheme={serverDefaults.defaultMode}
        enableSystem
        disableTransitionOnChange
      >
        <AppThemeSynchronizer serverDefaults={serverDefaults} />
        {children}
      </NextThemesProvider>
    </GlobalAppThemeDefaultsContext.Provider>
  );
}
