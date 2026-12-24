import Link from 'next/link';
import { Plus } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listEntries } from '@/lib/redaction/compta/entries';
import { listJournals } from '@/lib/redaction/compta/journals';
import { formatComptaDate, formatMinorUnits, statusLabel, statusTone } from '@/lib/redaction/compta/display';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ status?: string; journalId?: string; from?: string; to?: string }>;

export default async function ComptaEntriesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { entity, capabilities } = await getComptaContext();
  const [entries, journals] = await Promise.all([
    listEntries(entity.id, {
      status: params.status || undefined,
      journalId: params.journalId || undefined,
      from: params.from || undefined,
      to: params.to || undefined,
      limit: 200,
    }).catch(() => []),
    listJournals(entity.id),
  ]);

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Écritures comptables"
      description="Recherche, contrôle et validation des écritures. Les écritures validées ne sont jamais modifiées."
      actions={
        capabilities.comptaWrite ? (
          <Link href="/compta/ecritures/nouvelle" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground">
            <Plus className="h-3.5 w-3.5" />
            Nouvelle écriture
          </Link>
        ) : null
      }
    >
      <ComptaCard title="Filtres" description="Les filtres s’appliquent à la liste des écritures de l’entité active.">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-semibold text-muted-foreground">
            Statut
            <select name="status" defaultValue={params.status ?? ''} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
              <option value="">Tous</option>
              <option value="draft">Brouillon</option>
              <option value="posted">Validée</option>
              <option value="reversed">Contre-passée</option>
            </select>
          </label>
          <label className="block text-xs font-semibold text-muted-foreground">
            Journal
            <select name="journalId" defaultValue={params.journalId ?? ''} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
              <option value="">Tous</option>
              {journals.map((journal) => (
                <option key={journal.id} value={journal.id}>{journal.code} — {journal.label}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-muted-foreground">
            Du
            <input type="date" name="from" defaultValue={params.from ?? ''} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
          </label>
          <label className="block text-xs font-semibold text-muted-foreground">
            Au
            <input type="date" name="to" defaultValue={params.to ?? ''} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
          </label>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Filtrer</button>
            <Link href="/compta/ecritures" className="rounded-lg border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted">Réinitialiser</Link>
          </div>
        </form>
      </ComptaCard>

      <ComptaCard title={`${entries.length} écriture(s)`} description="Tri par date décroissante, puis numéro.">
        {entries.length === 0 ? (
          <ComptaEmpty title="Aucune écriture" description="Modifiez les filtres ou créez une première écriture." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="pb-2 pr-3 font-semibold">N°</th>
                  <th className="pb-2 pr-3 font-semibold">Date</th>
                  <th className="pb-2 pr-3 font-semibold">Journal</th>
                  <th className="pb-2 pr-3 font-semibold">Libellé</th>
                  <th className="pb-2 pr-3 font-semibold">Devise</th>
                  <th className="pb-2 pr-3 font-semibold">Débit</th>
                  <th className="pb-2 pr-3 font-semibold">Crédit</th>
                  <th className="pb-2 font-semibold">Statut</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b border-border/60 last:border-0 hover:bg-muted/30">
                    <td className="py-2.5 pr-3 font-mono text-xs">
                      <Link href={`/compta/ecritures/${entry.id}`} className="text-primary hover:underline">{entry.entryNumber}</Link>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground">{formatComptaDate(entry.entryDate)}</td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-muted-foreground">{entry.journalCode}</td>
                    <td className="max-w-[320px] truncate py-2.5 pr-3">{entry.description}</td>
                    <td className="py-2.5 pr-3 text-xs text-muted-foreground">{entry.currency}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">{formatMinorUnits(entry.totalDebitMinor, entry.currency)}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">{formatMinorUnits(entry.totalCreditMinor, entry.currency)}</td>
                    <td className="py-2.5"><ComptaBadge tone={statusTone(entry.status)}>{statusLabel(entry.status)}</ComptaBadge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ComptaCard>

      <p className="text-xs text-muted-foreground">
        Les montants sont stockés en centimes (bigint), jamais en nombres décimaux binaires.
      </p>
    </ComptaShell>
  );
}
