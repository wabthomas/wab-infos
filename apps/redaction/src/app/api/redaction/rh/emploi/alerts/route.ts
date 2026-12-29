import { handleError, json, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { deleteAdminAlert, listAdminAlerts } from '@/lib/redaction/rh/emploi-db';

export async function GET() {
  try {
    await requireRhPermission('team_read');
    return json({ alerts: await listAdminAlerts() });
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(request: Request) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    await requireRhPermission('hr_manage');
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) return json({ error: 'Identifiant requis.' }, 400);
    const deleted = await deleteAdminAlert(id);
    if (!deleted) return json({ error: 'Alerte introuvable.' }, 404);
    return json({ deleted: true });
  } catch (error) {
    return handleError(error);
  }
}
