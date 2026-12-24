import Link from 'next/link';
import { ArrowRight, LibraryBig } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listJournals } from '@/lib/redaction/compta/journals';
import { listEntries } from '@/lib/redaction/compta/entries';
import { journalTypeLabel } from '@/lib/redaction/compta/display';

export const dynamic = 'force-dynamic';

export default async function ComptaJournalsPage() {
  const { entity, capabilities } = await getComptaContext();
  const [journals, entries] = await Promise.all([
    listJournals(entity.id),
    listEntries(entity.id, { limit: 200 }),
  ]);

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Journaux"
      description="Chaque journal regroupe des opérations de même nature. Les numéros de pièces sont séquentiels et réservés à la validation."
    >
      <ComptaCard title="Journaux de l’entité" description={`${journals.length} journaux configurés`}>
        {journals.length === 0 ? (
          <ComptaEmpty icon={LibraryBig} title="Aucun journal" description="Appliquez le plan comptable initial." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {journals.map((journal) => {
              const journalEntries = entries.filter((entry) => entry.journalId === journal.id);
              const posted = journalEntries.filter((entry) => entry.status === 'posted').length;
              return (
                <Link
                  key={journal.id}
                  href={`/compta/journal/${journal.id}`}
                  className="group rounded-xl border border-border bg-background p-4 transition-colors hover:border-primary/40 hover:bg-muted/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs text-muted-foreground">{journal.code}</p>
                      <p className="mt-1 font-display text-base font-bold text-foreground">{journal.label}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{journalTypeLabel(journal.type)}</p>
                    </div>
                    <ComptaBadge tone={journal.isActive ? 'success' : 'neutral'}>{journal.isActive ? 'Actif' : 'Inactif'}</ComptaBadge>
                  </div>
                  <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{posted} écriture{posted === 1 ? '' : 's'} validée{posted === 1 ? '' : 's'}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </ComptaCard>
    </ComptaShell>
  );
}
