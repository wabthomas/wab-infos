'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Loader2 } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { deliverRhDocument } from '@/lib/redaction/rh/browser-document';
import { minorToDecimal, monthLabel } from '@/lib/redaction/rh/monthly-report';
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

const monthText = (month: string) => monthLabel(month).replace(/^./, (char) => char.toUpperCase());

function longDate(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(value));
}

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
      const file = await (await fetchRedaction(`/api/redaction/rh/mon-espace/documents/${report.id}`, { cache: 'no-store' })).blob();
      setBrowserLink(await deliverRhDocument(file, `rapport-activite-${report.month}.pdf`));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Téléchargement impossible.'); }
    finally { setBusy(null); }
  }

  const downloadButton = (report: MyReport, compact: boolean) => (
    <button type="button" disabled={!!busy} onClick={() => void download(report)}
      className={compact
        ? 'inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/30 hover:text-primary disabled:opacity-50'
        : 'inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50'}>
      {busy === report.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
      Télécharger
    </button>
  );

  const [latest, ...previous] = reports;

  return <div className="space-y-4">
    <BrowserDocumentLink url={browserLink} />
    {error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-500/25 bg-red-500/[0.07] p-3 text-sm text-red-700 dark:text-red-300"><AlertCircle className="h-4 w-4 shrink-0" />{error}</p>}

    {loading && <section className="rounded-2xl border border-border bg-card p-5">
      <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Chargement…</p>
    </section>}

    {!loading && !latest && <section className="rounded-2xl border border-dashed border-border bg-card p-6">
      <p className="text-sm text-muted-foreground">Aucun rapport d’activité disponible pour le moment.</p>
    </section>}

    {latest && <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 p-4 sm:p-5">
        <div>
          <p className="font-display text-xl font-bold tracking-tight">{monthText(latest.month)}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Remis le {longDate(latest.createdAt)} · PDF {Math.ceil(latest.size / 1024)} Ko</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" /> {latest.status === 'sent' ? 'Remis' : 'Validé'}
        </span>
      </div>
      <div className="grid grid-cols-2 divide-x divide-border/70 border-b border-border/70">
        <div className="p-4 sm:px-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Note retenue</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{latest.total !== null ? `${latest.total} / 100` : '—'}</p>
        </div>
        <div className="p-4 sm:px-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Rémunération</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{amountText(latest.amountMinor, latest.currency) ?? '—'}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <p className="text-xs leading-5 text-muted-foreground">Le PDF est identique à celui joint à l’e-mail.</p>
        {downloadButton(latest, false)}
      </div>
    </section>}

    {previous.length > 0 && <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Mois précédents</p>
      <ul className="mt-2 divide-y divide-border/70">
        {previous.map((report) => <li key={report.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{monthText(report.month)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {report.total !== null ? `Note ${report.total} / 100` : 'Note non communiquée'}
              {amountText(report.amountMinor, report.currency) ? ` · ${amountText(report.amountMinor, report.currency)}` : ''}
            </p>
          </div>
          {downloadButton(report, true)}
        </li>)}
      </ul>
    </section>}

    <p className="px-1 text-[11px] leading-5 text-muted-foreground">En cas d’erreur ou d’omission, la contestation se fait dans l’espace RH, rubrique Contestations, dans les cinq jours ouvrables suivant la remise.</p>
  </div>;
}
