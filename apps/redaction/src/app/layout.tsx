import type { Metadata, Viewport } from 'next';
import '@flaticon/flaticon-uicons/css/brands/all.css';
import '@flaticon/flaticon-uicons/css/regular/rounded.css';
import './globals.css';
import { NativeAppSetup } from '@/components/pwa/native-app-setup';
import { RedactionPwaSetup } from '@/components/pwa/redaction-pwa-setup';
import { NativeAppUpdate } from '@/components/pwa/native-app-update';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { ToastProvider } from '@/components/ui/toast';
import { getGlobalAppThemeDefaults } from '@/lib/redaction/app-theme-server';

import { RhAnnouncementPopup } from '@/components/redaction/rh/announcement-popup';

const siteDownloadsUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://wab-infos.com'
).replace(/\/$/, '');
export const metadata: Metadata = {
  title: 'Rédaction',
  description: 'Application mobile de rédaction Wab-infos',
  robots: { index: false, follow: false },
  appleWebApp: {
    capable: true,
    title: 'Wab Rédaction',
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafafa' },
    { media: '(prefers-color-scheme: dark)', color: '#09090f' },
  ],
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  /** Le layout se redimensionne avec le clavier → barre d’outils reste visible (Chrome / WebView). */
  interactiveWidget: 'resizes-content',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const themeDefaults = await getGlobalAppThemeDefaults();
  const safeDefaultTheme = themeDefaults.defaultTheme;
  const safeForceVer = themeDefaults.forceVersion;
  return (
    <html lang="fr" data-wab-theme={safeDefaultTheme} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="apple-touch-icon" href="/logo.png" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var def='${safeDefaultTheme}';var ver=${safeForceVer};var storedVer=Number(localStorage.getItem('wab-app-theme-default-ver')||'0');if(storedVer<ver){localStorage.removeItem('wab-app-theme');localStorage.removeItem('wab-app-theme-override');localStorage.setItem('wab-app-theme-default-ver',String(ver));document.documentElement.dataset.wabTheme=def;return;}var ov=localStorage.getItem('wab-app-theme-override')==='1';var t=localStorage.getItem('wab-app-theme');var ok={'wab-signature':1,'christmas':1,'navy-command':1,'crimson-carbon':1,'emerald-fintech':1,'editorial-paper':1};document.documentElement.dataset.wabTheme=(ov&&t&&ok[t])?t:def;}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full antialiased">
        <ThemeProvider serverDefaults={{ defaultTheme: themeDefaults.defaultTheme, defaultMode: themeDefaults.defaultMode, forceVersion: themeDefaults.forceVersion }}>
          <ToastProvider>
            <NativeAppSetup />
            <RedactionPwaSetup />
            <RhAnnouncementPopup />
            <NativeAppUpdate siteUrl={siteDownloadsUrl} />
            {children}
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
