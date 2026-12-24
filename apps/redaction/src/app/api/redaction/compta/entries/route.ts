import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { createDraftEntry, listEntries } from '@/lib/redaction/compta/entries';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_read');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const url = new URL(request.url);
    const entries = await listEntries(entity.id, {
      status: url.searchParams.get('status') ?? undefined,
      journalId: url.searchParams.get('journalId') ?? undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
      limit: Number(url.searchParams.get('limit')) || 100,
    });
    return json({ ok: true, entries });
  } catch (error) {
    return handleComptaError(error);
  }
}

export async function POST(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_write');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const body = await readComptaBody(request);
    const result = await createDraftEntry(entity.id, body, { id: user.id, email: user.email });
    return json({ ok: true, ...result }, 201);
  } catch (error) {
    return handleComptaError(error);
  }
}
