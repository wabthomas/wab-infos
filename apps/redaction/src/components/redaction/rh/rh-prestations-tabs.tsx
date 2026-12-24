'use client';

/**
 * Prestations admin (révision 5) : sur mobile, trois onglets « À valider » | « Relevés » | « YouTube »
 * au lieu de trois sections empilées. Sur ordinateur, les sections restent empilées comme avant.
 * Le lien `#performances-youtube` (accès rapide, « Vérifier la contribution ») ouvre l’onglet YouTube.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { CalendarDays, ClipboardCheck, Video } from 'lucide-react';
import { RhSegmentedTabs } from './rh-mobile-kit';

type PrestationsTab = 'review' | 'records' | 'youtube';
export const RH_QUEUE_COUNT_EVENT = 'rh-queue-count';

export function RhPrestationsTabs({ review, records, youtube }: { review: ReactNode; records: ReactNode; youtube?: ReactNode }) {
  const [tab, setTab] = useState<PrestationsTab>('review');
  const [pending, setPending] = useState<number | null>(null);

  useEffect(() => {
    const fromHash = () => { if (youtube && window.location.hash === '#performances-youtube') setTab('youtube'); };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    const onCount = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string; count: number | null }>).detail;
      if (detail?.key === 'declarations') setPending(detail.count);
    };
    window.addEventListener(RH_QUEUE_COUNT_EVENT, onCount);
    return () => { window.removeEventListener('hashchange', fromHash); window.removeEventListener(RH_QUEUE_COUNT_EVENT, onCount); };
  }, [youtube]);

  const tabs = [
    { value: 'review' as const, label: 'À valider', count: pending },
    { value: 'records' as const, label: 'Relevés' },
    ...(youtube ? [{ value: 'youtube' as const, label: 'YouTube' }] : []),
  ];
  const desktopMenu = [
    { value: 'review' as const, label: 'Déclarations à valider', shortLabel: 'À valider', icon: ClipboardCheck, count: pending },
    { value: 'records' as const, label: 'Relevés journaliers', shortLabel: 'Relevés', icon: CalendarDays },
    ...(youtube ? [{ value: 'youtube' as const, label: 'Performances YouTube', shortLabel: 'YouTube', icon: Video }] : []),
  ];
  const selectTab = (value: PrestationsTab) => {
    setTab(value);
    if (value !== 'youtube' && window.location.hash === '#performances-youtube') {
      history.replaceState(history.state, '', window.location.pathname + window.location.search);
    }
  };
  const panel = (value: PrestationsTab) => (tab === value ? '' : 'max-lg:hidden');

  return (
    <div className="space-y-4">
      <RhSegmentedTabs label="Sections des prestations" className="sticky top-0 z-20 shadow-sm lg:hidden" value={tab} onChange={selectTab} tabs={tabs} />
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-4">
        <aside className="hidden rounded-xl border border-border bg-card p-2 shadow-sm lg:block" aria-label="Menu des prestations">
          <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Sections</p>
          <nav className="space-y-1">
            {desktopMenu.map((item) => {
              const Icon = item.icon;
              const active = tab === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => selectTab(item.value)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && item.count !== null && (
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-primary/10 text-primary'
                    }`}>
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>
        <div className="min-w-0 space-y-4">
          {youtube && <div className={`${panel('youtube')} ${tab === 'youtube' ? '' : 'lg:hidden'}`}>{youtube}</div>}
          <div className={`${panel('review')} ${tab === 'review' ? '' : 'lg:hidden'}`}>{review}</div>
          <div className={`${panel('records')} ${tab === 'records' ? '' : 'lg:hidden'}`}>{records}</div>
        </div>
      </div>
    </div>
  );
}
