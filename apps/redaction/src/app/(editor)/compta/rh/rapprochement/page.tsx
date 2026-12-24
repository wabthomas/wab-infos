import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, Scale } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { getRhReconciliation } from '@/lib/redaction/compta/rh';
import { formatMinorUnits } from '@/lib/redaction/compta/display';
import { isComptaCurrency, isValidMonth, kinshasaToday } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ month?: string; currency?: string }>;

export default async function ComptaRhReconciliationPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { entity, flags, capabilities } = await getComptaContext();
  if (!capabilities.comptaPayroll) redirect('/compta');
  const month = isValidMonth(params.month) ? params.month : kinshasaToday().slice(0, 7);
  const currency = isComptaCurrency(params.currency) ? params.currency : entity.functionalCurrency;
  const rows = await getRhReconciliation(entity.id, month, currency).catch(() => []);
  const allBalanced = rows.every((row) => row.balanced);
  const totalDifference = rows.reduce((sum, row) => sum + BigInt(row.differenceMinor), BigInt(0));

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Rapprochement RH / comptabilité"
      eyebrow={`${month} · ${currency}`}
      description="Compare les totaux RH validés aux écritures comptables validées ou contre-passées. Les écarts ne sont jamais masqués."
      actions={<Link href="/compta/rh" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"><ArrowLeft className="h-3.5 w-3.5" /> Vue RH</Link>}
    >
      <ComptaCard title="Périmètre" description="Le rapprochement est calculé par devise et par mois.">
        <form method="get" className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-muted-foreground">Mois
            <input type="month" name="month" defaultValue={month} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Devise
            <select name="currency" defaultValue={currency} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              {flags.authorizedCurrencies.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <div className="flex items-end"><button type="submit" className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Rapprocher</button></div>
        </form>
      </ComptaCard>

      <ComptaCard title="Synthèse" description={allBalanced ? 'Tous les périmètres sont équilibrés.' : `Écart cumulé : ${formatMinorUnits(totalDifference, currency)}`}>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-background p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Statut</p><p className={`mt-1 text-sm font-semibold ${allBalanced ? 'text-emerald-700' : 'text-rose-700'}`}>{allBalanced ? 'Rapproché' : 'À traiter'}</p></div>
          <div className="rounded-xl border border-border bg-background p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Écart cumulé</p><p className="mt-1 text-sm font-semibold tabular-nums">{formatMinorUnits(totalDifference, currency)}</p></div>
          <div className="rounded-xl border border-border bg-background p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Écritures RH</p><p className="mt-1 text-sm font-semibold">{rows.reduce((sum, row) => sum + row.comptaCount, 0)}</p></div>
        </div>
      </ComptaCard>

      <ComptaCard title="Détail par source" description="Un écart peut venir d’un lot non validé, d’un retrait non proposé ou d’une écriture manuelle.">
        {rows.length === 0 ? (
          <ComptaEmpty icon={Scale} title="Aucune donnée" description="Le rapprochement n’a pas pu être calculé." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-muted/40">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5 font-semibold">Source</th>
                  <th className="px-3 py-2.5 text-right font-semibold">RH</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Compta</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Écart</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Enreg. RH</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Écritures</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Non repris</th>
                  <th className="px-3 py-2.5 font-semibold">Statut</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.sourceType} className="border-t border-border/70">
                    <td className="px-3 py-2.5 font-semibold">{row.label}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatMinorUnits(row.rhTotalMinor, currency)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatMinorUnits(row.comptaTotalMinor, currency)}</td>
                    <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${row.balanced ? 'text-emerald-700' : 'text-rose-700'}`}>{formatMinorUnits(row.differenceMinor, currency)}</td>
                    <td className="px-3 py-2.5 text-right">{row.rhCount}</td>
                    <td className="px-3 py-2.5 text-right">{row.comptaCount}</td>
                    <td className="px-3 py-2.5 text-right">{row.unpostedCount}</td>
                    <td className="px-3 py-2.5"><ComptaBadge tone={row.balanced ? 'success' : 'danger'}>{row.balanced ? 'Équilibré' : 'Écart'}</ComptaBadge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ComptaCard>
    </ComptaShell>
  );
}
