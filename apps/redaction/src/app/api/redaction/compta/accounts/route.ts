import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { createAccount, listAccounts, validateAccountInput } from '@/lib/redaction/compta/accounts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_read');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    return json({ ok: true, accounts: await listAccounts(entity.id) });
  } catch (error) {
    return handleComptaError(error);
  }
}

export async function POST(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_settings');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const input = validateAccountInput(await readComptaBody(request));
    if (!input) return json({ error: 'Fiche de compte invalide.' }, 400);
    const account = await createAccount(entity.id, input, { id: user.id, email: user.email });
    return json({ ok: true, account });
  } catch (error) {
    return handleComptaError(error);
  }
}
