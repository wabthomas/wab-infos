'use client';

import { useEffect, type ReactNode } from 'react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';
import {
  APP_THEME_EVENT,
  APP_THEME_STORAGE_KEY,
  DEFAULT_APP_THEME,
  getAppThemeDefinition,
  isAppThemeId,
} from '@/lib/redaction/app-themes';

export function syncThemeColorMeta(themeId: string): void {
  if (typeof document === 'undefined') return;
  const def = getAppThemeDefinition(themeId);
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  metas.forEach((meta) => {
    const media = meta.getAttribute('media') || '';
    if (media.includes('dark')) meta.setAttribute('content', def.dark.statusColor);
    else if (media.includes('light')) meta.setAttribute('content', def.light.statusColor);
    else {
      const isDark = document.documentElement.classList.contains('dark');
      meta.setAttribute('content', isDark ? def.dark.statusColor : def.light.statusColor);
    }
  });
  const bridge = (window as unknown as { AndroidBridge?: { requestStatusBarSync?: () => void } }).AndroidBridge;
  try {
    bridge?.requestStatusBarSync?.();
  } catch {}
}

function AppThemeSynchronizer() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const sync = () => {
      try {
        const stored = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
        const id = isAppThemeId(stored) ? stored : DEFAULT_APP_THEME;
        document.documentElement.dataset.wabTheme = id;
        syncThemeColorMeta(id);
      } catch {
        document.documentElement.dataset.wabTheme = DEFAULT_APP_THEME;
        syncThemeColorMeta(DEFAULT_APP_THEME);
      }
    };
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener(APP_THEME_EVENT, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(APP_THEME_EVENT, sync);
    };
  }, [resolvedTheme]);

  return null;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      <AppThemeSynchronizer />
      {children}
    </NextThemesProvider>
  );
}
