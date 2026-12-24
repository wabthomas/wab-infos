import { handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity, getFiscalYear, listPeriods } from '@/lib/redaction/compta/settings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_read');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const fiscalYear = await getFiscalYear(entity.id);
    if (!fiscalYear) return json({ error: 'Aucun exercice comptable.' }, 404);
    return json({ ok: true, fiscalYear, periods: await listPeriods(entity.id, fiscalYear.id) });
  } catch (error) {
    return handleComptaError(error);
  }
}
