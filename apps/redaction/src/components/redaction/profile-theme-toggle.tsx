'use client';

import { useState } from 'react';
import { ChevronDown, Palette } from 'lucide-react';
import { WhatsAppAppearancePicker, useAppTheme } from '@/components/redaction/app-theme-picker';

export function ProfileThemeToggle({ canManageGlobalDefault = false }: { canManageGlobalDefault?: boolean }) {
  const [open, setOpen] = useState(false);
  const { activeDefinition, mounted } = useAppTheme();

  return (
    <section aria-label="Apparence et thème" className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-muted/60 active:bg-muted"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violet-500/10 text-violet-700 dark:text-violet-300">
          <Palette className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-foreground">
            Apparence et thème
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {mounted ? `Thème actif : ${activeDefinition.name}` : 'Mode clair, sombre et thèmes visuels WAB'}
          </span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-muted-foreground/70 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="border-t border-border/70 px-4 py-4">
          <WhatsAppAppearancePicker compact canManageGlobalDefault={canManageGlobalDefault} />
        </div>
      )}
    </section>
  );
}
