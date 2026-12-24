import { handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { listAudit } from '@/lib/redaction/compta/entries';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_audit');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit')) || 100;
    return json({ ok: true, rows: await listAudit(entity.id, limit) });
  } catch (error) {
    return handleComptaError(error);
  }
}
