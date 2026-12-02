'use client';

import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

/**
 * En-tête mobile propre à chaque écran RH (révision 3, A) : flèche ← à gauche, titre centré,
 * actions compactes à droite, sur une bande de la couleur principale (décision n° 1).
 */
export function RhMobileHeader({ title, onBack, actions }: { title: string; onBack: () => void; actions?: ReactNode }) {
  return (
    <header className="rh-mobile-header z-40 shrink-0 bg-primary px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-primary-foreground shadow-sm lg:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-1">
        <button type="button" onClick={onBack} aria-label="Retour"
          className="grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-white/15 active:bg-white/25">
          <ArrowLeft className="h-6 w-6" aria-hidden="true" />
        </button>
        <h1 className="truncate text-center font-display text-lg font-bold">{title}</h1>
        {/* La colonne de droite garde au moins la largeur de la flèche : le titre reste centré. */}
        <div className="flex min-w-11 items-center justify-end">{actions}</div>
      </div>
    </header>
  );
}
