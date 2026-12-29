import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import {
  createAdminEmployer,
  listAdminEmployers,
} from '@/lib/redaction/rh/emploi-db';
import type { EmploiEmployerInput } from '@/lib/redaction/rh/emploi-types';

export async function GET() {
  try {
    await requireRhPermission('team_read');
    return json({ employers: await listAdminEmployers() });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    await requireRhPermission('hr_manage');
    const body = (await readBody(request, 64_000)) as EmploiEmployerInput;
    const employer = await createAdminEmployer(body);
    return json({ employer }, 201);
  } catch (error) {
    if (error instanceof Error && error.message.includes('obligatoire')) {
      return json({ error: error.message }, 400);
    }
    return handleError(error);
  }
}
