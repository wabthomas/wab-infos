import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import {
  createAdminJob,
  getEmploiAdminDashboard,
  listAdminEmployers,
  listAdminJobs,
  listPublicCategories,
} from '@/lib/redaction/rh/emploi-db';
import type { EmploiJobInput } from '@/lib/redaction/rh/emploi-types';

export async function GET(request: Request) {
  try {
    await requireRhPermission('team_read');
    const url = new URL(request.url);
    const status = url.searchParams.get('status') || undefined;
    const q = url.searchParams.get('q') || undefined;

    const [jobs, dashboard, categories, employers] = await Promise.all([
      listAdminJobs({ status, q }),
      getEmploiAdminDashboard(),
      listPublicCategories(),
      listAdminEmployers(),
    ]);

    return json({ jobs, dashboard, categories, employers });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    const user = await requireRhPermission('hr_manage');
    const body = (await readBody(request, 256_000)) as EmploiJobInput;
    const created = await createAdminJob(body, user.email || user.username || 'rh');
    return json({ job: created }, 201);
  } catch (error) {
    if (error instanceof Error && error.message.includes('obligatoire')) {
      return json({ error: error.message }, 400);
    }
    return handleError(error);
  }
}
