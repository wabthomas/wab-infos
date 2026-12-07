'use client';

import { useEffect, useState } from 'react';
import { Download, FileCheck2, Loader2 } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { deliverRhDocument } from '@/lib/redaction/rh/browser-document';
import { minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, type MonthlyReportStatus } from '@/lib/redaction/rh/monthly-report';
import { BrowserDocumentLink } from './browser-document-link';
import { useRhNotice } from './use-rh-notice';

interface MyReport {
  id: string;
  month: string;
  title: string;
  size: number;
  createdAt: string;
  total: number | null;
  amountMinor: string | null;
  currency: 'CDF' | 'USD' | null;
  status: string | null;
}

const amountText = (minor: string | null, currency: string | null) => minor !== null && currency
  ? `${minorToDecimal(minor).replace('.', ',')} ${currency}`
  : null;

export function MyReports() {
  const [browserLink, setBrowserLink] = useState<string | null>(null);
  const [reports, setReports] = useState<MyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useRhNotice('error');

  useEffect(() => {
    const controller = new AbortController();
    fetchRedaction('/api/redaction/rh/mon-espace/rapports', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); const data = await response.json(); setReports(data.reports ?? []); })
      .catch(() => { if (!controller.signal.aborted) setError('Impossible de charger vos rapports d’activité.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [setError]);

  async function download(report: MyReport) {
    setBusy(report.id); setError('');
    try {
      setBrowserLink(await deliverRhDocument(await (await fetchRedaction(`/api/redaction/rh/mon-espace/documents/${report.id}`, { cache: 'no-store' })).blob(), `rapport-activite-${report.month}.pdf`));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Téléchargement impossible.'); }
    finally { setBusy(null); }
  }

  return <section className="space-y-3 rounded-xl border border-border bg-card p-5">
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/[0.07] text-primary"><FileCheck2 className="h-5 w-5" /></span>
      <div><h2 className="font-semibold">Rapports d’activité</h2>
        <p className="text-xs text-muted-foreground">Vos rapports mensuels validés par la Direction, dans la version qui vous a été remise.</p></div>
    </div>
    <BrowserDocumentLink url={browserLink} />
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {loading ? <p className="text-sm">Chargement…</p> : !error && reports.length === 0 ? <p className="text-sm text-muted-foreground">Aucun rapport d’activité disponible pour le moment.</p> : null}
    {reports.map((report) => <article key={report.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm">
      <div className="min-w-0">
        <p className="font-semibold">{monthLabel(report.month).replace(/^./, (char) => char.toUpperCase())}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {report.status && report.status in MONTHLY_REPORT_STATUS_LABELS ? MONTHLY_REPORT_STATUS_LABELS[report.status as MonthlyReportStatus] : 'Validé'}
          {report.total !== null ? ` · note ${report.total} / 100` : ''}
          {amountText(report.amountMinor, report.currency) ? ` · ${amountText(report.amountMinor, report.currency)}` : ''}
          {` · PDF · ${Math.ceil(report.size / 1024)} Ko`}
        </p>
      </div>
      <button type="button" disabled={!!busy} onClick={() => void download(report)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline">
        {busy === report.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Télécharger
      </button>
    </article>)}
    {reports.length === 120 && <p className="text-xs text-muted-foreground">Les 120 rapports les plus récents sont affichés.</p>}
  </section>;
}
