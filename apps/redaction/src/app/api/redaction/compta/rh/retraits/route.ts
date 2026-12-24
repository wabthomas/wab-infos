import { handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { listRhWithdrawals, requireRhActor } from '@/lib/redaction/compta/rh';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireRhActor();
    const url = new URL(request.url);
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    const currency = url.searchParams.get('currency');
    const paidOnly = url.searchParams.get('paid') === 'true';
    if (!isComptaCurrency(currency)) return json({ error: 'Devise invalide.' }, 400);
    return json({ ok: true, rows: await listRhWithdrawals(from, to, currency, paidOnly) });
  } catch (error) {
    return handleComptaError(error);
  }
}
