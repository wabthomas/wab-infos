import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, WalletCards } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { ComptaRhProposalButton } from '@/components/redaction/compta/compta-rh-actions';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listRhWithdrawals } from '@/lib/redaction/compta/rh';
import { formatComptaDate, formatMinorUnits, statusLabel, statusTone } from '@/lib/redaction/compta/display';
import { isComptaCurrency, isValidDate, kinshasaToday } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ from?: string; to?: string; currency?: string }>;

export default async function ComptaRhWithdrawalsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { entity, flags, capabilities } = await getComptaContext();
  if (!capabilities.comptaPayroll) redirect('/compta');
  const today = kinshasaToday();
  const from = isValidDate(params.from) ? params.from : `${today.slice(0, 7)}-01`;
  const to = isValidDate(params.to) ? params.to : today;
  const currency = isComptaCurrency(params.currency) ? params.currency : entity.functionalCurrency;
  const rows = await listRhWithdrawals(from, to, currency, false).catch(() => []);
  const paid = rows.filter((row) => row.status === 'paid');
  const total = paid.reduce((sum, row) => sum + BigInt(row.amountMinor), BigInt(0));

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Retraits RH"
      eyebrow="Lecture seule"
      description={`${from} → ${to} · ${currency} · ${paid.length} retrait(s) payé(s). La comptabilité ne déclenche aucun paiement.`}
      actions={<Link href="/compta/rh" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"><ArrowLeft className="h-3.5 w-3.5" /> Vue RH</Link>}
    >
      <ComptaCard title="Filtre" description="Seuls les retraits payés peuvent être proposés en écriture de règlement.">
        <form method="get" className="grid gap-3 sm:grid-cols-4">
          <label className="text-xs font-semibold text-muted-foreground">Du
            <input type="date" name="from" defaultValue={from} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Au
            <input type="date" name="to" defaultValue={to} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Devise
            <select name="currency" defaultValue={currency} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              {flags.authorizedCurrencies.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <div className="flex items-end"><button type="submit" className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Afficher</button></div>
        </form>
      </ComptaCard>

      <ComptaCard title={`${rows.length} retrait(s)`} description={`Total payé : ${formatMinorUnits(total, currency)}`}>
        {rows.length === 0 ? (
          <ComptaEmpty icon={WalletCards} title="Aucun retrait" description="Modifiez la période ou la devise." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-muted/40">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5 font-semibold">Collaborateur</th>
                  <th className="px-3 py-2.5 font-semibold">Paiement</th>
                  <th className="px-3 py-2.5 font-semibold">Moyen</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Montant</th>
                  <th className="px-3 py-2.5 font-semibold">Référence</th>
                  <th className="px-3 py-2.5 font-semibold">Statut</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Compta</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-border/70">
                    <td className="px-3 py-2.5 font-semibold">{row.collaboratorName}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{formatComptaDate(row.paymentDate)}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{row.method}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatMinorUnits(row.amountMinor, row.currency)}</td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{row.paymentReference ?? '—'}</td>
                    <td className="px-3 py-2.5"><ComptaBadge tone={statusTone(row.status)}>{statusLabel(row.status)}</ComptaBadge></td>
                    <td className="px-3 py-2.5 text-right">
                      {row.status === 'paid' && capabilities.comptaPayroll ? <ComptaRhProposalButton endpoint={`/api/redaction/compta/rh/retraits/${row.id}/proposer`} label="Proposer le règlement" /> : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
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
