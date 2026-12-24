'use client';

import { useState, type ReactNode } from 'react';
import { FileCheck2, FileSpreadsheet, Sparkles } from 'lucide-react';
import { RhSegmentedTabs } from './rh-mobile-kit';

type RapportsTab = 'monthly' | 'exports' | 'sheets';

export function RhRapportsTabs({
  monthly,
  exportsPanel,
  sheets,
}: {
  monthly?: ReactNode;
  exportsPanel: ReactNode;
  sheets: ReactNode;
}) {
  const [tab, setTab] = useState<RapportsTab>(monthly ? 'monthly' : 'exports');

  const mobileTabs = [
    ...(monthly ? [{ value: 'monthly' as const, label: 'Rapports IA' }] : []),
    { value: 'exports' as const, label: 'Exports' },
    { value: 'sheets' as const, label: 'Fiches' },
  ];

  const desktopMenu = [
    ...(monthly ? [{ value: 'monthly' as const, label: 'Rapports mensuels IA', icon: Sparkles }] : []),
    { value: 'exports' as const, label: 'Exports CSV / PDF', icon: FileSpreadsheet },
    { value: 'sheets' as const, label: 'Fiches individuelles', icon: FileCheck2 },
  ];

  return (
    <div className="space-y-4">
      <RhSegmentedTabs
        label="Sections des rapports"
        className="sticky top-0 z-20 shadow-sm lg:hidden"
        value={tab}
        onChange={setTab}
        tabs={mobileTabs}
      />
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-4">
        <aside className="hidden rounded-xl border border-border bg-card p-2 shadow-sm lg:block" aria-label="Menu des rapports">
          <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Rapports</p>
          <nav className="space-y-1">
            {desktopMenu.map((item) => {
              const Icon = item.icon;
              const active = tab === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setTab(item.value)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>
        <div className="min-w-0 space-y-4">
          {monthly && <div className={tab === 'monthly' ? '' : 'hidden'}>{monthly}</div>}
          <div className={tab === 'exports' ? '' : 'hidden'}>{exportsPanel}</div>
          <div className={tab === 'sheets' ? '' : 'hidden'}>{sheets}</div>
        </div>
      </div>
    </div>
  );
}
