import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { updateAccount, validateAccountInput } from '@/lib/redaction/compta/accounts';
import { isUuid } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_settings');
    const { id } = await params;
    if (!isUuid(id)) return json({ error: 'Compte invalide.' }, 400);
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const input = validateAccountInput(await readComptaBody(request));
    if (!input) return json({ error: 'Fiche de compte invalide.' }, 400);
    const account = await updateAccount(entity.id, id, input, { id: user.id, email: user.email });
    return json({ ok: true, account });
  } catch (error) {
    return handleComptaError(error);
  }
}
