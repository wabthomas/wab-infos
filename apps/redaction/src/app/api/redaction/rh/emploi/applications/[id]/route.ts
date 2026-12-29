import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { updateAdminApplication } from '@/lib/redaction/rh/emploi-db';
import {
  EMPLOI_APPLICATION_STATUSES,
  type EmploiApplicationStatus,
} from '@/lib/redaction/rh/emploi-types';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    const user = await requireRhPermission('hr_manage');
    const { id } = await context.params;
    const body = (await readBody(request, 16_000)) as {
      status?: string;
      rejectionReason?: string | null;
      notes?: string | null;
    };

    const status = body.status as EmploiApplicationStatus;
    if (!EMPLOI_APPLICATION_STATUSES.includes(status)) {
      return json({ error: 'Statut de candidature invalide.' }, 400);
    }

    const updated = await updateAdminApplication(
      id,
      {
        status,
        rejectionReason: body.rejectionReason,
        notes: body.notes,
      },
      user.email || user.username || 'rh',
    );
    if (!updated) return json({ error: 'Candidature introuvable.' }, 404);
    return json({ application: updated });
  } catch (error) {
    return handleError(error);
  }
}
