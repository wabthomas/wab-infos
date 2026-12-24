import { handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { listRhOpeningBalances, requireRhActor } from '@/lib/redaction/compta/rh';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireRhActor();
    const currency = new URL(request.url).searchParams.get('currency');
    if (!isComptaCurrency(currency)) return json({ error: 'Devise invalide.' }, 400);
    return json({ ok: true, rows: await listRhOpeningBalances(currency) });
  } catch (error) {
    return handleComptaError(error);
  }
}
