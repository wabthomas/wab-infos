'use client';

/**
 * Éléments mobiles communs de la Gestion RH (révision 5) : pastilles de filtre, onglets segmentés,
 * carte de demande, panneau de décision et bouton d’action fixé en bas. Réutilisés par Congés,
 * Prestations, puis Retraits et Présence. L’affichage ordinateur des écrans existants n’en dépend pas.
 */
import { useState, type ReactNode } from 'react';
import { ChevronRight, Loader2, Plus, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { rhScreenInfo } from '@/lib/redaction/rh/rh-screens';
import { RhFormModal } from '@/components/redaction/rh/rh-form-modal';
import { redactionPublicPath } from '@/lib/redaction/public-path';
import type { StatusTone } from '@/lib/redaction/rh/queues';

export interface ChipOption<T extends string> { value: T; label: string; count?: number | null }

/** Pastilles horizontales défilantes (remplacent les listes déroulantes de filtre sur mobile). */
export function RhFilterChips<T extends string>({ options, value, onChange, label, className = '' }: {
  options: ReadonlyArray<ChipOption<T>>; value: T; onChange: (value: T) => void; label: string; className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] ${className}`}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button key={option.value} type="button" role="radio" aria-checked={active} onClick={() => onChange(option.value)}
            className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors ${active
              ? 'border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/20'
              : 'border-border bg-card text-muted-foreground hover:text-foreground'}`}>
            {option.label}
            {typeof option.count === 'number' && <span className={`rounded-full px-1.5 text-[10px] font-bold tabular-nums ${active ? 'bg-white/25' : 'bg-muted'}`}>{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Onglets segmentés (mobile) ; le compteur s’affiche en pastille rouge s’il est positif. */
export function RhSegmentedTabs<T extends string>({ tabs, value, onChange, label, className = '' }: {
  tabs: ReadonlyArray<ChipOption<T>>; value: T; onChange: (value: T) => void; label: string; className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={`grid gap-1 rounded-2xl bg-muted p-1 ${className}`} style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button key={tab.value} type="button" role="tab" aria-selected={active} onClick={() => onChange(tab.value)}
            className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-[13px] font-semibold transition-colors ${active ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}`}>
            <span className="truncate">{tab.label}</span>
            {typeof tab.count === 'number' && tab.count > 0 && <span className="grid min-h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white tabular-nums">{tab.count > 99 ? '99+' : tab.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

const TONES: Record<StatusTone, string> = {
  amber: 'bg-amber-500/12 text-amber-800 dark:text-amber-300',
  green: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
  red: 'bg-red-500/12 text-red-800 dark:text-red-300',
  slate: 'bg-slate-500/12 text-slate-700 dark:text-slate-300',
  sky: 'bg-sky-500/12 text-sky-800 dark:text-sky-300',
};

export function RhStatusPill({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${TONES[tone]}`}>{children}</span>;
}

/** Photo de la fiche RH (si elle existe), sinon initiales. */
export function RhPersonAvatar({ collaboratorId, firstName, lastName, hasPhoto, size = 'h-11 w-11' }: {
  collaboratorId: string; firstName: string; lastName: string; hasPhoto: boolean; size?: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <span aria-hidden="true" className={`relative grid ${size} shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 text-sm font-bold uppercase text-primary`}>
      {firstName.charAt(0)}{lastName.charAt(0)}
      {hasPhoto && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={redactionPublicPath(`/api/redaction/rh/collaborateurs/${collaboratorId}/photo`)} alt="" onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-cover" />
      )}
    </span>
  );
}

/** Carte d’une demande dans une file « À traiter ». */
export function RhQueueCard({ person, title, detail, meta, status, onOpen }: {
  person: { collaboratorId: string; firstName: string; lastName: string; hasPhoto: boolean };
  title: string; detail?: string; meta?: ReactNode; status: { label: string; tone: StatusTone }; onOpen: () => void;
}) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left shadow-sm transition-colors hover:border-primary/30 active:bg-muted/60">
        <RhPersonAvatar {...person} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{person.firstName} {person.lastName}</span>
            <RhStatusPill tone={status.tone}>{status.label}</RhStatusPill>
          </span>
          <span className="mt-0.5 block truncate text-[13px] font-medium">{title}</span>
          {detail && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{detail}</span>}
          {meta}
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
      </button>
    </li>
  );
}

/** État d’une file : chargement, erreur (jamais une liste vide trompeuse), vide, ou contenu. */
export function RhQueueState({ loading, failed, empty, emptyText, onRetry, children }: {
  loading: boolean; failed: boolean; empty: boolean; emptyText: string; onRetry: () => void; children: ReactNode;
}) {
  if (loading) return <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Chargement…</p>;
  if (failed) return <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">File indisponible pour le moment. <button type="button" onClick={onRetry} className="font-semibold underline">Réessayer</button></p>;
  if (empty) return <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{emptyText}</p>;
  return <>{children}</>;
}

/** En-tête et cadre d’un panneau bas (décision, formulaire). */
export function RhSheetFrame({ eyebrow, title, onClose, busy, children, footer }: {
  eyebrow?: string; title: string; onClose: () => void; busy?: boolean; children: ReactNode; footer?: ReactNode;
}) {
  return <>
    <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
      <div className="min-w-0">
        {eyebrow && <p className="text-[11px] font-bold uppercase tracking-wide text-primary">{eyebrow}</p>}
        <h3 className="mt-0.5 font-display text-lg font-bold">{title}</h3>
      </div>
      <button type="button" onClick={onClose} disabled={busy} aria-label="Fermer" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-muted disabled:opacity-50"><X className="h-5 w-5" /></button>
    </div>
    <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-5">{children}</div>
    {footer && <div className="border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
  </>;
}

/**
 * Panneau de décision : détail, motif, grands boutons Approuver / Refuser. Le refus exige un motif
 * (contrôle repris côté serveur). Le bouton retour du téléphone ferme le panneau (RhFormModal).
 */
export function RhDecisionSheet({ open, onClose, eyebrow, title, busy, note, onNote, noteHint, approveLabel = 'Approuver', rejectLabel = 'Refuser', onApprove, onReject, error, children, secondary }: {
  open: boolean; onClose: () => void; eyebrow?: string; title: string; busy: boolean;
  note: string; onNote: (value: string) => void; noteHint?: string;
  approveLabel?: string; rejectLabel?: string; onApprove: () => void; onReject: () => void;
  error?: string; children: ReactNode; secondary?: ReactNode;
}) {
  const rejectBlocked = !note.trim();
  return (
    <RhFormModal open={open} busy={busy} onClose={onClose}>
      <RhSheetFrame eyebrow={eyebrow} title={title} onClose={onClose} busy={busy}
        footer={<div className="space-y-2">
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={busy || rejectBlocked} onClick={onReject} title={rejectBlocked ? 'Saisissez d’abord le motif du refus' : undefined}
              className="min-h-12 rounded-xl border-2 border-red-600/70 px-3 text-sm font-bold text-red-700 disabled:opacity-40 dark:text-red-300">{rejectLabel}</button>
            <button type="button" disabled={busy} onClick={onApprove}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground shadow-sm shadow-primary/30 disabled:opacity-50">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}{approveLabel}
            </button>
          </div>
          {secondary}
        </div>}>
        {children}
        <label className="block text-sm font-semibold">Motif de décision
          <textarea value={note} maxLength={500} rows={3} onChange={(event) => onNote(event.target.value)}
            className="mt-1.5 block w-full rounded-xl border border-border bg-background px-3 py-2.5 text-base font-normal" />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">{noteHint ?? 'Obligatoire en cas de refus · 500 caractères maximum.'}</span>
        </label>
        {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      </RhSheetFrame>
    </RhFormModal>
  );
}

/** Panneau bas contenant un formulaire (le formulaire porte son propre bouton d’envoi). */
export function RhFormSheet({ open, busy = false, onClose, eyebrow, title, children }: {
  open: boolean; busy?: boolean; onClose: () => void; eyebrow?: string; title: string; children: ReactNode;
}) {
  return (
    <RhFormModal open={open} busy={busy} onClose={onClose}>
      <RhSheetFrame eyebrow={eyebrow} title={title} onClose={onClose} busy={busy}>
        <div className="space-y-4 pb-[max(0.5rem,env(safe-area-inset-bottom))]">{children}</div>
      </RhSheetFrame>
    </RhFormModal>
  );
}

/** Ligne libellé / valeur dans un panneau. Une valeur absente s’affiche « Non renseigné ». */
export function RhDetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-semibold">{value === null || value === undefined || value === '' ? 'Non renseigné' : value}</span>
    </div>
  );
}

/** Bouton principal fixé en bas sur mobile (masqué sur ordinateur). Prévoir `RhStickySpacer` en fin de contenu. */
export function RhStickyAction({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  // Sur un écran qui garde la barre basse flottante (ex. Présence), le bouton se pose juste au-dessus d’elle.
  const aboveBar = rhScreenInfo(usePathname() ?? '')?.showBar ?? false;
  return (
    <div className={`fixed inset-x-0 z-30 px-4 lg:hidden ${aboveBar
      ? 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))] pb-1'
      : 'bottom-0 border-t border-border/60 bg-background/90 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur'}`}>
      <button type="button" onClick={onClick} disabled={disabled}
        className="mx-auto flex w-full max-w-lg items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-[15px] font-bold text-primary-foreground shadow-lg shadow-primary/20 disabled:opacity-45">
        <Plus className="h-5 w-5" aria-hidden="true" />{label}
      </button>
    </div>
  );
}

export function RhStickySpacer() {
  return <div aria-hidden="true" className="h-20 lg:hidden" />;
}
