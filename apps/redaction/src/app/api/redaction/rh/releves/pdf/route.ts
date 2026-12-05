import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { adminStatement } from '@/lib/redaction/rh/database';
import { isUuid, kinshasaToday } from '@/lib/redaction/rh/activities';
import { handleError, json } from '@/lib/redaction/rh/api';
import { statementFileName, statementForCurrency, statementRange } from '@/lib/redaction/rh/statement';
import { collaboratorIdentity, readStatementQuery, statementDocument, statementPdfHeaders } from '@/lib/redaction/rh/statement-document';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    await requireRhPermission('finance_read');
    const flags = await getRhFlags();
    if (!flags.financeEnabled || !flags.withdrawalsEnabled) return json({ error: 'Relevés désactivés.' }, 503);
    const collaboratorId = new URL(request.url).searchParams.get('collaboratorId') ?? '';
    if (!isUuid(collaboratorId)) return json({ error: 'Collaborateur invalide.' }, 400);
    const query = readStatementQuery(request.url);
    if (!query || !statementRange(query.period, query.value)) return json({ error: 'Période ou devise invalide.' }, 400);
    const today = kinshasaToday();
    const snapshot = await adminStatement(collaboratorId, query.period, query.value, today);
    const person = await collaboratorIdentity(collaboratorId);
    if (!snapshot || !person) return json({ error: 'Collaborateur introuvable ou relevé indisponible.' }, 404);
    const document = await statementDocument(person, statementForCurrency(snapshot, query.currency));
    const { buildStatementPdf } = await import('@/lib/redaction/rh/statement-pdf');
    const pdf = await buildStatementPdf(document, today);
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    return new Response(bytes, { headers: { ...statementPdfHeaders(statementFileName(query.period, query.value, query.currency)), 'Content-Length': String(bytes.length) } });
  } catch (error) {
    return handleError(error);
  }
}
