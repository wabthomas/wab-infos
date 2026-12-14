'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Building2,
  ChevronRight,
  Mail,
  Megaphone,
  MessageCircle,
  PenLine,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Volume2,
  WalletCards,
} from 'lucide-react';
import { useBackLayer } from '@/lib/redaction/rh/back-navigation';
import { useEditorKeyboardInset } from '@/lib/redaction/use-editor-keyboard-inset';

export type RhSettingsTabIcon = 'building' | 'mail' | 'whatsapp' | 'saspay' | 'signature' | 'announcement' | 'voice' | 'features' | 'roles';

export interface RhSettingsTab {
  id: string;
  label: string;
  description: string;
  icon: RhSettingsTabIcon;
  content: ReactNode;
}

const icons = {
  building: Building2,
  mail: Mail,
  whatsapp: MessageCircle,
  saspay: WalletCards,
  signature: PenLine,
  announcement: Megaphone,
  voice: Volume2,
  features: SlidersHorizontal,
  roles: Users,
} as const;

export function RhSettingsTabs({ tabs }: { tabs: RhSettingsTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id ?? '');
  const [mobileOpenId, setMobileOpenId] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [viewport, setViewport] = useState({ top: '0px', height: '100dvh' });
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];
  const mobileTab = mobileOpenId ? tabs.find((tab) => tab.id === mobileOpenId) ?? null : null;
  const mobileDialogOpen = Boolean(isMobile && mobileTab);
  const { keyboardInset } = useEditorKeyboardInset(mobileDialogOpen);

  useBackLayer(mobileDialogOpen, () => {
    setMobileOpenId(null);
  });

  useEffect(() => {
    if (!mobileDialogOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileOpenId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileDialogOpen]);

  useEffect(() => {
    if (!mobileDialogOpen) return;
    const syncViewport = () => {
      const visual = window.visualViewport;
      const offsetTop = Math.max(0, visual?.offsetTop ?? 0);
      const visualBottom = visual ? visual.height + offsetTop : window.innerHeight;
      const keyboardBottom = window.innerHeight - Math.max(0, keyboardInset);
      const height = Math.max(160, Math.min(visualBottom, keyboardBottom) - offsetTop);
      setViewport({ top: `${offsetTop}px`, height: `${height}px` });
      requestAnimationFrame(() => {
        const content = contentRef.current;
        const focused = document.activeElement;
        if (!content || !(focused instanceof HTMLElement) || !content.contains(focused)) return;
        const field = focused.getBoundingClientRect();
        const bounds = content.getBoundingClientRect();
        if (field.bottom > bounds.bottom - 16) {
          content.scrollTop += field.bottom - bounds.bottom + 16;
        }
      });
    };
    syncViewport();
    const visual = window.visualViewport;
    visual?.addEventListener('resize', syncViewport);
    visual?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      visual?.removeEventListener('resize', syncViewport);
      visual?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, [mobileDialogOpen, keyboardInset]);

  function openMobileTab(id: string) {
    setActive(id);
    setMobileOpenId(id);
  }

  return (
    <div className="space-y-5">
      {/* Mobile (< md) : liste à chevrons ; chaque paramètre s'ouvre dans une fenêtre dédiée avec flèche retour */}
      <div className="md:hidden">
        <ul
          aria-label="Sections des paramètres RH"
          className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
        >
          {tabs.map((tab) => {
            const Icon = icons[tab.icon];
            return (
              <li key={tab.id}>
                <button
                  type="button"
                  onClick={() => openMobileTab(tab.id)}
                  className="flex min-h-[4.25rem] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-muted/50 active:bg-muted"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-foreground">{tab.label}</span>
                    <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{tab.description}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Mobile (< md) : fenêtre dédiée avec flèche retour */}
      {mobileDialogOpen && mobileTab && mounted && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={mobileTab.label}
          style={
            {
              '--rh-viewport-top': viewport.top,
              '--rh-viewport-height': viewport.height,
            } as CSSProperties
          }
          className="fixed inset-x-0 top-[var(--rh-viewport-top)] z-[140] flex h-[var(--rh-viewport-height)] flex-col bg-background md:hidden"
        >
          <header className="flex shrink-0 items-center gap-3 border-b border-border bg-card px-3 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] shadow-sm">
            <button
              type="button"
              onClick={() => setMobileOpenId(null)}
              aria-label="Retour aux paramètres RH"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-background text-foreground hover:bg-muted active:bg-muted"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-sm font-bold text-foreground">{mobileTab.label}</h3>
              <p className="truncate text-[11px] text-muted-foreground">{mobileTab.description}</p>
            </div>
          </header>
          <div
            ref={contentRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(3rem+env(safe-area-inset-bottom,0px))] pt-5"
          >
            {mobileTab.content}
          </div>
        </div>,
        document.body,
      )}

      {/* Desktop (>= md) : grille d'onglets + panneau en dessous */}
      <div className="hidden space-y-5 md:block">
        <div role="tablist" aria-label="Sections des paramètres RH" className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {tabs.map((tab) => {
            const Icon = icons[tab.icon];
            const selected = tab.id === current?.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`rh-settings-${tab.id}`}
                onClick={() => setActive(tab.id)}
                className={`group flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                  selected ? 'border-primary/50 bg-primary/[0.07] shadow-sm' : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary'}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{tab.label}</span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-muted-foreground">{tab.description}</span>
                </span>
              </button>
            );
          })}
        </div>
        {!isMobile && current && (
          <section role="tabpanel" id={`rh-settings-${current.id}`} aria-label={current.label} className="space-y-4">
            <div className="flex items-center gap-2 border-b pb-3">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <div>
                <h3 className="text-sm font-bold">{current.label}</h3>
                <p className="text-xs text-muted-foreground">{current.description}</p>
              </div>
            </div>
            {current.content}
          </section>
        )}
      </div>
    </div>
  );
}
