import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { createCvDocument, getMyCvOverview } from '@/lib/redaction/rh/cv-db';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Vue d'ensemble du collaborateur : CV, demandes ouvertes, corrections, signature du dossier. */
export async function GET() {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    const overview = await getMyCvOverview(principal);
    if (!overview) return json({ error: 'Aucune fiche RH liée à ce compte.' }, 404);
    return json(overview);
  } catch (error) { return handleError(error); }
}

/** Création d'un CV : administratif (un par langue) ou libre (4 au maximum). */
export async function POST(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try { body = await readBody(request, 4096); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const v = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    const kind = v.kind === 'libre' || v.kind === 'administratif' ? v.kind : null;
    const language = v.language === 'fr' || v.language === 'en' ? v.language : null;
    if (!kind || !language) return json({ error: 'Type de CV ou langue invalide.' }, 400);
    const result = await createCvDocument(principal, kind, language);
    if ('error' in result) return json({ error: result.error }, 409);
    return json(result, 201);
  } catch (error) { return handleError(error); }
}