import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { createPayrollBatch, listPayrollBatches, requireRhActor } from '@/lib/redaction/compta/rh';
import { isComptaCurrency, isValidMonth } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireRhActor();
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    return json({ ok: true, batches: await listPayrollBatches(entity.id) });
  } catch (error) {
    return handleComptaError(error);
  }
}

export async function POST(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const actor = await requireRhActor();
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const body = await readComptaBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Lot invalide.' }, 400);
    const raw = body as Record<string, unknown>;
    if (!isValidMonth(raw.month)) return json({ error: 'Mois invalide (AAAA-MM).' }, 400);
    if (!isComptaCurrency(raw.currency)) return json({ error: 'Devise invalide.' }, 400);
    const batch = await createPayrollBatch(entity.id, raw.month, raw.currency, actor);
    return json({ ok: true, batch }, 201);
  } catch (error) {
    return handleComptaError(error);
  }
}
