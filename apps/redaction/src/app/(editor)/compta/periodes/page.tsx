import { CalendarClock, LockKeyhole } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard } from '@/components/redaction/compta/compta-ui';
import { ComptaPeriodActions } from '@/components/redaction/compta/compta-period-actions';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { formatComptaMonth, statusLabel, statusTone } from '@/lib/redaction/compta/display';

export const dynamic = 'force-dynamic';

export default async function ComptaPeriodsPage() {
  const { fiscalYear, periods, capabilities } = await getComptaContext();
  const open = periods.filter((period) => period.status === 'open').length;
  const closed = periods.filter((period) => period.status === 'closed').length;

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Périodes comptables"
      eyebrow={`Exercice ${fiscalYear.code}`}
      description={`${open} période(s) ouverte(s), ${closed} clôturée(s). La clôture empêche toute nouvelle écriture dans la période.`}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Exercice</p><p className="mt-1 font-display text-lg font-bold">{fiscalYear.code}</p></div>
        <div className="rounded-xl border border-border bg-card p-4"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Ouvertes</p><p className="mt-1 font-display text-lg font-bold text-emerald-700">{open}</p></div>
        <div className="rounded-xl border border-border bg-card p-4"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Clôturées</p><p className="mt-1 font-display text-lg font-bold">{closed}</p></div>
      </div>

      <ComptaCard title="Calendrier de l’exercice" description="Les brouillons doivent être validés ou supprimés avant la clôture.">
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2.5 font-semibold">Période</th>
                <th className="px-4 py-2.5 font-semibold">Exercice</th>
                <th className="px-4 py-2.5 font-semibold">État</th>
                {capabilities.comptaClose ? <th className="px-4 py-2.5 text-right font-semibold">Action</th> : null}
              </tr>
            </thead>
            <tbody>
              {periods.map((period) => (
                <tr key={period.id} className="border-t border-border/70">
                  <td className="px-4 py-3 font-semibold">{formatComptaMonth(period.year, period.month)}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{fiscalYear.code}</td>
                  <td className="px-4 py-3"><ComptaBadge tone={statusTone(period.status)}>{statusLabel(period.status)}</ComptaBadge></td>
                  {capabilities.comptaClose ? (
                    <td className="px-4 py-3 text-right">
                      <ComptaPeriodActions periodId={period.id} status={period.status} year={period.year} month={period.month} />
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ComptaCard>

      <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
        <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          La clôture est journalisée. La réouverture est possible mais doit rester exceptionnelle et motivée ; elle est elle aussi
          tracée dans le journal d’audit.
        </span>
        <CalendarClock className="ml-auto h-3.5 w-3.5 shrink-0" />
      </div>
    </ComptaShell>
  );
}
