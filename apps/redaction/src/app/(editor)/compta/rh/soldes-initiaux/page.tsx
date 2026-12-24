import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { ComptaRhProposalButton } from '@/components/redaction/compta/compta-rh-actions';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listRhOpeningBalances } from '@/lib/redaction/compta/rh';
import { formatComptaDate, formatMinorUnits } from '@/lib/redaction/compta/display';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ currency?: string }>;

export default async function ComptaRhOpeningBalancesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { entity, flags, capabilities } = await getComptaContext();
  if (!capabilities.comptaPayroll) redirect('/compta');
  const currency = isComptaCurrency(params.currency) ? params.currency : entity.functionalCurrency;
  const rows = await listRhOpeningBalances(currency).catch(() => []);
  const total = rows.reduce((sum, row) => sum + BigInt(row.amountMinor), BigInt(0));

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Soldes initiaux RH"
      eyebrow="Reprise d’ouverture"
      description={`${currency} · ${rows.length} solde(s) initial(aux). La reprise est une proposition à valider, jamais une écriture automatique.`}
      actions={<Link href="/compta/rh" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"><ArrowLeft className="h-3.5 w-3.5" /> Vue RH</Link>}
    >
      <ComptaCard title="Filtre" description="La devise fonctionnelle de l’entité est proposée par défaut.">
        <form method="get" className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-muted-foreground">Devise
            <select name="currency" defaultValue={currency} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              {flags.authorizedCurrencies.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <div className="flex items-end"><button type="submit" className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Afficher</button></div>
        </form>
      </ComptaCard>

      <ComptaCard title={`${rows.length} solde(s)`} description={`Total : ${formatMinorUnits(total, currency)}`}>
        {rows.length === 0 ? (
          <ComptaEmpty icon={CalendarDays} title="Aucun solde initial" description="Aucune reprise RH n’est disponible pour cette devise." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-muted/40">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5 font-semibold">Collaborateur</th>
                  <th className="px-3 py-2.5 font-semibold">Devise</th>
                  <th className="px-3 py-2.5 font-semibold">Arrêté au</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Montant</th>
                  <th className="px-3 py-2.5 font-semibold">Créé le</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Compta</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-border/70">
                    <td className="px-3 py-2.5 font-semibold">{row.collaboratorName}</td>
                    <td className="px-3 py-2.5">{row.currency}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{row.throughMonth}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatMinorUnits(row.amountMinor, row.currency)}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{formatComptaDate(row.createdAt)}</td>
                    <td className="px-3 py-2.5 text-right">{capabilities.comptaPayroll ? <ComptaRhProposalButton endpoint={`/api/redaction/compta/rh/soldes-initiaux/${row.id}/proposer`} label="Proposer la reprise" /> : null}</td>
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
