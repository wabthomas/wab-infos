'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FilePlus2, Loader2, Play } from 'lucide-react';

export function ComptaRhProposalButton({ endpoint, label = 'Proposer l’écriture' }: { endpoint: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(endpoint, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Proposition refusée.');
      if (data.entryId) {
        router.push(`/compta/ecritures/${data.entryId}`);
        router.refresh();
      } else {
        router.refresh();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Proposition refusée.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={submit} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-[11px] font-semibold text-primary hover:bg-primary/10 disabled:opacity-50">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FilePlus2 className="h-3.5 w-3.5" />}
        {busy ? 'Création…' : label}
      </button>
      {error ? <span className="max-w-[180px] text-right text-[10px] text-rose-600">{error}</span> : null}
    </div>
  );
}

export function ComptaBatchValidateButton({ batchId }: { batchId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!window.confirm('Valider ce lot de paie et son écriture ? Cette action est définitive.')) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/redaction/compta/rh/lots/${batchId}/valider`, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Validation refusée.');
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Validation refusée.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={submit} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
        {busy ? 'Validation…' : 'Valider le lot'}
      </button>
      {error ? <span className="max-w-[180px] text-right text-[10px] text-rose-600">{error}</span> : null}
    </div>
  );
}
