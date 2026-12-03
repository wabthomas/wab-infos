import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getCollaboratorCvDossier } from '@/lib/redaction/rh/cv-db';
import { json, handleError } from '@/lib/redaction/rh/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Dossier CV vu par la RH (team_read) : versions figées, demandes et pièces. Le brouillon n'est jamais exposé. */
export async function GET(request: Request) {
  try {
    const actor = await requireRhPermission('team_read');
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    const collaboratorId = new URL(request.url).searchParams.get('collaboratorId') ?? '';
    const dossier = await getCollaboratorCvDossier({ email: actor.email }, collaboratorId);
    if (!dossier) return json({ error: 'Collaborateur introuvable.' }, 404);
    return json(dossier);
  } catch (error) { return handleError(error); }
}