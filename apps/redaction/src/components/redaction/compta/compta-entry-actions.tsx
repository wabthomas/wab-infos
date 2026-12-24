'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import Link from 'next/link';

export function ComptaEntryActions({
  entryId,
  entryNumber,
  status,
  canValidate,
  canReverse,
  canDelete,
}: {
  entryId: string;
  entryNumber: string;
  status: string;
  canValidate: boolean;
  canReverse: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showReverse, setShowReverse] = useState(false);
  const [reason, setReason] = useState('');

  const call = async (path: string, method: string, body?: unknown) => {
    setError(null);
    setBusy(method + path);
    try {
      const response = await fetch(path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Opération refusée.');
      return data;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Opération refusée.');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const validate = async () => {
    if (!window.confirm(`Valider définitivement l’écriture ${entryNumber} ? Cette action est irréversible.`)) return;
    const result = await call(`/api/redaction/compta/entries/${entryId}/validate`, 'POST');
    if (result) router.refresh();
  };

  const remove = async () => {
    if (!window.confirm(`Supprimer le brouillon ${entryNumber} ?`)) return;
    const result = await call(`/api/redaction/compta/entries/${entryId}`, 'DELETE');
    if (result) router.push('/compta/ecritures');
  };

  const reverse = async () => {
    if (reason.trim().length < 5) {
      setError('Indiquez un motif de contre-passation (au moins 5 caractères).');
      return;
    }
    const result = await call(`/api/redaction/compta/entries/${entryId}/reverse`, 'POST', { reason: reason.trim() });
    if (result) router.push(`/compta/ecritures/${result.id}`);
  };

  const hasAction = (status === 'draft' && (canValidate || canDelete)) || (status === 'posted' && canReverse);

  return (
    <div className="space-y-3">
      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {hasAction ? (
        <div className="flex flex-wrap items-center gap-2">
          {status === 'draft' && canValidate ? (
            <button type="button" onClick={validate} disabled={busy !== null} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busy?.includes('validate') ? 'Validation…' : 'Valider l’écriture'}
            </button>
          ) : null}
          {status === 'draft' && canDelete ? (
            <>
              <Link href={`/compta/ecritures/${entryId}/modifier`} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
                <Pencil className="h-3.5 w-3.5" />
                Modifier
              </Link>
              <button type="button" onClick={remove} disabled={busy !== null} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                <Trash2 className="h-3.5 w-3.5" />
                Supprimer
              </button>
            </>
          ) : null}
          {status === 'posted' && canReverse ? (
            <button type="button" onClick={() => setShowReverse((value) => !value)} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800">
              <RotateCcw className="h-3.5 w-3.5" />
              Contre-passer
            </button>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Aucune action disponible pour votre profil sur cette écriture.</p>
      )}

      {showReverse ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <p className="text-xs font-semibold text-amber-900">Motif de contre-passation</p>
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={500} placeholder="Ex. Erreur de compte de charge constatée lors du rapprochement." className="mt-2 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-foreground" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={reverse} disabled={busy !== null} className="rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50">
              {busy?.includes('reverse') ? 'Contre-passation…' : 'Confirmer la contre-passation'}
            </button>
            <button type="button" onClick={() => setShowReverse(false)} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-800">
              Annuler
            </button>
            <span className="text-[11px] text-amber-800">Une nouvelle écriture inverse sera créée ; l’original reste visible.</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
