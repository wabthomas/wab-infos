import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { myStatement } from '@/lib/redaction/rh/database';
import { myStatementPerson } from '@/lib/redaction/rh/statement-document';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import { json, handleError } from '@/lib/redaction/rh/api';
import { statementRange } from '@/lib/redaction/rh/statement';

export const dynamic = 'force-dynamic';

function readQuery(url: string) {
  const params = new URL(url).searchParams;
  const period = params.get('period') === 'year' ? 'year' : params.get('period') === 'month' ? 'month' : null;
  const value = params.get('value') ?? '';
  if (!period || !statementRange(period, value)) return null;
  return { period, value } as const;
}

export async function GET(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    const flags = await getRhFlags();
    if (!flags.financeEnabled) return json({ error: 'Suivi des rémunérations désactivé.' }, 503);
    if (!(await myStatementPerson(principal))) return json({ error: 'Aucun dossier RH actif lié à ce compte.' }, 403);
    const query = readQuery(request.url);
    if (!query) return json({ error: 'Période invalide.' }, 400);
    const statement = await myStatement(principal, query.period, query.value, kinshasaToday());
    if (!statement) return json({ error: 'Relevé indisponible.' }, 404);
    return json({ statement });
  } catch (error) {
    return handleError(error);
  }
}
