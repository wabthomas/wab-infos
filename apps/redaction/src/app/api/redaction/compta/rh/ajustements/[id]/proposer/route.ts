import { enforceComptaRateLimit, handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { createAdjustmentProposal, requireRhActor } from '@/lib/redaction/compta/rh';
import { isUuid } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    enforceComptaRateLimit(request, 'write');
    const actor = await requireRhActor();
    const { id } = await params;
    if (!isUuid(id)) return json({ error: 'Ajustement invalide.' }, 400);
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const result = await createAdjustmentProposal(entity.id, id, actor);
    return json({ ok: true, ...result });
  } catch (error) {
    return handleComptaError(error);
  }
}
