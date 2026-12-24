import { enforceComptaRateLimit, handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { validateEntry } from '@/lib/redaction/compta/entries';
import { isUuid } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    enforceComptaRateLimit(request, 'write');
    const user = await requireComptaPermission('compta_validate');
    const { id } = await params;
    if (!isUuid(id)) return json({ error: 'Écriture invalide.' }, 400);
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const result = await validateEntry(entity.id, id, { id: user.id, email: user.email });
    return json({ ok: true, ...result });
  } catch (error) {
    return handleComptaError(error);
  }
}
