'use client';

import { useEffect, type ReactNode } from 'react';
import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { APP_THEME_STORAGE_KEY, DEFAULT_APP_THEME, isAppThemeId } from '@/lib/redaction/app-themes';

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const sync = () => {
      try {
        const stored = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
        document.documentElement.dataset.wabTheme = isAppThemeId(stored) ? stored : DEFAULT_APP_THEME;
      } catch {
        document.documentElement.dataset.wabTheme = DEFAULT_APP_THEME;
      }
    };
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
