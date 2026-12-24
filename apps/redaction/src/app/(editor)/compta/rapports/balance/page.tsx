import Link from 'next/link';
import { Download, Scale } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listTrialBalance } from '@/lib/redaction/compta/trial-balance';
import { formatMinorUnits } from '@/lib/redaction/compta/display';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ currency?: string; from?: string; to?: string }>;

export default async function ComptaBalancePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { entity, fiscalYear, flags, capabilities } = await getComptaContext();
  const currencies = flags.authorizedCurrencies.filter(isComptaCurrency);
  const currency = isComptaCurrency(params.currency) ? params.currency : currencies[0] ?? entity.functionalCurrency;
  const from = params.from || undefined;
  const to = params.to || undefined;
  const rows = await listTrialBalance(entity.id, currency, from, to);
  const debit = rows.reduce((total, row) => total + BigInt(row.debitMinor), BigInt(0));
  const credit = rows.reduce((total, row) => total + BigInt(row.creditMinor), BigInt(0));

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Balance générale"
      eyebrow={`Exercice ${fiscalYear.code}`}
      description="Balance par devise. Une écriture n’est jamais présentée dans deux devises simultanément."
      actions={
        capabilities.comptaExport ? (
          <Link href={`/api/redaction/compta/export/trial-balance?currency=${currency}${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}`} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
            <Download className="h-3.5 w-3.5" />
            Exporter CSV
          </Link>
        ) : null
      }
    >
      <ComptaCard title="Périmètre" description="Les devises CDF et USD restent séparées dans tous les états.">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-muted-foreground">Devise
            <select name="currency" defaultValue={currency} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              {currencies.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Du
            <input type="date" name="from" defaultValue={from ?? ''} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Au
            <input type="date" name="to" defaultValue={to ?? ''} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Actualiser</button>
            <Link href="/compta/rapports/balance" className="rounded-lg border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted">Réinitialiser</Link>
          </div>
        </form>
      </ComptaCard>

      <ComptaCard title={`Balance ${currency}`} description={`${rows.length} compte(s) · du ${from ?? 'début'} au ${to ?? 'jour'} · exercice ${fiscalYear.code}`}>
        {rows.length === 0 ? (
          <ComptaEmpty icon={Scale} title="Aucun compte" description="Le plan comptable n’est pas encore chargé." />
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-muted/40">
                  <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2.5 font-semibold">Compte</th>
                    <th className="px-3 py-2.5 font-semibold">Intitulé</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Mouvements débit</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Mouvements crédit</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Solde</th>
                    <th className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.accountId} className="border-t border-border/70">
                      <td className="px-3 py-2 font-mono text-xs">{row.code}</td>
                      <td className="max-w-[280px] truncate px-3 py-2">{row.label}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMinorUnits(row.debitMinor, currency)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMinorUnits(row.creditMinor, currency)}</td>
                      <td className={`px-3 py-2 text-right font-semibold tabular-nums ${BigInt(row.balanceMinor) < BigInt(0) ? 'text-rose-700' : ''}`}>{formatMinorUnits(row.balanceMinor, currency)}</td>
                      <td className="px-3 py-2 text-right">
                        <Link href={`/compta/rapports/grand-livre?accountId=${row.accountId}&currency=${currency}${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}`} className="text-xs font-semibold text-primary hover:underline">Grand livre</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/30 text-sm font-semibold">
                    <td colSpan={2} className="px-3 py-3 text-right text-muted-foreground">Totaux {currency}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatMinorUnits(debit, currency)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatMinorUnits(credit, currency)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatMinorUnits(debit - credit, currency)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <ComptaBadge tone={debit === credit ? 'success' : 'danger'}>{debit === credit ? 'Balance équilibrée' : 'Balance déséquilibrée'}</ComptaBadge>
              <span className="text-[11px] text-muted-foreground">Écritures validées et contre-passées uniquement.</span>
            </div>
          </>
        )}
      </ComptaCard>
    </ComptaShell>
  );
}
