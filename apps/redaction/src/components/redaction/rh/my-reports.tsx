'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileText, Loader2 } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { deliverRhDocument } from '@/lib/redaction/rh/browser-document';
import { RH_GRADIENT_HERO } from '@/lib/redaction/rh/brand';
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

  const latest = reports[0] ?? null;

  return <div className="space-y-4">
    <section className={`relative overflow-hidden rounded-2xl ${RH_GRADIENT_HERO} p-5 text-white shadow-sm sm:p-6`}>
      <div aria-hidden className="pointer-events-none absolute -right-12 -top-24 h-56 w-56 rounded-full border border-white/10 bg-white/5" />
      <div aria-hidden className="pointer-events-none absolute -right-6 top-16 h-32 w-32 rounded-full border border-white/[0.07]" />
      <div className="relative">
        <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-white/70">
          <FileText className="h-4 w-4" aria-hidden="true" /> Suivi mensuel
        </p>
        <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight">Mes rapports d’activité<span className="text-rose-300">.</span></h2>
        <p className="mt-1.5 max-w-md text-xs leading-5 text-white/75">Les rapports validés par la Direction, dans la version qui vous a été remise. Le PDF joint à l’e-mail est identique à celui-ci.</p>
      </div>
    </section>

    <BrowserDocumentLink url={browserLink} />
    {error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-500/25 bg-red-500/[0.07] p-3 text-sm text-red-700 dark:text-red-300"><AlertCircle className="h-4 w-4 shrink-0" />{error}</p>}

    {latest && <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Dernier rapport</p>
          <p className="mt-1 font-display text-lg font-bold">{monthLabel(latest.month).replace(/^./, (char) => char.toUpperCase())}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Remis le {longDate(latest.createdAt)}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" /> Validé
        </span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-border bg-muted/25 px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Note retenue</p>
          <p className="mt-0.5 font-display text-xl font-bold tabular-nums">{latest.total !== null ? `${latest.total} / 100` : '—'}</p>
        </div>
        <div className="rounded-xl border border-border bg-muted/25 px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Rémunération</p>
          <p className="mt-0.5 font-display text-xl font-bold tabular-nums">{amountText(latest.amountMinor, latest.currency) ?? '—'}</p>
        </div>
      </div>
    </section>}

    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Historique</p>
      {loading ? <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Chargement…</p>
        : reports.length === 0 ? <p className="mt-3 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Aucun rapport d’activité disponible pour le moment. Vous serez notifié dès qu’un rapport sera validé.</p>
        : <ul className="mt-2 divide-y divide-border/70">
          {reports.map((report) => <li key={report.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{monthLabel(report.month).replace(/^./, (char) => char.toUpperCase())}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {report.total !== null ? `Note ${report.total} / 100` : 'Note non communiquée'}
                {amountText(report.amountMinor, report.currency) ? ` · ${amountText(report.amountMinor, report.currency)}` : ''}
                {` · PDF ${Math.ceil(report.size / 1024)} Ko`}
              </p>
            </div>
            <button type="button" disabled={!!busy} onClick={() => void download(report)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/[0.06] px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:bg-primary/10 disabled:opacity-50">
              {busy === report.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Télécharger
            </button>
          </li>)}
        </ul>}
      {reports.length === 120 && <p className="mt-2 text-xs text-muted-foreground">Les 120 rapports les plus récents sont affichés.</p>}
    </section>

    <p className="px-1 text-[11px] leading-5 text-muted-foreground">Une erreur ou une omission ? Vous pouvez formuler une contestation depuis votre espace RH, rubrique Contestations, dans un délai de cinq jours ouvrables suivant la remise du rapport.</p>
  </div>;
}
