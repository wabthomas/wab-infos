import { handleComptaError, json, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getComptaContext } from '@/lib/redaction/compta/settings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_read');
    const context = await getComptaContext();
    return json({ ok: true, context });
  } catch (error) {
    return handleComptaError(error);
  }
}
