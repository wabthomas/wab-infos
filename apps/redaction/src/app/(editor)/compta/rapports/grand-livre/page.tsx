import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listAccounts } from '@/lib/redaction/compta/accounts';
import { listLedger } from '@/lib/redaction/compta/ledger';
import { formatComptaDate, formatMinorUnits } from '@/lib/redaction/compta/display';
import { isComptaCurrency, isUuid } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ accountId?: string; currency?: string; from?: string; to?: string }>;

export default async function ComptaLedgerPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { entity, flags, capabilities } = await getComptaContext();
  const accounts = await listAccounts(entity.id);
  const currencies = flags.authorizedCurrencies.filter(isComptaCurrency);
  const currency = isComptaCurrency(params.currency) ? params.currency : currencies[0] ?? entity.functionalCurrency;
  const accountId = params.accountId && isUuid(params.accountId) ? params.accountId : '';
  const account = accounts.find((item) => item.id === accountId);
  const from = params.from || undefined;
  const to = params.to || undefined;
  const rows = account ? await listLedger({ entityId: entity.id, accountId: account.id, currency, from, to }) : [];
  const opening = rows.length > 0 ? BigInt(rows[0].runningMinor) - (BigInt(rows[0].debitMinor) - BigInt(rows[0].creditMinor)) : BigInt(0);
  const closing = rows.length > 0 ? BigInt(rows[rows.length - 1].runningMinor) : opening;
  const movement = rows.reduce((total, row) => total + BigInt(row.debitMinor) - BigInt(row.creditMinor), BigInt(0));

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Grand livre"
      eyebrow={account ? `${account.code} — ${account.label}` : 'Recherche par compte'}
      description="Mouvements détaillés d’un compte, avec solde progressif. Le solde d’ouverture affiché correspond au début de la période filtrée."
    >
      <ComptaCard title="Sélection du compte" description="Choisissez un compte, une devise et éventuellement une période.">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-semibold text-muted-foreground lg:col-span-2">Compte
            <select name="accountId" defaultValue={accountId} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <option value="">Choisir un compte</option>
              {accounts.map((item) => <option key={item.id} value={item.id}>{item.code} — {item.label}</option>)}
            </select>
          </label>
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
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-5">
            <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Afficher</button>
            <Link href="/compta/rapports/balance" className="rounded-lg border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted">Retour à la balance</Link>
          </div>
        </form>
      </ComptaCard>

      {!account ? (
        <ComptaCard title="Aucun compte sélectionné">
          <ComptaEmpty icon={BookOpen} title="Sélectionnez un compte" description="Le grand livre affiche les lignes d’écritures validées et contre-passées." />
        </ComptaCard>
      ) : (
        <ComptaCard title={`${account.code} — ${account.label}`} description={`Devise ${currency} · solde d’ouverture ${formatMinorUnits(opening, currency)} · mouvement net ${formatMinorUnits(movement, currency)}`}>
          {rows.length === 0 ? (
            <ComptaEmpty icon={BookOpen} title="Aucun mouvement" description="Ce compte n’a pas de ligne d’écriture dans le périmètre choisi." />
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="bg-muted/40">
                    <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2.5 font-semibold">Date</th>
                      <th className="px-3 py-2.5 font-semibold">Pièce</th>
                      <th className="px-3 py-2.5 font-semibold">Journal</th>
                      <th className="px-3 py-2.5 font-semibold">Libellé</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Débit</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Crédit</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Solde</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.lineId} className="border-t border-border/70">
                        <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{formatComptaDate(row.entryDate)}</td>
                        <td className="px-3 py-2 font-mono text-xs"><Link href={`/compta/ecritures/${row.entryId}`} className="text-primary hover:underline">{row.entryNumber}</Link></td>
                        <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{row.journalCode}</td>
                        <td className="max-w-[280px] truncate px-3 py-2">{row.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatMinorUnits(row.debitMinor, currency)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatMinorUnits(row.creditMinor, currency)}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatMinorUnits(row.runningMinor, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/30 text-sm font-semibold">
                      <td colSpan={6} className="px-3 py-3 text-right text-muted-foreground">Solde final</td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatMinorUnits(closing, currency)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="mt-3 text-[11px] text-muted-foreground">
                Le solde est calculé en débit − crédit. Un solde négatif correspond à un solde créditeur pour ce compte.
              </p>
            </>
          )}
        </ComptaCard>
      )}
    </ComptaShell>
  );
}
