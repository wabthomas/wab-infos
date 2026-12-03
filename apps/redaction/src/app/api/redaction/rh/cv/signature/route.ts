import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getPersonalSignature, saveCvSignature } from '@/lib/redaction/rh/cv-db';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Signature du dossier personnel : réutilisable d'un CV à l'autre, remplaçable à tout moment. */
export async function GET() {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    return json({ signature: await getPersonalSignature(principal) });
  } catch (error) { return handleError(error); }
}

/**
 * Enregistrement de la signature validée (dessin, import ou texte). Elle n'est jamais reprise
 * automatiquement ailleurs (contrats, etc.) et reste dans le dossier personnel du collaborateur.
 */
export async function POST(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let raw: unknown;
    try { raw = await readBody(request, 900_000); } catch { return json({ error: 'Signature trop lourde ou requête invalide.' }, 400); }
    const v = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    const result = await saveCvSignature(principal, {
      mode: v.mode,
      image: typeof v.image === 'string' ? v.image : null,
      text: typeof v.text === 'string' ? v.text : null,
    });
    if (!result.ok) return json({ error: result.error }, 400);
    return json({ ...result, signature: await getPersonalSignature(principal) });
  } catch (error) { return handleError(error); }
}