import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { processSignatureImport, type CvSignatureInk, type CvSignatureWeight } from '@/lib/redaction/rh/cv-signature-import';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Conversion d'une photo ou d'un scan de signature en PNG transparent, sur notre serveur
 * (sharp) : aucune signature n'est envoyée à un service extérieur. Le collaborateur valide
 * toujours l'aperçu avant/après (damier) et le réglage « plus fin / plus épais ».
 */
export async function POST(request: Request) {
  try {
    await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let raw: unknown;
    try { raw = await readBody(request, 11_000_000); } catch { return json({ error: 'Image trop lourde (8 Mo maximum).' }, 400); }
    const v = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    const ink: CvSignatureInk = v.ink === 'noire' || v.ink === 'bleue' ? v.ink : 'originale';
    const weight: CvSignatureWeight = v.weight === 'fin' || v.weight === 'epais' ? v.weight : 'normal';
    const result = await processSignatureImport(v.image, { ink, weight });
    if (!result) return json({ error: 'Image illisible : utilisez un PNG ou JPEG de signature (8 Mo maximum).' }, 400);
    return json(result);
  } catch (error) { return handleError(error); }
}