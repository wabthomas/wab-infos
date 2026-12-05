'use client';

import { useRhNotice } from './use-rh-notice';
import { useEffect, useMemo, useState } from 'react';
import { CalendarRange, FileDown, FileText, Loader2, Printer, Wallet } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { deliverRhDocument, inNativeRhApp } from '@/lib/redaction/rh/browser-document';
import { formatMinorUnits, type RhCurrency } from '@/lib/redaction/rh/money';
import { monthName, type StatementMovement, type StatementSnapshot, type StatementWithdrawal } from '@/lib/redaction/rh/statement';
import { RH_GRADIENT_FINANCE } from '@/lib/redaction/rh/brand';

const statusLabels: Record<string, string> = {
  pending: 'En attente',
  approved: 'Approuvée',
  rejected: 'Refusée',
  cancelled: 'Annulée',
  paid: 'Payée',
};
const methodLabels: Record<string, string> = {
  mobile_money: 'Mobile Money',
  virement: 'Virement',
  especes: 'Espèces',
  autre: 'Autre',
};

function monthsOf(year: number): string[] {
  return Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`).reverse();
}

function shortDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return `${day === 1 ? '1er' : day} ${monthName(`${year}-${String(month).padStart(2, '0')}`).split(' ')[0]} ${year}`;
}

function statusTone(status: string): string {
  if (status === 'paid') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
  if (status === 'approved') return 'bg-sky-500/10 text-sky-700 dark:text-sky-400';
  if (status === 'pending') return 'bg-amber-500/10 text-amber-700 dark:text-amber-400';
  return 'bg-muted text-muted-foreground';
}

export function StatementView({
  variant,
  collaboratorId,
  personLabel,
}: {
  variant: 'self' | 'admin';
  collaboratorId?: string;
  personLabel?: string | null;
}) {
  const today = new Date();
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [month, setMonth] = useState(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`);
  const [year, setYear] = useState(String(today.getFullYear()));
  const [currency, setCurrency] = useState<RhCurrency>('CDF');
  const [statement, setStatement] = useState<StatementSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useRhNotice('error');
  const [message, setMessage] = useRhNotice('success');

  const years = useMemo(() => {
    const current = today.getFullYear();
    return Array.from({ length: 6 }, (_, index) => String(current - index));
  }, [today]);

  const value = period === 'month' ? month : year;
  const endpoint = variant === 'self' ? '/api/redaction/rh/mon-espace/releve' : '/api/redaction/rh/releves';
  const pdfEndpoint = variant === 'self' ? '/api/redaction/rh/mon-espace/releve/pdf' : '/api/redaction/rh/releves/pdf';
  const scope = variant === 'admin' && collaboratorId ? { collaboratorId } : null;

  useEffect(() => {
    if (variant === 'admin' && !collaboratorId) {
      setStatement(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ period, value, ...(scope ?? {}) });
    fetchRedaction(`${endpoint}?${params}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.error || 'Relevé indisponible.');
        setStatement(data.statement as StatementSnapshot);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setStatement(null);
          setError(reason instanceof Error ? reason.message : 'Relevé indisponible.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [endpoint, period, value, collaboratorId, variant]);

  const total = statement?.totals.find((entry) => entry.currency === currency) ?? null;
  const movements = statement?.movements.filter((entry) => entry.currency === currency) ?? [];
  const withdrawals = statement?.withdrawals.filter((entry) => entry.currency === currency) ?? [];
  const closed = total && !total.coveredBeyond;

  function pdfUrl(): string {
    const params = new URLSearchParams({ period, value, currency, ...(scope ?? {}) });
    return `${pdfEndpoint}?${params}`;
  }

  async function download() {
    setDownloading(true);
    setError('');
    setMessage('');
    const printTab = inNativeRhApp() ? null : window.open('about:blank', '_blank');
    if (printTab) printTab.document.body.textContent = 'Préparation du relevé PDF…';
    try {
      const response = await fetchRedaction(pdfUrl(), { cache: 'no-store' });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'Relevé indisponible.');
      }
      const blob = await response.blob();
      if (printTab && !printTab.closed) {
        const url = URL.createObjectURL(blob);
        printTab.location.replace(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 300_000);
        setMessage('Relevé A4 ouvert : utilisez Imprimer dans le lecteur PDF.');
      } else {
        await deliverRhDocument(blob, `releve-${value}-${currency.toLowerCase()}.pdf`);
        setMessage('Relevé PDF téléchargé.');
      }
    } catch (reason) {
      printTab?.close();
      setError(reason instanceof Error ? reason.message : 'Relevé indisponible.');
    } finally {
      setDownloading(false);
    }
  }

  async function print() {
    setDownloading(true);
    setError('');
    setMessage('');
    const printTab = inNativeRhApp() ? null : window.open('about:blank', '_blank');
    if (printTab) printTab.document.body.textContent = 'Préparation de l’impression…';
    try {
      const response = await fetchRedaction(pdfUrl(), { cache: 'no-store' });
      if (!response.ok) throw new Error('Relevé indisponible.');
      const blob = await response.blob();
      if (printTab && !printTab.closed) {
        const url = URL.createObjectURL(blob);
        printTab.location.replace(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 300_000);
        setMessage('Relevé A4 ouvert dans le navigateur : Imprimer depuis le lecteur PDF.');
      } else {
        await deliverRhDocument(blob, `releve-${value}-${currency.toLowerCase()}.pdf`, 'print');
        setMessage('Relevé prêt à imprimer.');
      }
    } catch (reason) {
      printTab?.close();
      setError(reason instanceof Error ? reason.message : 'Impression impossible.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className={`relative overflow-hidden rounded-2xl ${RH_GRADIENT_FINANCE} p-5 text-white shadow-sm sm:p-6`}>
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-20 h-48 w-48 rounded-full border border-white/10 bg-white/5" />
        <div className="relative">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-white/70">
            <FileText className="h-4 w-4" aria-hidden="true" /> Relevé de compte
          </p>
          <h2 className="mt-1 font-display text-xl font-bold">
            {statement ? statement.label.charAt(0).toUpperCase() + statement.label.slice(1) : 'Préparation…'}
            {personLabel ? ` · ${personLabel}` : ''}
          </h2>
          <p className="mt-1 text-xs text-white/70">Document A4 avec entête, sceau et signature de l’entreprise. Tri mensuel ou annuel.</p>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Période</p>
            <div className="mt-1.5 inline-flex rounded-xl border border-border bg-background p-1">
              {(['month', 'year'] as const).map((entry) => (
                <button
                  key={entry}
                  type="button"
                  onClick={() => setPeriod(entry)}
                  aria-pressed={period === entry}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${period === entry ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {entry === 'month' ? 'Mensuel' : 'Annuel'}
                </button>
              ))}
            </div>
          </div>
          {period === 'month' ? (
            <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Mois
              <select
                value={month}
                onChange={(event) => setMonth(event.target.value)}
                className="mt-1.5 block w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal text-foreground sm:w-56"
              >
                {monthsOf(today.getFullYear()).map((entry) => (
                  <option key={entry} value={entry}>{monthName(entry)}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Année
              <select
                value={year}
                onChange={(event) => setYear(event.target.value)}
                className="mt-1.5 block w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal text-foreground sm:w-32"
              >
                {years.map((entry) => (
                  <option key={entry} value={entry}>{entry}</option>
                ))}
              </select>
            </label>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Devise</p>
            <div className="mt-1.5 inline-flex rounded-xl border border-border bg-background p-1">
              {(['CDF', 'USD'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCurrency(code)}
                  aria-pressed={currency === code}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${currency === code ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
        </div>
        {error ? <p role="alert" className="mt-3 rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p> : null}
        {message ? <p role="status" className="mt-3 text-sm text-primary">{message}</p> : null}
      </section>

      {loading ? (
        <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Chargement du relevé…</p>
      ) : statement ? (
        <>
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 font-display text-base font-bold"><Wallet className="h-4 w-4 text-primary" aria-hidden="true" /> Situation du compte</h3>
                <p className="mt-1 text-xs text-muted-foreground">Du {shortDate(statement.range.from)} au {shortDate(statement.range.to)} (exclu).</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${closed ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'}`}>
                {closed ? 'Arrêté établi' : 'Ouverture non établie'}
              </span>
            </div>
            {total ? (
              <dl className="mt-3 divide-y divide-border/70 text-sm">
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">{total.openingThroughMonth ? `Solde au 1er ${monthName(total.openingThroughMonth).split(' ')[0]}` : 'Solde d’ouverture'}</dt>
                  <dd className="font-semibold tabular-nums">{total.opening === null ? 'Non établi' : formatMinorUnits(BigInt(total.opening), currency)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">Rémunérations validées</dt>
                  <dd className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">+ {formatMinorUnits(BigInt(total.remunerationCredits), currency)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">Ajustements créditeurs</dt>
                  <dd className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">+ {formatMinorUnits(BigInt(total.adjustmentCredits), currency)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">Ajustements débiteurs</dt>
                  <dd className="font-semibold tabular-nums text-rose-700 dark:text-rose-400">− {formatMinorUnits(BigInt(total.adjustmentDebits), currency)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">Retraits payés</dt>
                  <dd className="font-semibold tabular-nums text-rose-700 dark:text-rose-400">− {formatMinorUnits(BigInt(total.withdrawnPaid), currency)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">Retraits en cours</dt>
                  <dd className="font-semibold tabular-nums text-muted-foreground">{formatMinorUnits(BigInt(total.withdrawnReserved), currency)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 pt-2.5">
                  <dt className="font-bold">Solde de clôture</dt>
                  <dd className="font-display text-lg font-bold tabular-nums">{closed && total.closing !== null ? formatMinorUnits(BigInt(total.closing), currency) : 'Non établi'}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">Aucune situation pour {currency}.</p>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h3 className="flex items-center gap-2 font-display text-base font-bold"><CalendarRange className="h-4 w-4 text-primary" aria-hidden="true" /> Mouvements ({movements.length})</h3>
            <div className="mt-3 space-y-2">
              {movements.length === 0 ? (
                <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">Aucun mouvement sur la période.</p>
              ) : (
                movements.map((movement: StatementMovement) => (
                  <article key={`${movement.kind}-${movement.reference}-${movement.date}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold">{movement.label}</p>
                      <p className="text-[11px] text-muted-foreground">{shortDate(movement.date)} · {movement.reference}</p>
                    </div>
                    <span className={`tabular-nums font-bold ${movement.direction === 'credit' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {movement.direction === 'credit' ? '+' : '−'} {formatMinorUnits(BigInt(movement.amountMinor), movement.currency)}
                    </span>
                  </article>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h3 className="flex items-center gap-2 font-display text-base font-bold"><Wallet className="h-4 w-4 text-primary" aria-hidden="true" /> Retraits ({withdrawals.length})</h3>
            <div className="mt-3 space-y-2">
              {withdrawals.length === 0 ? (
                <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">Aucun retrait sur la période.</p>
              ) : (
                withdrawals.map((withdrawal: StatementWithdrawal) => (
                  <article key={`${withdrawal.reference}-${withdrawal.date}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold">{methodLabels[withdrawal.method] ?? withdrawal.method}</p>
                      <p className="text-[11px] text-muted-foreground">{shortDate(withdrawal.date)} · {withdrawal.reference}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${statusTone(withdrawal.status)}`}>{statusLabels[withdrawal.status] ?? withdrawal.status}</span>
                      <span className="tabular-nums font-bold">{formatMinorUnits(BigInt(withdrawal.amountMinor), withdrawal.currency)}</span>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>

          <section className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void download()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground shadow-sm disabled:opacity-50"
            >
              {downloading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileDown className="h-4 w-4" aria-hidden="true" />}
              Télécharger le PDF
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() => void print()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold disabled:opacity-50"
            >
              <Printer className="h-4 w-4" aria-hidden="true" /> Imprimer
            </button>
          </section>
        </>
      ) : null}
    </div>
  );
}
