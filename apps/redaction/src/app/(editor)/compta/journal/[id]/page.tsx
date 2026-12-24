import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, Plus } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { getJournal, listJournals } from '@/lib/redaction/compta/journals';
import { listEntries } from '@/lib/redaction/compta/entries';
import { formatComptaDate, formatMinorUnits, journalTypeLabel, statusLabel, statusTone } from '@/lib/redaction/compta/display';
import { isUuid } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export default async function ComptaJournalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { entity, capabilities } = await getComptaContext();
  const journal = await getJournal(entity.id, id);
  if (!journal) notFound();
  if (!capabilities.comptaRead) redirect('/compta');

  const [entries, journals] = await Promise.all([
    listEntries(entity.id, { journalId: id, limit: 200 }),
    listJournals(entity.id),
  ]);
  const posted = entries.filter((entry) => entry.status === 'posted');
  const drafts = entries.filter((entry) => entry.status === 'draft');

  return (
    <ComptaShell
      capabilities={capabilities}
      title={journal.label}
      eyebrow={`Journal ${journal.code}`}
      description={`${journalTypeLabel(journal.type)} · ${posted.length} écriture(s) validée(s), ${drafts.length} brouillon(s).`}
      actions={
        capabilities.comptaWrite ? (
          <Link href="/compta/ecritures/nouvelle" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground">
            <Plus className="h-3.5 w-3.5" />
            Nouvelle écriture
          </Link>
        ) : null
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/compta/journaux" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          Tous les journaux
        </Link>
        {journals.filter((item) => item.id !== journal.id).slice(0, 5).map((item) => (
          <Link key={item.id} href={`/compta/journal/${item.id}`} className="rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground">
            {item.code}
          </Link>
        ))}
      </div>

      <ComptaCard title="Écritures du journal" description="Les brouillons sont visibles uniquement des profils disposant de l’écriture.">
        {entries.length === 0 ? (
          <ComptaEmpty title="Aucune écriture dans ce journal" description="Saisissez une écriture manuelle ou attendez une source RH." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="pb-2 pr-3 font-semibold">N°</th>
                  <th className="pb-2 pr-3 font-semibold">Date</th>
                  <th className="pb-2 pr-3 font-semibold">Libellé</th>
                  <th className="pb-2 pr-3 font-semibold">Référence</th>
                  <th className="pb-2 pr-3 font-semibold">Débit</th>
                  <th className="pb-2 pr-3 font-semibold">Crédit</th>
                  <th className="pb-2 font-semibold">Statut</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b border-border/60 last:border-0">
                    <td className="py-2.5 pr-3 font-mono text-xs">
                      <Link href={`/compta/ecritures/${entry.id}`} className="text-primary hover:underline">{entry.entryNumber}</Link>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground">{formatComptaDate(entry.entryDate)}</td>
                    <td className="max-w-[320px] truncate py-2.5 pr-3">{entry.description}</td>
                    <td className="max-w-[160px] truncate py-2.5 pr-3 text-xs text-muted-foreground">{entry.reference ?? '—'}</td>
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
    </ComptaShell>
  );
}
