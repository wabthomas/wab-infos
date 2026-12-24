import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity, updateEntitySettings, validateEntitySettings } from '@/lib/redaction/compta/settings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_settings');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    return json({ ok: true, entity });
  } catch (error) {
    return handleComptaError(error);
  }
}

export async function PUT(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_settings');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const input = validateEntitySettings(await readComptaBody(request));
    if (!input) return json({ error: 'Paramètres d’entité invalides.' }, 400);
    const result = await updateEntitySettings(entity.id, input, { id: user.id, email: user.email });
    return json({ ...result });
  } catch (error) {
    return handleComptaError(error);
  }
}
