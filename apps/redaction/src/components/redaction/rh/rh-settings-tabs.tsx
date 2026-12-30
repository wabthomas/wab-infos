'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { FlaticonWhatsAppIcon } from '@/components/ui/flaticon-social';
import {
  ArrowLeft,
  ArrowLeftRight,
  Building2,
  ChevronDown,
  ChevronRight,
  Coins,
  CreditCard,
  FileSpreadsheet,
  GitBranch,
  Mail,
  Megaphone,
  MessageCircle,
  Palette,
  PenLine,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Users,
  Volume2,
  WalletCards,
} from 'lucide-react';
import { useBackLayer } from '@/lib/redaction/rh/back-navigation';
import { useEditorKeyboardInset } from '@/lib/redaction/use-editor-keyboard-inset';

export type RhSettingsTabIcon =
  | 'building'
  | 'mail'
  | 'whatsapp'
  | 'saspay'
  | 'signature'
  | 'announcement'
  | 'voice'
  | 'features'
  | 'roles'
  | 'routing'
  | 'pawapay'
  | 'maishapay'
  | 'cryptomus'
  | 'kotanipay'
  | 'ledger'
  | 'mobile_money'
  | 'palette';

export interface RhSettingsSubTab {
  id: string;
  label: string;
  description: string;
  icon: RhSettingsTabIcon;
  badge?: string;
  content: ReactNode;
}

export interface RhSettingsTab {
  id: string;
  label: string;
  description: string;
  icon: RhSettingsTabIcon;
  content?: ReactNode;
  children?: RhSettingsSubTab[];
}

const icons = {
  building: Building2,
  mail: Mail,
  whatsapp: FlaticonWhatsAppIcon,
  saspay: WalletCards,
  signature: PenLine,
  announcement: Megaphone,
  voice: Volume2,
  features: SlidersHorizontal,
  roles: Users,
  routing: GitBranch,
  pawapay: Smartphone,
  maishapay: CreditCard,
  cryptomus: Coins,
  kotanipay: ArrowLeftRight,
  ledger: FileSpreadsheet,
  mobile_money: Coins,
  palette: Palette,
} as const;

interface SettingsNavContextValue {
  activeId: string;
  selectTab: (id: string) => void;
}

const RhSettingsNavContext = createContext<SettingsNavContextValue | null>(null);

export function useRhSettingsNav() {
  return useContext(RhSettingsNavContext);
}

interface FlatSettingsEntry {
  id: string;
  label: string;
  description: string;
  icon: RhSettingsTabIcon;
  content: ReactNode;
  parentId?: string;
  parentLabel?: string;
}

function flattenTabs(tabs: RhSettingsTab[]): FlatSettingsEntry[] {
  const entries: FlatSettingsEntry[] = [];
  for (const tab of tabs) {
    if (tab.children && tab.children.length > 0) {
      for (const child of tab.children) {
        entries.push({
          ...child,
          parentId: tab.id,
          parentLabel: tab.label,
        });
      }
    } else if (tab.content !== undefined) {
      entries.push({
        id: tab.id,
        label: tab.label,
        description: tab.description,
        icon: tab.icon,
        content: tab.content,
      });
    }
  }
  return entries;
}

export function RhSettingsTabs({ tabs }: { tabs: RhSettingsTab[] }) {
  const flatEntries = useMemo(() => flattenTabs(tabs), [tabs]);
  const [active, setActive] = useState(flatEntries[0]?.id ?? '');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const tab of tabs) {
      if (tab.children && tab.children.length > 0) {
        initial[tab.id] = true;
      }
    }
    return initial;
  });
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

  const selectTab = useCallback(
    (id: string) => {
      const target = flatEntries.find((entry) => entry.id === id);
      if (!target) return;
      setActive(target.id);
      if (target.parentId) {
        setExpandedGroups((prev) => ({ ...prev, [target.parentId!]: true }));
      }
    },
    [flatEntries],
  );

  const toggleGroup = useCallback(
    (tab: RhSettingsTab) => {
      const children = tab.children ?? [];
      if (!children.length) {
        setActive(tab.id);
        return;
      }
      const isOpen = !!expandedGroups[tab.id];
      const hasActiveChild = children.some((child) => child.id === active);
      if (!isOpen) {
        setExpandedGroups((prev) => ({ ...prev, [tab.id]: true }));
        if (!hasActiveChild) {
          setActive(children[0].id);
        }
      } else {
        setExpandedGroups((prev) => ({ ...prev, [tab.id]: false }));
      }
    },
    [active, expandedGroups],
  );

  const current = flatEntries.find((entry) => entry.id === active) ?? flatEntries[0];
  const mobileEntry = mobileOpenId ? flatEntries.find((entry) => entry.id === mobileOpenId) ?? null : null;
  const mobileDialogOpen = Boolean(isMobile && mobileEntry);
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
    selectTab(id);
    setMobileOpenId(id);
  }

  const navContextValue = useMemo(
    () => ({ activeId: current?.id ?? '', selectTab }),
    [current?.id, selectTab],
  );

  const CurrentIcon = current ? icons[current.icon] : ShieldCheck;

  return (
    <RhSettingsNavContext.Provider value={navContextValue}>
      <div className="space-y-5">
        {/* Mobile (< md) : liste à chevrons + sous-menus dépliables ; chaque page s'ouvre en fenêtre dédiée */}
        <div className="md:hidden">
          <ul
            aria-label="Sections des paramètres RH"
            className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
          >
            {tabs.map((tab) => {
              const Icon = icons[tab.icon];
              if (tab.children && tab.children.length > 0) {
                const isOpen = !!expandedGroups[tab.id];
                return (
                  <li key={tab.id} className="bg-card">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setExpandedGroups((prev) => ({ ...prev, [tab.id]: !isOpen }))}
                      className="flex min-h-[4.25rem] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-muted/50"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-foreground">{tab.label}</span>
                        <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{tab.description}</span>
                      </span>
                      {isOpen ? (
                        <ChevronDown className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
                      )}
                    </button>
                    {isOpen && (
                      <ul className="divide-y divide-border/70 border-t border-border/70 bg-muted/25 pl-4">
                        {tab.children.map((child) => {
                          const ChildIcon = icons[child.icon];
                          return (
                            <li key={child.id}>
                              <button
                                type="button"
                                onClick={() => openMobileTab(child.id)}
                                className="flex min-h-[3.5rem] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/60 active:bg-muted"
                              >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-background text-primary shadow-xs">
                                  <ChildIcon className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-xs font-bold text-foreground">{child.label}</span>
                                  <span className="block truncate text-[11px] text-muted-foreground">{child.description}</span>
                                </span>
                                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              }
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
        {mobileDialogOpen && mobileEntry && mounted && createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={mobileEntry.label}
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
                {mobileEntry.parentLabel && (
                  <p className="truncate text-[10px] font-semibold text-primary">{mobileEntry.parentLabel}</p>
                )}
                <h3 className="truncate text-sm font-bold text-foreground">{mobileEntry.label}</h3>
                <p className="truncate text-[11px] text-muted-foreground">{mobileEntry.description}</p>
              </div>
            </header>
            <div
              ref={contentRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(3rem+env(safe-area-inset-bottom,0px))] pt-5"
            >
              {mobileEntry.content}
            </div>
          </div>,
          document.body,
        )}

        {/* Desktop (>= md) : menus & sous-menus à gauche avec chevrons ouvrant la page à droite */}
        <div className="hidden md:grid md:grid-cols-[260px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)] md:items-start md:gap-6">
          <aside aria-label="Menu des paramètres RH" className="md:sticky md:top-4">
            <nav
              role="tablist"
              aria-orientation="vertical"
              aria-label="Sections des paramètres RH"
              className="rounded-2xl border border-border bg-card p-2.5 shadow-sm"
            >
              <ul className="space-y-1">
                {tabs.map((tab) => {
                  const Icon = icons[tab.icon];
                  const hasChildren = Boolean(tab.children && tab.children.length > 0);
                  if (hasChildren && tab.children) {
                    const isOpen = !!expandedGroups[tab.id];
                    const hasActiveChild = tab.children.some((child) => child.id === current?.id);
                    return (
                      <li key={tab.id} className="space-y-1">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => toggleGroup(tab)}
                          className={`group flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            hasActiveChild
                              ? 'bg-primary/[0.09] text-primary font-bold'
                              : 'text-foreground/85 font-semibold hover:bg-muted/60 hover:text-foreground'
                          }`}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                              hasActiveChild
                                ? 'bg-primary text-primary-foreground shadow-xs'
                                : 'bg-muted/80 text-muted-foreground group-hover:text-foreground'
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[13px]">{tab.label}</span>
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          )}
                        </button>

                        {isOpen && (
                          <ul className="ml-4 space-y-0.5 border-l border-border/80 pl-2.5">
                            {tab.children.map((child) => {
                              const ChildIcon = icons[child.icon];
                              const selected = child.id === current?.id;
                              return (
                                <li key={child.id}>
                                  <button
                                    type="button"
                                    role="tab"
                                    aria-selected={selected}
                                    aria-controls={`rh-settings-${child.id}`}
                                    onClick={() => selectTab(child.id)}
                                    className={`group flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors ${
                                      selected
                                        ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                                        : 'text-muted-foreground font-medium hover:bg-muted/60 hover:text-foreground'
                                    }`}
                                  >
                                    <ChildIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span className="min-w-0 flex-1 truncate">{child.label}</span>
                                    <ChevronRight
                                      className={`h-3.5 w-3.5 shrink-0 transition-opacity ${
                                        selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'
                                      }`}
                                      aria-hidden="true"
                                    />
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </li>
                    );
                  }

                  const selected = tab.id === current?.id;
                  return (
                    <li key={tab.id}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls={`rh-settings-${tab.id}`}
                        onClick={() => selectTab(tab.id)}
                        className={`group flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                          selected
                            ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                            : 'text-foreground/85 font-medium hover:bg-muted/60 hover:text-foreground'
                        }`}
                      >
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                            selected
                              ? 'bg-white/15 text-primary-foreground'
                              : 'bg-muted/80 text-muted-foreground group-hover:text-foreground'
                          }`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13px]">{tab.label}</span>
                        <ChevronRight
                          className={`h-4 w-4 shrink-0 transition-opacity ${
                            selected ? 'opacity-100' : 'opacity-40 group-hover:opacity-90'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </aside>

          {!isMobile && current && (
            <section
              role="tabpanel"
              id={`rh-settings-${current.id}`}
              aria-label={current.label}
              className="min-w-0 space-y-5"
            >
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 shadow-sm">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <CurrentIcon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <span>Paramètres RH</span>
                    {current.parentLabel && (
                      <>
                        <ChevronRight className="h-3 w-3" aria-hidden="true" />
                        <span className="text-primary font-semibold">{current.parentLabel}</span>
                      </>
                    )}
                    <ChevronRight className="h-3 w-3" aria-hidden="true" />
                    <span>{current.label}</span>
                  </div>
                  <h3 className="mt-0.5 text-base font-bold text-foreground">{current.label}</h3>
                  <p className="text-xs text-muted-foreground">{current.description}</p>
                </div>
              </div>
              {current.content}
            </section>
          )}
        </div>
      </div>
    </RhSettingsNavContext.Provider>
  );
}
