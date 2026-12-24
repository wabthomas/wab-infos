'use client';

import { Suspense, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { shouldShowAdsClient } from '@/lib/ads/should-show-ads';
import { useAdsenseConfig } from '@/components/ads/adsense-config-context';
import { markAdsenseScriptLoaded } from '@/lib/adsense-loader';
import { StickyMobileAd } from '@/components/ads/adsense';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav';
import { SiteOptInPrompts } from '@/components/opt-in/site-opt-in-prompts';
import { PwaInstallBanner } from '@/components/pwa/pwa-install-banner';
import { PlayStoreBanner } from '@/components/pwa/play-store-banner';
import { useSiteChrome } from '@/components/providers/site-chrome-context';
import { WhatsAppChannelPopup } from '@/components/social/whatsapp-channel-popup';
import { getWhatsAppChannelHref } from '@wab-infos/shared';

const AUTH_ONLY_PREFIXES: string[] = [];

export function SiteLayout({ children, pathname }: { children: React.ReactNode; pathname: string }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { client } = useAdsenseConfig();
  const { chrome } = useSiteChrome();
  const [adsEnabled, setAdsEnabled] = useState(true);

  useEffect(() => {
    setAdsEnabled(shouldShowAdsClient() && chrome.adsGloballyEnabled);
  }, [chrome.adsGloballyEnabled]);

  return (
    <>
      {client && adsEnabled ? (
        <Script
          id="adsense-script"
          async
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`}
          crossOrigin="anonymous"
          strategy="afterInteractive"
          onLoad={markAdsenseScriptLoaded}
          onReady={markAdsenseScriptLoaded}
        />
      ) : null}
      <Header menuOpen={menuOpen} onMenuOpenChange={setMenuOpen} />
      <main
        key={pathname}
        className="wab-page-fade-in flex-1 pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0"
      >
        {children}
      </main>
      <Footer />
      {chrome.mobileBottomNavEnabled ? (
        <Suspense fallback={null}>
          <MobileBottomNav onOpenMenu={() => setMenuOpen((open) => !open)} menuOpen={menuOpen} />
        </Suspense>
      ) : null}
      <StickyMobileAd />
      <SiteOptInPrompts />
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { chrome, socialLinks } = useSiteChrome();
  const isAuthPage = AUTH_ONLY_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  const isHomePage = pathname === '/';
  const showWhatsAppPopup = chrome.articleUi.whatsappChannelPopupEnabled !== false;

  return (
    <>
      {isHomePage ? (
        <PwaInstallBanner variant="site" display="fab" showAfterMs={3000} />
      ) : null}
      <PlayStoreBanner />
      {isAuthPage ? (
        <main key={pathname} className="wab-page-fade-in min-h-screen">
          {children}
        </main>
      ) : (
        <SiteLayout pathname={pathname}>{children}</SiteLayout>
      )}
      {showWhatsAppPopup ? (
        <WhatsAppChannelPopup
          enabled
          href={getWhatsAppChannelHref({ socialLinks })}
          delayMs={(chrome.articleUi.whatsappChannelPopupDelaySec || 60) * 1000}
        />
      ) : null}
    </>
  );
}
