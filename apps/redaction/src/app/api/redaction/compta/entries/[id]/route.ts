import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { deleteDraftEntry, getEntry, updateDraftEntry } from '@/lib/redaction/compta/entries';
import { isUuid } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_read');
    const { id } = await params;
    if (!isUuid(id)) return json({ error: 'Écriture invalide.' }, 400);
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const entry = await getEntry(entity.id, id);
    if (!entry) return json({ error: 'Écriture introuvable.' }, 404);
    return json({ ok: true, ...entry });
  } catch (error) {
    return handleComptaError(error);
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_write');
    const { id } = await params;
    if (!isUuid(id)) return json({ error: 'Écriture invalide.' }, 400);
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const body = await readComptaBody(request);
    const result = await updateDraftEntry(entity.id, id, body, { id: user.id, email: user.email });
    return json({ ...result });
  } catch (error) {
    return handleComptaError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_write');
    const { id } = await params;
    if (!isUuid(id)) return json({ error: 'Écriture invalide.' }, 400);
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const result = await deleteDraftEntry(entity.id, id, { id: user.id, email: user.email });
    return json({ ...result });
  } catch (error) {
    return handleComptaError(error);
  }
}
