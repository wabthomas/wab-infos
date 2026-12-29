import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { importFromOfficialSource } from '@/lib/redaction/rh/emploi-ingest';

export async function POST(request: Request) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    const user = await requireRhPermission('hr_manage');
    const body = (await readBody(request, 4_096).catch(() => ({}))) as { limit?: number };
    const summary = await importFromOfficialSource('all', user.email || user.username || 'rh', {
      limit: body.limit ?? 10,
    });
    return json({
      imported: summary.totalImported,
      skipped: summary.totalSkipped,
      totalFetched: summary.results.reduce((s, r) => s + r.fetched, 0),
      results: summary.results,
    });
  } catch (error) {
    return handleError(error);
  }
}
