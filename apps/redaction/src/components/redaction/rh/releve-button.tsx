'use client';

import { useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { deliverRhDocument } from '@/lib/redaction/rh/browser-document';
import { monthName } from '@/lib/redaction/rh/statement';

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function ReleveButton({
  collaboratorId,
  personLabel,
  className,
}: {
  collaboratorId: string;
  personLabel?: string | null;
  className?: string;
}) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const month = currentMonth();

  async function download() {
    setDownloading(true);
    setError('');
    try {
      const params = new URLSearchParams({ collaboratorId, period: 'month', value: month, currency: 'CDF' });
      const response = await fetchRedaction(`/api/redaction/rh/releves/pdf?${params}`, { cache: 'no-store' });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'Relevé indisponible.');
      }
      const blob = await response.blob();
      await deliverRhDocument(blob, `releve-${month}-cdf.pdf`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Relevé indisponible.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={downloading}
        onClick={() => void download()}
        title={personLabel ? `Relevé de ${monthName(month)} · ${personLabel}` : `Relevé de ${monthName(month)}`}
        className={className ?? 'inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-3.5 py-2 text-xs font-bold text-white/90 hover:border-white/45 disabled:opacity-50'}
      >
        {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <FileText className="h-3.5 w-3.5" aria-hidden="true" />}
        Relevé de {monthName(month)}
      </button>
      {error ? <span className="text-[11px] text-rose-200">{error}</span> : null}
    </span>
  );
}
