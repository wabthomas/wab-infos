import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { reverseEntry } from '@/lib/redaction/compta/entries';
import { isUuid } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_reverse');
    const { id } = await params;
    if (!isUuid(id)) return json({ error: 'Écriture invalide.' }, 400);
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const body = await readComptaBody(request);
    const reason = body && typeof body === 'object' ? (body as Record<string, unknown>).reason : undefined;
    const result = await reverseEntry(entity.id, id, reason, { id: user.id, email: user.email });
    return json({ ok: true, ...result });
  } catch (error) {
    return handleComptaError(error);
  }
}
