import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { markCvAttachmentSeen } from '@/lib/redaction/rh/cv-db';
import { json, handleError, validOrigin } from '@/lib/redaction/rh/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** « Pièce vue » par la RH (hr_manage) : la pièce est notée « Justifié » dans le dossier. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRhPermission('hr_manage');
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { id } = await params;
    if (!(await markCvAttachmentSeen({ email: actor.email }, id))) return json({ error: 'Pièce déjà vue ou introuvable.' }, 409);
    return json({ ok: true });
  } catch (error) { return handleError(error); }
}