import { handleError, json } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { listAdminApplications, listAdminJobs } from '@/lib/redaction/rh/emploi-db';

export async function GET(request: Request) {
  try {
    await requireRhPermission('team_read');
    const url = new URL(request.url);
    const jobId = url.searchParams.get('jobId') || undefined;
    const status = url.searchParams.get('status') || undefined;
    const q = url.searchParams.get('q') || undefined;

    const [applications, jobs] = await Promise.all([
      listAdminApplications({ jobId, status, q }),
      listAdminJobs({}),
    ]);

    return json({
      applications,
      jobs: jobs.map((j) => ({ id: j.id, title: j.title, slug: j.slug })),
    });
  } catch (error) {
    return handleError(error);
  }
}
