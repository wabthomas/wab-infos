import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { myStatement } from '@/lib/redaction/rh/database';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import { handleError, json } from '@/lib/redaction/rh/api';
import { statementFileName, statementForCurrency, statementRange } from '@/lib/redaction/rh/statement';
import { myStatementPerson, readStatementQuery, statementDocument, statementPdfHeaders } from '@/lib/redaction/rh/statement-document';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    const flags = await getRhFlags();
    if (!flags.financeEnabled || !flags.withdrawalsEnabled) return json({ error: 'Relevés désactivés.' }, 503);
    const person = await myStatementPerson(principal);
    if (!person) return json({ error: 'Aucun dossier RH actif lié à ce compte.' }, 403);
    const query = readStatementQuery(request.url);
    if (!query || !statementRange(query.period, query.value)) return json({ error: 'Période ou devise invalide.' }, 400);
    const today = kinshasaToday();
    const snapshot = await myStatement(principal, query.period, query.value, today);
    if (!snapshot) return json({ error: 'Relevé indisponible.' }, 404);
    const document = await statementDocument(person, statementForCurrency(snapshot, query.currency));
    const { buildStatementPdf } = await import('@/lib/redaction/rh/statement-pdf');
    const pdf = await buildStatementPdf(document, today);
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    return new Response(bytes, { headers: { ...statementPdfHeaders(statementFileName(query.period, query.value, query.currency)), 'Content-Length': String(bytes.length) } });
  } catch (error) {
    return handleError(error);
  }
}
