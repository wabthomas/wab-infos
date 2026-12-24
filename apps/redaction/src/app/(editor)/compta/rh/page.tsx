import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, CalendarDays, FileSpreadsheet, Scale, UsersRound, WalletCards } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaCard, ComptaMetric } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import {
  getRhReconciliation,
  listPayrollBatches,
  listRhAdjustments,
  listRhOpeningBalances,
  listRhRemunerations,
  listRhWithdrawals,
} from '@/lib/redaction/compta/rh';
import { formatMinorUnits } from '@/lib/redaction/compta/display';
import { isComptaCurrency, isValidMonth, kinshasaToday } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ month?: string; currency?: string }>;

function monthRange(month: string): { from: string; to: string } {
  const [year, monthNumber] = month.split('-').map(Number);
  const from = `${month}-01`;
  const to = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  return { from, to };
}

export default async function ComptaRhPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { entity, flags, capabilities } = await getComptaContext();
  if (!capabilities.comptaPayroll) redirect('/compta');

  const today = kinshasaToday();
  const month = isValidMonth(params.month) ? params.month : today.slice(0, 7);
  const { from, to } = monthRange(month);
  const currencies = flags.authorizedCurrencies.filter(isComptaCurrency);
  const availableCurrencies = currencies.length > 0 ? currencies : [entity.functionalCurrency];

  const loadSnapshot = async (targetCurrency: typeof availableCurrencies[number]) => {
    const [remunerations, withdrawals, adjustments, openings, reconciliation] = await Promise.all([
      listRhRemunerations(month, targetCurrency).catch(() => []),
      listRhWithdrawals(from, to, targetCurrency, true).catch(() => []),
      listRhAdjustments(from, to, targetCurrency, true).catch(() => []),
      listRhOpeningBalances(targetCurrency).catch(() => []),
      getRhReconciliation(entity.id, month, targetCurrency).catch(() => []),
    ]);
    return { targetCurrency, remunerations, withdrawals, adjustments, openings, reconciliation };
  };

  let snapshot: Awaited<ReturnType<typeof loadSnapshot>>;
  if (isComptaCurrency(params.currency) && availableCurrencies.includes(params.currency)) {
    snapshot = await loadSnapshot(params.currency);
  } else {
    const snapshots = await Promise.all(availableCurrencies.map(loadSnapshot));
    snapshot =
      snapshots.find(
        (item) =>
          item.remunerations.length > 0 ||
          item.withdrawals.length > 0 ||
          item.adjustments.length > 0 ||
          item.openings.length > 0,
      ) ??
      snapshots.find((item) => item.targetCurrency === entity.functionalCurrency) ??
      snapshots[0];
  }

  const currency = snapshot.targetCurrency;
  const { remunerations, withdrawals, adjustments, openings, reconciliation } = snapshot;
  const batches = await listPayrollBatches(entity.id).catch(() => []);

  const sum = (rows: Array<{ amountMinor: string }>) => rows.reduce((total, row) => total + BigInt(row.amountMinor), BigInt(0));
  const payrollTotal = sum(remunerations.filter((row) => row.status === 'validated'));
  const withdrawalTotal = sum(withdrawals);
  const adjustmentTotal = sum(adjustments);
  const openingTotal = sum(openings);
  const openLots = batches.filter((batch) => batch.status === 'draft').length;
  const balanced = reconciliation.every((row) => row.balanced);

  const cards = [
    { href: `/compta/rh/remunerations?month=${month}&currency=${currency}`, title: 'Rémunérations', description: `${remunerations.filter((row) => row.status === 'validated').length} validée(s) en ${month}`, value: formatMinorUnits(payrollTotal, currency), icon: UsersRound },
    { href: `/compta/rh/retraits?from=${from}&to=${to}&currency=${currency}`, title: 'Retraits payés', description: `${withdrawals.length} retrait(s) sur la période`, value: formatMinorUnits(withdrawalTotal, currency), icon: WalletCards },
    { href: `/compta/rh/ajustements?from=${from}&to=${to}&currency=${currency}`, title: 'Ajustements', description: `${adjustments.length} ajustement(s) validé(s)`, value: formatMinorUnits(adjustmentTotal, currency), icon: FileSpreadsheet },
    { href: `/compta/rh/soldes-initiaux?currency=${currency}`, title: 'Soldes initiaux', description: `${openings.length} collaborateur(s)`, value: formatMinorUnits(openingTotal, currency), icon: CalendarDays },
  ];

  return (
    <ComptaShell
      capabilities={capabilities}
      title="RH & paie"
      eyebrow="Intégration comptable"
      description={`Lecture seule des données RH · ${currency} · ${month}. Créez un lot de paie ou proposez les retraits puis validez les écritures pour alimenter la comptabilité.`}
    >
      {!flags.payrollEnabled ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          L’intégration RH est désactivée. Activez <code>REDACTION_COMPTA_PAYROLL_ENABLED</code> après validation des
          correspondances comptables et du paramétrage RH.
        </div>
      ) : null}

      <ComptaCard title="Périmètre affiché" description="Chaque devise (CDF / USD) est suivie séparément selon la norme OHADA.">
        <form method="get" className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-muted-foreground">Mois
            <input type="month" name="month" defaultValue={month} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Devise
            <select name="currency" defaultValue={currency} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              {availableCurrencies.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Afficher</button>
            <div className="flex gap-1">
              {availableCurrencies.map((value) => (
                <Link
                  key={value}
                  href={`/compta/rh?month=${month}&currency=${value}`}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${value === currency ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted'}`}
                >
                  {value}
                </Link>
              ))}
            </div>
          </div>
        </form>
      </ComptaCard>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.href} href={card.href} className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/40">
              <div className="flex items-center justify-between gap-2">
                <Icon className="h-4 w-4 text-primary" />
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </div>
              <p className="mt-3 text-sm font-semibold text-foreground">{card.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{card.description}</p>
              <p className="mt-2 font-display text-lg font-bold tabular-nums">{card.value}</p>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        <ComptaCard title="Lots de paie" description="Chaque lot regroupe les rémunérations validées d’un mois et d’une devise.">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-3 text-sm">
              <ComptaMetric label="Lots en brouillon" value={String(openLots)} />
              <ComptaMetric label="Lots validés" value={String(batches.filter((batch) => batch.status === 'posted').length)} />
            </div>
            <Link href="/compta/rh/lots" className="rounded-lg border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted">Gérer les lots</Link>
          </div>
          {batches.length > 0 ? (
            <div className="mt-4 space-y-2">
              {batches.slice(0, 5).map((batch) => (
                <div key={batch.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                  <span className="font-semibold">{batch.period} · {batch.currency}</span>
                  <span className="text-muted-foreground">{batch.entryNumber ?? '—'} · {formatMinorUnits(batch.totalMinor, batch.currency)}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${batch.status === 'posted' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>{batch.status === 'posted' ? 'Validé' : 'Brouillon'}</span>
                </div>
              ))}
            </div>
          ) : null}
        </ComptaCard>

        <ComptaCard title="Rapprochement du mois" description={`Écart RH ↔ comptabilité pour ${month} en ${currency}.`}>
          <div className="space-y-2">
            {reconciliation.map((row) => (
              <div key={row.sourceType} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <span className="font-semibold">{row.label}</span>
                <span className={row.balanced ? 'text-emerald-700' : 'text-rose-700'}>{row.balanced ? 'Équilibré' : `Écart ${formatMinorUnits(row.differenceMinor, currency)}`}</span>
              </div>
            ))}
            {reconciliation.length === 0 ? <p className="text-xs text-muted-foreground">Aucune donnée de rapprochement.</p> : null}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/compta/rh/rapprochement?month=${month}&currency=${currency}`} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted"><Scale className="h-3.5 w-3.5" /> Détail du rapprochement</Link>
            <span className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${balanced ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{balanced ? 'Tout est rapproché' : 'Écarts à traiter'}</span>
          </div>
        </ComptaCard>
      </div>
    </ComptaShell>
  );
}
