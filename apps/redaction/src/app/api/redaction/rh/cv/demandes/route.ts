import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { listCvQueue, listCvRequests, listCvTracking, remindCvRequest, requestCv } from '@/lib/redaction/rh/cv-db';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Gestion RH : file « À valider », suivi de campagne et demandes (lecture : team_read). */
export async function GET() {
  try {
    const actor = await requireRhPermission('team_read');
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    const [queue, tracking, requests] = await Promise.all([listCvQueue(), listCvTracking(), listCvRequests()]);
    return json({ queue, tracking, requests });
  } catch (error) { return handleError(error); }
}

/** Demande de CV : une personne, une équipe ou tous (hr_manage). Notification in-app, push et e-mail. */
export async function POST(request: Request) {
  try {
    const actor = await requireRhPermission('hr_manage');
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let raw: unknown;
    try { raw = await readBody(request, 8192); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const v = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    const target = (v.target && typeof v.target === 'object' && !Array.isArray(v.target) ? v.target : {}) as Record<string, unknown>;
    const type = target.type === 'team' || target.type === 'all' ? target.type : target.type === 'person' ? 'person' : null;
    if (!type) return json({ error: 'Destinataire invalide.' }, 400);
    const result = await requestCv({ id: actor.id, email: actor.email }, {
      target: { type, id: typeof target.id === 'string' ? target.id : undefined },
      dueDate: v.dueDate === null || v.dueDate === undefined || v.dueDate === '' ? null : String(v.dueDate),
      message: typeof v.message === 'string' ? v.message : '',
    });
    if (!result.ok) return json({ error: result.error }, 400);
    return json(result, 201);
  } catch (error) { return handleError(error); }
}

/** Relance manuelle d'une demande ouverte : notification seulement, jamais de sanction. */
export async function PATCH(request: Request) {
  try {
    const actor = await requireRhPermission('hr_manage');
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let raw: unknown;
    try { raw = await readBody(request, 4096); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const v = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    if (v.action !== 'relancer' || typeof v.requestId !== 'string') return json({ error: 'Action invalide.' }, 400);
    const result = await remindCvRequest({ email: actor.email }, v.requestId);
    if (!result.ok) return json({ error: result.error }, 409);
    return json(result);
  } catch (error) { return handleError(error); }
}
