import { handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { listTrialBalance } from '@/lib/redaction/compta/trial-balance';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_read');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const url = new URL(request.url);
    const currencyParam = url.searchParams.get('currency');
    if (!isComptaCurrency(currencyParam)) return json({ error: 'Devise invalide (CDF ou USD).' }, 400);
    const rows = await listTrialBalance(
      entity.id,
      currencyParam,
      url.searchParams.get('from') ?? undefined,
      url.searchParams.get('to') ?? undefined,
    );
    return json({ ok: true, currency: currencyParam, rows });
  } catch (error) {
    return handleComptaError(error);
  }
}
