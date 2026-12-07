import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { handleError, json } from '@/lib/redaction/rh/api';
import { listMonthlyReportDeliveries } from '@/lib/redaction/rh/monthly-report-db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    await requireRhPermission('access_manage');
    const params = new URL(request.url).searchParams;
    const collaboratorId = params.get('collaboratorId') ?? '';
    const reportId = params.get('reportId');
    if (!UUID.test(collaboratorId)) return json({ error: 'Collaborateur invalide.' }, 400);
    if (reportId !== null && !UUID.test(reportId)) return json({ error: 'Rapport invalide.' }, 400);
    return json({ deliveries: await listMonthlyReportDeliveries(collaboratorId, reportId) });
  } catch (error) { return handleError(error); }
}
