'use client';

/**
 * Prestations admin (révision 5) : sur mobile, trois onglets « À valider » | « Relevés » | « YouTube »
 * au lieu de trois sections empilées. Sur ordinateur, les sections restent empilées comme avant.
 * Le lien `#performances-youtube` (accès rapide, « Vérifier la contribution ») ouvre l’onglet YouTube.
 */
import { useEffect, useState, type ReactNode } from 'react';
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
  const panel = (value: PrestationsTab) => (tab === value ? '' : 'max-lg:hidden');

  return (
    <div className="space-y-5">
      <RhSegmentedTabs label="Sections des prestations" className="sticky top-0 z-20 shadow-sm lg:hidden" value={tab} onChange={(value) => {
        setTab(value);
        if (value !== 'youtube' && window.location.hash === '#performances-youtube') history.replaceState(history.state, '', window.location.pathname + window.location.search);
      }} tabs={tabs} />
      {youtube && <div className={panel('youtube')}>{youtube}</div>}
      <div className={panel('review')}>{review}</div>
      <div className={panel('records')}>{records}</div>
    </div>
  );
}
