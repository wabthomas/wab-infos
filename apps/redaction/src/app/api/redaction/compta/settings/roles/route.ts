import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { isComptaRole, requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { deleteRoleGrant, getActiveEntity, listRoleGrants, upsertRoleGrant } from '@/lib/redaction/compta/settings';
import { isUuid, normalizeEmail } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_settings');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    return json({ ok: true, grants: await listRoleGrants(entity.id) });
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
    const body = await readComptaBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Rôle invalide.' }, 400);
    const raw = body as Record<string, unknown>;
    const accountId = typeof raw.accountId === 'string' && isUuid(raw.accountId) ? raw.accountId : null;
    const accountEmail = typeof raw.accountEmail === 'string' ? normalizeEmail(raw.accountEmail) : null;
    const role = isComptaRole(raw.role) ? raw.role : null;
    if (!accountId || !accountEmail || !role) return json({ error: 'Utilisateur, courriel ou rôle invalide.' }, 400);
    const result = await upsertRoleGrant(entity.id, { accountId, accountEmail, role }, { id: user.id, email: user.email });
    return json({ ...result });
  } catch (error) {
    return handleComptaError(error);
  }
}

export async function DELETE(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_settings');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const body = await readComptaBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Rôle invalide.' }, 400);
    const raw = body as Record<string, unknown>;
    const accountId = typeof raw.accountId === 'string' && isUuid(raw.accountId) ? raw.accountId : null;
    const role = isComptaRole(raw.role) ? raw.role : null;
    if (!accountId || !role) return json({ error: 'Utilisateur ou rôle invalide.' }, 400);
    const result = await deleteRoleGrant(entity.id, accountId, role, { id: user.id, email: user.email });
    return json({ ...result });
  } catch (error) {
    return handleComptaError(error);
  }
}
