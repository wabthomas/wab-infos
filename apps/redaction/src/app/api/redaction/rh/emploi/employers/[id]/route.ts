import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import {
  deleteAdminEmployer,
  updateAdminEmployer,
} from '@/lib/redaction/rh/emploi-db';
import type { EmploiEmployerInput } from '@/lib/redaction/rh/emploi-types';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    await requireRhPermission('hr_manage');
    const { id } = await context.params;
    const body = (await readBody(request, 64_000)) as Partial<EmploiEmployerInput>;
    const employer = await updateAdminEmployer(id, body);
    if (!employer) return json({ error: 'Entreprise introuvable.' }, 404);
    return json({ employer });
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
    const deleted = await deleteAdminEmployer(id);
    if (!deleted) return json({ error: 'Entreprise introuvable.' }, 404);
    return json({ deleted: true });
  } catch (error) {
    return handleError(error);
  }
}
