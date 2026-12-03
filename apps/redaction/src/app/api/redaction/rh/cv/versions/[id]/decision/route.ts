import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { decideCvVersion } from '@/lib/redaction/rh/cv-db';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Décision RH sur une version soumise : validation (référence CV-AAAA-NNNN, QR de vérification,
 * version de référence) ou renvoi pour correction (motif obligatoire, signature retirée).
 * La RH ne modifie jamais le contenu : seule la décision est humaine.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRhPermission('hr_manage');
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { id } = await params;
    let raw: unknown;
    try { raw = await readBody(request, 8192); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const v = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    if (v.decision !== 'valider' && v.decision !== 'renvoi') return json({ error: 'Décision invalide.' }, 400);
    const result = await decideCvVersion({ email: actor.email }, id, v.decision, typeof v.motif === 'string' ? v.motif : undefined, new URL(request.url).origin);
    if (!result.ok) return json({ error: result.error }, 409);
    return json(result);
  } catch (error) { return handleError(error); }
}