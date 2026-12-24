import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { isAccountPurpose, listAccountMappings, upsertAccountMapping } from '@/lib/redaction/compta/accounts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_settings');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    return json({ ok: true, mappings: await listAccountMappings(entity.id) });
  } catch (error) {
    return handleComptaError(error);
  }
}

export async function PUT(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_settings');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const body = await readComptaBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Correspondance invalide.' }, 400);
    const raw = body as Record<string, unknown>;
    if (!isAccountPurpose(raw.purpose)) return json({ error: 'Usage comptable invalide.' }, 400);
    if (typeof raw.accountId !== 'string') return json({ error: 'Compte invalide.' }, 400);
    const mapping = await upsertAccountMapping(entity.id, raw.purpose, raw.accountId, { id: user.id, email: user.email });
    return json({ ok: true, mapping });
  } catch (error) {
    return handleComptaError(error);
  }
}
