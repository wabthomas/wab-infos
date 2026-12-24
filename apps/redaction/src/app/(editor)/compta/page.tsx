import Link from 'next/link';
import { ArrowRight, CalendarClock, Plus, ReceiptText, Scale, ShieldCheck } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty, ComptaIconLink, ComptaMetric } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listEntries } from '@/lib/redaction/compta/entries';
import { listJournals } from '@/lib/redaction/compta/journals';
import { listTrialBalance } from '@/lib/redaction/compta/trial-balance';
import { formatComptaDate, formatComptaMonth, formatMinorUnits, journalTypeLabel, statusLabel, statusTone } from '@/lib/redaction/compta/display';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export default async function ComptaDashboardPage() {
  const { entity, fiscalYear, periods, flags, capabilities } = await getComptaContext();
  const [entries, journals, balances] = await Promise.all([
    listEntries(entity.id, { limit: 200 }).catch(() => []),
    listJournals(entity.id).catch(() => []),
    Promise.all(
      flags.authorizedCurrencies.filter(isComptaCurrency).map(async (currency) => ({
        currency,
        rows: await listTrialBalance(entity.id, currency).catch(() => []),
      })),
    ),
  ]);

  const posted = entries.filter((entry) => entry.status === 'posted');
  const drafts = entries.filter((entry) => entry.status === 'draft');
  const openPeriods = periods.filter((period) => period.status === 'open');
  const currentPeriod = periods.find((period) => period.status === 'open') ?? periods[periods.length - 1];

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Tableau de bord comptable"
      description={`${entity.name} · Exercice ${fiscalYear.code} · Devise fonctionnelle ${entity.functionalCurrency}`}
      actions={
        capabilities.comptaWrite ? (
          <Link href="/compta/ecritures/nouvelle" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground">
            <Plus className="h-3.5 w-3.5" />
            Nouvelle écriture
          </Link>
        ) : null
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ComptaMetric label="Écritures validées" value={String(posted.length)} hint="Périmètre chargé, 200 dernières" />
        <ComptaMetric label="Brouillons" value={String(drafts.length)} hint="À contrôler avant validation" />
        <ComptaMetric label="Périodes ouvertes" value={`${openPeriods.length} / ${periods.length}`} hint={`Exercice ${fiscalYear.code}`} />
        <ComptaMetric label="Journaux actifs" value={String(journals.filter((journal) => journal.isActive).length)} hint={`${journals.length} journaux configurés`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
        <ComptaCard title="Balance par devise" description="Une balance ne mélange jamais le CDF et l’USD.">
          <div className="space-y-3">
            {balances.map(({ currency, rows }) => {
              const debit = rows.reduce((total, row) => total + BigInt(row.debitMinor), BigInt(0));
              const credit = rows.reduce((total, row) => total + BigInt(row.creditMinor), BigInt(0));
              return (
                <div key={currency} className="rounded-xl border border-border p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-foreground">{currency}</p>
                    <ComptaBadge tone={debit === credit ? 'success' : 'danger'}>
                      {debit === credit ? 'Équilibrée' : 'À contrôler'}
                    </ComptaBadge>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Total débit</p>
                      <p className="mt-0.5 font-semibold tabular-nums">{formatMinorUnits(debit, currency)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Total crédit</p>
                      <p className="mt-0.5 font-semibold tabular-nums">{formatMinorUnits(credit, currency)}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4">
            <ComptaIconLink href="/compta/rapports/balance" icon={Scale} label="Ouvrir la balance générale" />
          </div>
        </ComptaCard>

        <ComptaCard title="Période en cours" description="Les écritures sont rattachées à la période de leur date.">
          {currentPeriod ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-display text-lg font-bold text-foreground">{formatComptaMonth(currentPeriod.year, currentPeriod.month)}</p>
                  <p className="text-xs text-muted-foreground">Exercice {fiscalYear.code}</p>
                </div>
                <ComptaBadge tone={statusTone(currentPeriod.status)}>{statusLabel(currentPeriod.status)}</ComptaBadge>
              </div>
              <div className="space-y-2">
                {periods.slice(0, 6).map((period) => (
                  <div key={period.id} className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2 text-xs">
                    <span className="text-muted-foreground">{formatComptaMonth(period.year, period.month)}</span>
                    <ComptaBadge tone={statusTone(period.status)}>{statusLabel(period.status)}</ComptaBadge>
                  </div>
                ))}
              </div>
              {capabilities.comptaClose ? (
                <ComptaIconLink href="/compta/periodes" icon={CalendarClock} label="Gérer les périodes" />
              ) : null}
            </div>
          ) : (
            <ComptaEmpty title="Aucune période configurée" description="Créez l’exercice et les périodes comptables avant de saisir." />
          )}
        </ComptaCard>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
        <ComptaCard
          title="Dernières écritures"
          description="Lecture seule pour les profils non comptables."
          className="min-w-0"
        >
          {entries.length === 0 ? (
            <ComptaEmpty icon={ReceiptText} title="Aucune écriture" description="Les écritures manuelles et RH apparaîtront ici." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="pb-2 pr-3 font-semibold">N°</th>
                    <th className="pb-2 pr-3 font-semibold">Date</th>
                    <th className="pb-2 pr-3 font-semibold">Libellé</th>
                    <th className="pb-2 pr-3 font-semibold">Journal</th>
                    <th className="pb-2 pr-3 font-semibold">Montant</th>
                    <th className="pb-2 font-semibold">Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.slice(0, 8).map((entry) => (
                    <tr key={entry.id} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-3 font-mono text-xs">
                        <Link href={`/compta/ecritures/${entry.id}`} className="text-primary hover:underline">
                          {entry.entryNumber}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground">{formatComptaDate(entry.entryDate)}</td>
                      <td className="max-w-[260px] truncate py-2.5 pr-3">{entry.description}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground">{entry.journalCode}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap font-semibold tabular-nums">{formatMinorUnits(entry.totalDebitMinor, entry.currency)}</td>
                      <td className="py-2.5"><ComptaBadge tone={statusTone(entry.status)}>{statusLabel(entry.status)}</ComptaBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <ComptaIconLink href="/compta/ecritures" icon={ArrowRight} label="Toutes les écritures" />
          </div>
        </ComptaCard>

        <ComptaCard title="Journaux" description="Les journaux structurent la saisie et les contrôles.">
          <div className="space-y-2">
            {journals.map((journal) => (
              <Link key={journal.id} href={`/compta/journal/${journal.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-muted/50">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{journal.label}</span>
                  <span className="block text-[11px] text-muted-foreground">{journalTypeLabel(journal.type)} · {journal.code}</span>
                </span>
                <ComptaBadge tone={journal.isActive ? 'success' : 'neutral'}>{journal.isActive ? 'Actif' : 'Inactif'}</ComptaBadge>
              </Link>
            ))}
          </div>
        </ComptaCard>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5" />
        Les écritures validées sont immuables. Toute correction passe par une contre-passation ou un ajustement justifié.
        {!flags.payrollEnabled ? <span>Intégration RH désactivée : les écritures RH ne sont pas encore générées.</span> : null}
      </div>
    </ComptaShell>
  );
}
