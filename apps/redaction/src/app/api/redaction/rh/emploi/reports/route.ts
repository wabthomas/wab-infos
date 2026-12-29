import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import {
  listAdminReports,
  updateAdminJob,
  updateAdminReportStatus,
} from '@/lib/redaction/rh/emploi-db';

export async function GET() {
  try {
    await requireRhPermission('team_read');
    return json({ reports: await listAdminReports() });
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    const user = await requireRhPermission('hr_manage');
    const body = (await readBody(request, 8_000)) as {
      id?: string;
      status?: 'OPEN' | 'RESOLVED' | 'DISMISSED';
      archiveJobId?: string;
    };
    if (!body.id || !body.status) {
      return json({ error: 'Identifiant et statut requis.' }, 400);
    }
    const ok = await updateAdminReportStatus(body.id, body.status);
    if (!ok) return json({ error: 'Signalement introuvable.' }, 404);

    if (body.archiveJobId) {
      await updateAdminJob(
        body.archiveJobId,
        { status: 'ARCHIVED' },
        user.email || user.username || 'rh',
      );
    }
    return json({ updated: true });
  } catch (error) {
    return handleError(error);
  }
}
