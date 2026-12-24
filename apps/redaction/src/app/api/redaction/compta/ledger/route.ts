import { handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { listLedger } from '@/lib/redaction/compta/ledger';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_read');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const url = new URL(request.url);
    const accountId = url.searchParams.get('accountId') ?? '';
    const currencyParam = url.searchParams.get('currency');
    if (!isComptaCurrency(currencyParam)) return json({ error: 'Devise invalide (CDF ou USD).' }, 400);
    const rows = await listLedger({
      entityId: entity.id,
      accountId,
      currency: currencyParam,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
    });
    return json({ ok: true, rows });
  } catch (error) {
    return handleComptaError(error);
  }
}
