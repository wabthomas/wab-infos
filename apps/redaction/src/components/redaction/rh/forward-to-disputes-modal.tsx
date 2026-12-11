'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Forward,
  Hash,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import {
  DISPUTE_CATEGORY_META,
  fallbackDossierNumber,
  forwardNoteText,
  type Dispute,
  type DisputeCategory,
} from '@/lib/redaction/rh/disputes';
import { RhFormModal } from './rh-form-modal';

export interface ForwardChatCandidate {
  chatMessageId: string;
  collaboratorId: string;
  collaboratorName: string;
  body: string;
  fileName?: string | null;
  createdAt: string;
}

function longDate(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function ForwardToDisputesModal({
  candidate,
  onClose,
}: {
  candidate: ForwardChatCandidate | null;
  onClose: () => void;
}) {
  const open = Boolean(candidate);
  const [dossiers, setDossiers] = useState<Dispute[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'existing' | 'new'>('new');
  const [selectedId, setSelectedId] = useState('');
  const [reopen, setReopen] = useState(true);
  const [category, setCategory] = useState<DisputeCategory>('autre');
  const [note, setNote] = useState('');
  const [doneDispute, setDoneDispute] = useState<{ dispute: Dispute; reopened: boolean; created: boolean } | null>(null);

  useEffect(() => {
    if (!candidate) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setDoneDispute(null);
    setNote('');
    setReopen(true);
    fetchRedaction(`/api/redaction/rh/contestations?${new URLSearchParams({ collaboratorId: candidate.collaboratorId })}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Chargement des dossiers impossible.');
        const list = (data.disputes ?? []) as Dispute[];
        setDossiers(list);
        const firstOpen = list.find((item) => item.status === 'open');
        const firstAny = firstOpen ?? list[0] ?? null;
        if (firstAny) {
          setMode('existing');
          setSelectedId(firstAny.id);
          setReopen(firstAny.status !== 'open');
        } else {
          setMode('new');
          setSelectedId('');
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setDossiers([]);
          setMode('new');
          setError(cause instanceof Error ? cause.message : 'Chargement des dossiers impossible.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [candidate]);

  const selectedDossier = dossiers.find((item) => item.id === selectedId) ?? null;
  const selectedClosed = selectedDossier ? selectedDossier.status !== 'open' : false;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!candidate || busy) return;
    if (mode === 'existing' && !selectedDossier) {
      setError('Sélectionnez un dossier cible ou choisissez « Nouveau dossier ».');
      return;
    }
    if (note.trim() && !forwardNoteText(note)) {
      setError('La note de traçabilité ne peut pas dépasser 500 caractères.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/contestations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'forward_chat',
          chatMessageId: candidate.chatMessageId,
          disputeId: mode === 'existing' ? selectedDossier?.id : null,
          category: mode === 'new' ? category : undefined,
          reopen: mode === 'existing' && selectedClosed ? reopen : false,
          note: note.trim() || null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Transfert impossible.');
      setDoneDispute({
        dispute: data.dispute as Dispute,
        reopened: Boolean(data.reopened),
        created: Boolean(data.created),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Transfert impossible.');
    } finally {
      setBusy(false);
    }
  }

  const previewText = [candidate?.body?.trim(), candidate?.fileName ? `Pièce jointe : ${candidate.fileName}` : '']
    .filter(Boolean)
    .join('\n');

  return (
    <RhFormModal open={open} busy={busy} onClose={onClose} width="max-w-xl">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Forward className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-foreground sm:text-base">
              Transférer vers Contestations
            </h3>
            <p className="truncate text-xs text-muted-foreground">
              {candidate?.collaboratorName || 'Collaborateur'} · traçabilité complète dans le dossier
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label="Fermer"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {doneDispute ? (
        <div className="space-y-4 p-5">
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] p-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Message transféré avec succès
            </p>
            <p className="mt-1.5 text-xs leading-5 text-foreground">
              Le message de <strong>{candidate?.collaboratorName}</strong> a été annexé au dossier{' '}
              <strong className="font-mono">
                {doneDispute.dispute.dossierNumber || fallbackDossierNumber(doneDispute.dispute.id, doneDispute.dispute.createdAt)}
              </strong>
              {doneDispute.created
                ? ' (nouveau dossier ouvert).'
                : doneDispute.reopened
                  ? ' (dossier rouvert pour poursuite du traitement).'
                  : ' (dossier mis à jour).'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-muted"
            >
              Rester dans le Chat RH
            </button>
            <Link
              href={`/rh/contestations?dossier=${encodeURIComponent(doneDispute.dispute.id)}`}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-95"
            >
              Ouvrir le dossier dans Contestations
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {error && (
              <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/[0.08] px-3 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}

            <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs">
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="font-semibold text-foreground">Message d’origine ({candidate?.collaboratorName})</span>
                {candidate?.createdAt && <time dateTime={candidate.createdAt}>{longDate(candidate.createdAt)}</time>}
              </div>
              <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-5 text-foreground">
                {previewText || 'Message sans texte'}
              </p>
            </div>

            <div role="radiogroup" aria-label="Destination du transfert" className="grid grid-cols-2 gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'existing'}
                disabled={busy || loading || dossiers.length === 0}
                onClick={() => setMode('existing')}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors disabled:opacity-50 ${
                  mode === 'existing'
                    ? 'border-primary bg-primary/[0.07] text-primary'
                    : 'border-border hover:bg-muted/40'
                }`}
              >
                <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Dossier existant ({dossiers.length})</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'new'}
                disabled={busy || loading}
                onClick={() => setMode('new')}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors disabled:opacity-50 ${
                  mode === 'new'
                    ? 'border-primary bg-primary/[0.07] text-primary'
                    : 'border-border hover:bg-muted/40'
                }`}
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Nouveau dossier</span>
              </button>
            </div>

            {loading ? (
              <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Chargement des dossiers de {candidate?.collaboratorName}…
              </div>
            ) : mode === 'existing' && dossiers.length > 0 ? (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-foreground">Choisissez le dossier cible (ouvert ou fermé)</p>
                <div role="radiogroup" aria-label="Dossiers du collaborateur" className="max-h-52 space-y-2 overflow-y-auto pr-1">
                  {dossiers.map((item) => {
                    const checked = selectedId === item.id;
                    const code = item.dossierNumber || fallbackDossierNumber(item.id, item.createdAt);
                    const isOpen = item.status === 'open';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        disabled={busy}
                        onClick={() => {
                          setSelectedId(item.id);
                          setReopen(item.status !== 'open');
                        }}
                        className={`flex w-full flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${
                          checked
                            ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/20'
                            : 'border-border bg-background hover:bg-muted/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-foreground">
                            <Hash className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                            {code}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isOpen
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {isOpen ? <FolderOpen className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                            {isOpen ? 'Ouvert' : 'Fermé'}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-primary">
                          {DISPUTE_CATEGORY_META[item.category].label} · <span className="font-normal text-muted-foreground">{longDate(item.createdAt)}</span>
                        </p>
                        <p className="line-clamp-2 text-xs text-muted-foreground">{item.message}</p>
                      </button>
                    );
                  })}
                </div>

                {selectedClosed && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3 text-xs">
                    <input
                      type="checkbox"
                      checked={reopen}
                      onChange={(event) => setReopen(event.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-semibold text-foreground">
                        <RotateCcw className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        Rouvrir ce dossier fermé pour poursuivre le suivi
                      </span>
                      <span className="mt-0.5 block text-muted-foreground">
                        Si coché, le dossier repasse à l’état « Ouvert » et le collaborateur est averti par e-mail. Sinon, le message est archivé dans le dossier fermé.
                      </span>
                    </span>
                  </label>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-foreground">Sujet du nouveau dossier</p>
                <div role="radiogroup" aria-label="Sujet du nouveau dossier" className="grid gap-2 sm:grid-cols-2">
                  {(Object.keys(DISPUTE_CATEGORY_META) as DisputeCategory[]).map((value) => {
                    const active = category === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={busy}
                        onClick={() => setCategory(value)}
                        className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                          active
                            ? 'border-primary bg-primary/[0.06] text-primary'
                            : 'border-border bg-background hover:bg-muted/40'
                        }`}
                      >
                        <span className="block text-xs font-semibold">{DISPUTE_CATEGORY_META[value].label}</span>
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">{DISPUTE_CATEGORY_META[value].description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="block text-xs font-semibold text-foreground">
              Note de traçabilité (facultative)
              <textarea
                rows={2}
                maxLength={500}
                value={note}
                disabled={busy}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Ex. : Demande reçue dans le Chat RH et rattachée au dossier pour traitement officiel."
                className="mt-1.5 block w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal outline-none focus:border-primary focus:ring-1 focus:ring-primary/30"
              />
            </label>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-card px-4 py-3 sm:px-5">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={busy || loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-95 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Forward className="h-3.5 w-3.5" aria-hidden="true" />}
              Transférer dans Contestations
            </button>
          </div>
        </form>
      )}
    </RhFormModal>
  );
}
