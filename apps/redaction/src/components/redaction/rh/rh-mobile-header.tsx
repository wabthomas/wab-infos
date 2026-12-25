'use client';

import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

/**
 * En-tête mobile propre à chaque écran RH : flèche ← à gauche, titre centré,
 * actions compactes à droite, sur le fond par défaut de l’application.
 */
export function RhMobileHeader({ title, onBack, actions }: { title: string; onBack?: () => void; actions?: ReactNode }) {
  return (
    <header className="rh-mobile-header z-40 shrink-0 border-b border-border bg-background/95 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-foreground backdrop-blur supports-[backdrop-filter]:bg-background/85 lg:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-1">
        {onBack ? <button type="button" onClick={onBack} aria-label="Retour"
          className="grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-muted active:bg-muted/80">
          <ArrowLeft className="h-6 w-6" aria-hidden="true" />
        </button> : <span aria-hidden="true" />}
        <h1 className="truncate text-center font-display text-lg font-bold">{title}</h1>
        {/* La colonne de droite garde au moins la largeur de la flèche : le titre reste centré. */}
        <div className="flex min-w-11 items-center justify-end">{actions}</div>
      </div>
    </header>
  );
}
