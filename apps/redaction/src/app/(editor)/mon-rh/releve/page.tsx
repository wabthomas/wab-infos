import { redirect } from 'next/navigation';
import { StatementView } from '@/components/redaction/rh/statement-view';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';

export default async function MyStatementPage() {
  const flags = await getRhFlags();
  if (!flags.financeEnabled || !flags.withdrawalsEnabled) redirect('/mon-rh');
  const principal = await requireRhPrincipal();
  const person = await getMyCollaborator(principal);
  if (!person) redirect('/mon-rh');
  return (
    <div className="space-y-5">
      <StatementView variant="self" personLabel={`${person.firstName} ${person.lastName}`} />
    </div>
  );
}
