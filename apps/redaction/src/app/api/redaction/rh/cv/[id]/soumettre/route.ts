import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { submitCv } from '@/lib/redaction/rh/cv-db';
import { json, handleError, validOrigin } from '@/lib/redaction/rh/api';
import { readContractBody } from '@/lib/redaction/rh/contract-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Soumission signée et certifiée d'un CV administratif : le contenu est figé (copie + empreinte),
 * la signature est gelée dans la version, la demande RH passe à « répondue » et la gestion est alertée.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { id } = await params;
    let raw: unknown;
    try { raw = await readContractBody(request, 900_000); } catch { return json({ error: 'Requête invalide ou signature trop lourde.' }, 400); }
    const v = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    if (!Number.isSafeInteger(v.version) || Number(v.version) < 1) return json({ error: 'Version du brouillon invalide.' }, 400);
    const signature = (v.signature && typeof v.signature === 'object' && !Array.isArray(v.signature) ? v.signature : {}) as Record<string, unknown>;
    const result = await submitCv(principal, id, Number(v.version), {
      certify: v.certify === true,
      place: typeof v.place === 'string' ? v.place : '',
      date: typeof v.date === 'string' ? v.date : '',
      signature: {
        mode: signature.mode as 'dessin' | 'import' | 'texte',
        image: typeof signature.image === 'string' ? signature.image : null,
        text: typeof signature.text === 'string' ? signature.text : null,
      },
    });
    if (!result.ok) return json({ error: result.error }, 409);
    return json(result, 201);
  } catch (error) { return handleError(error); }
}