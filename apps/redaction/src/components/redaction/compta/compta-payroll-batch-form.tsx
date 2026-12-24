'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import type { ComptaCurrency } from '@/lib/redaction/compta/types';

export function ComptaPayrollBatchForm({
  defaultMonth,
  currencies,
  defaultCurrency,
}: {
  defaultMonth: string;
  currencies: ComptaCurrency[];
  defaultCurrency?: ComptaCurrency;
}) {
  const router = useRouter();
  const [month, setMonth] = useState(defaultMonth);
  const [currency, setCurrency] = useState<ComptaCurrency>(
    defaultCurrency && currencies.includes(defaultCurrency) ? defaultCurrency : currencies[0] ?? 'CDF',
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/redaction/compta/rh/lots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month, currency }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Création du lot refusée.');
      setMessage(`Lot créé pour ${month} (${currency}).`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Création du lot refusée.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_140px_auto] sm:items-end">
      <label className="text-xs font-semibold text-muted-foreground">Mois
        <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} required className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
      </label>
      <label className="text-xs font-semibold text-muted-foreground">Devise
        <select value={currency} onChange={(event) => setCurrency(event.target.value as ComptaCurrency)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
          {currencies.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
        {busy ? 'Création…' : 'Créer le lot'}
      </button>
      {message ? <p className="text-xs text-emerald-700 sm:col-span-3">{message}</p> : null}
      {error ? <p className="text-xs text-rose-700 sm:col-span-3">{error}</p> : null}
    </form>
  );
}
