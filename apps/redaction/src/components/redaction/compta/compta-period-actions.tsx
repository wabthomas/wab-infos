'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarCheck, CalendarX2 } from 'lucide-react';

export function ComptaPeriodActions({ periodId, status, year, month }: { periodId: string; status: string; year: number; month: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = `${year}-${String(month).padStart(2, '0')}`;

  const call = async (action: 'close' | 'reopen') => {
    const verb = action === 'close' ? 'clôturer' : 'réouvrir';
    if (!window.confirm(`Voulez-vous ${verb} la période ${label} ?`)) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/redaction/compta/periods/${periodId}/${action}`, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Opération refusée.');
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Opération refusée.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => call(status === 'open' ? 'close' : 'reopen')}
        disabled={busy}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${
          status === 'open' ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100' : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
        }`}
      >
        {status === 'open' ? <CalendarX2 className="h-3.5 w-3.5" /> : <CalendarCheck className="h-3.5 w-3.5" />}
        {busy ? '…' : status === 'open' ? 'Clôturer' : 'Réouvrir'}
      </button>
      {error ? <span className="max-w-[180px] text-right text-[10px] text-rose-600">{error}</span> : null}
    </div>
  );
}
