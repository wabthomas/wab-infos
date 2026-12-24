import { handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { getRhReconciliation, requireRhActor } from '@/lib/redaction/compta/rh';
import { isComptaCurrency, isValidMonth } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireRhActor();
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const url = new URL(request.url);
    const month = url.searchParams.get('month') ?? '';
    const currency = url.searchParams.get('currency');
    if (!isValidMonth(month)) return json({ error: 'Mois invalide (AAAA-MM).' }, 400);
    if (!isComptaCurrency(currency)) return json({ error: 'Devise invalide.' }, 400);
    return json({ ok: true, rows: await getRhReconciliation(entity.id, month, currency) });
  } catch (error) {
    return handleComptaError(error);
  }
}
