import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import {
  deleteAdminJob,
  getAdminJobById,
  updateAdminJob,
} from '@/lib/redaction/rh/emploi-db';
import type { EmploiJobInput } from '@/lib/redaction/rh/emploi-types';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireRhPermission('team_read');
    const { id } = await context.params;
    const job = await getAdminJobById(id);
    if (!job) return json({ error: 'Offre introuvable.' }, 404);
    return json({ job });
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    const user = await requireRhPermission('hr_manage');
    const { id } = await context.params;
    const body = (await readBody(request, 256_000)) as Partial<EmploiJobInput>;
    const updated = await updateAdminJob(id, body, user.email || user.username || 'rh');
    if (!updated) return json({ error: 'Offre introuvable.' }, 404);
    return json({ job: updated });
  } catch (error) {
    if (error instanceof Error && error.message.includes('obligatoire')) {
      return json({ error: error.message }, 400);
    }
    return handleError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    await requireRhPermission('hr_manage');
    const { id } = await context.params;
    const deleted = await deleteAdminJob(id);
    if (!deleted) return json({ error: 'Offre introuvable.' }, 404);
    return json({ deleted: true });
  } catch (error) {
    return handleError(error);
  }
}
