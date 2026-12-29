import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { importReliefWebRdcJobs } from '@/lib/redaction/rh/emploi-ingest';

export async function POST(request: Request) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    const user = await requireRhPermission('hr_manage');
    const body = (await readBody(request, 4_096).catch(() => ({}))) as { limit?: number };
    const result = await importReliefWebRdcJobs(
      user.email || user.username || 'rh',
      body.limit ?? 15,
    );
    return json(result);
  } catch (error) {
    if (error instanceof Error && error.message.includes('ReliefWeb')) {
      return json({ error: error.message }, 502);
    }
    return handleError(error);
  }
}
