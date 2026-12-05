import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StatementView } from '@/components/redaction/rh/statement-view';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { listCollaborators } from '@/lib/redaction/rh/database';

export default async function AdminStatementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.financeRead) redirect('/rh');
  const flags = await getRhFlags();
  if (!flags.financeEnabled || !flags.withdrawalsEnabled) redirect('/rh');
  const params = await searchParams;
  const requested = typeof params.collaboratorId === 'string' ? params.collaboratorId : '';
  const people = (await listCollaborators()).filter((entry) => !entry.archived);
  const selected = people.find((entry) => entry.id === requested) ?? people[0] ?? null;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-lg font-bold">Relevés de compte</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Document A4 avec entête, sceau et signature de l’entreprise, par collaborateur et par période.
        </p>
        {people.length === 0 ? (
          <p className="mt-3 rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">Aucun collaborateur actif.</p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Choisir le collaborateur">
            {people.map((entry) => {
              const active = entry.id === selected?.id;
              return (
                <Link
                  key={entry.id}
                  href={`/rh/releves?${new URLSearchParams({ collaboratorId: entry.id }).toString()}`}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {entry.firstName} {entry.lastName}
                </Link>
              );
            })}
          </div>
        )}
      </section>
      {selected ? (
        <StatementView variant="admin" collaboratorId={selected.id} personLabel={`${selected.firstName} ${selected.lastName}`} />
      ) : null}
    </div>
  );
}
