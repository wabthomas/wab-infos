import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, UsersRound } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listRhRemunerations } from '@/lib/redaction/compta/rh';
import { formatComptaDate, formatMinorUnits, statusLabel, statusTone } from '@/lib/redaction/compta/display';
import { isComptaCurrency, isValidMonth, kinshasaToday } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ month?: string; currency?: string }>;

export default async function ComptaRhRemunerationsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { entity, flags, capabilities } = await getComptaContext();
  if (!capabilities.comptaPayroll) redirect('/compta');
  const month = isValidMonth(params.month) ? params.month : kinshasaToday().slice(0, 7);
  const currency = isComptaCurrency(params.currency) ? params.currency : entity.functionalCurrency;
  const rows = await listRhRemunerations(month, currency).catch(() => []);
  const validated = rows.filter((row) => row.status === 'validated');
  const total = validated.reduce((sum, row) => sum + BigInt(row.amountMinor), BigInt(0));

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Rémunérations RH"
      eyebrow="Lecture seule"
      description={`${month} · ${currency} · ${validated.length} rémunération(s) validée(s).`}
      actions={<Link href="/compta/rh" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"><ArrowLeft className="h-3.5 w-3.5" /> Vue RH</Link>}
    >
      <ComptaCard title="Filtre" description="Seules les rémunérations validées peuvent être reprises dans un lot de paie.">
        <form method="get" className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-muted-foreground">Mois
            <input type="month" name="month" defaultValue={month} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Devise
            <select name="currency" defaultValue={currency} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              {flags.authorizedCurrencies.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Afficher</button>
            <Link href="/compta/rh/lots" className="rounded-lg border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted">Créer un lot</Link>
          </div>
        </form>
      </ComptaCard>

      <ComptaCard title={`${rows.length} rémunération(s)`} description={`Total validé : ${formatMinorUnits(total, currency)}`}>
        {rows.length === 0 ? (
          <ComptaEmpty icon={UsersRound} title="Aucune rémunération" description="Modifiez le mois ou la devise." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-muted/40">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5 font-semibold">Collaborateur</th>
                  <th className="px-3 py-2.5 font-semibold">Mois</th>
                  <th className="px-3 py-2.5 font-semibold">Devise</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Montant</th>
                  <th className="px-3 py-2.5 font-semibold">Validée le</th>
                  <th className="px-3 py-2.5 font-semibold">Statut</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-border/70">
                    <td className="px-3 py-2.5 font-semibold">{row.collaboratorName}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{row.period}</td>
                    <td className="px-3 py-2.5">{row.currency}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatMinorUnits(row.amountMinor, row.currency)}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{formatComptaDate(row.validatedAt)}</td>
                    <td className="px-3 py-2.5"><ComptaBadge tone={statusTone(row.status)}>{statusLabel(row.status)}</ComptaBadge></td>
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
