import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getCvWorkspace, saveCvDraft } from '@/lib/redaction/rh/cv-db';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { readContractBody } from '@/lib/redaction/rh/contract-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Espace d'édition d'un CV : contenu, versions figées, pièces, signature et complétude. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    const { id } = await params;
    const workspace = await getCvWorkspace(principal, id);
    if (!workspace) return json({ error: 'CV introuvable.' }, 404);
    return json({ workspace });
  } catch (error) { console.error('[cv] GET workspace', error); return handleError(error); }
}

/** Enregistrement automatique du brouillon, avec contrôle de version optimiste. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { id } = await params;
    let raw: unknown;
    try { raw = await readContractBody(request, 600_000); } catch { return json({ error: 'Contenu trop long ou invalide.' }, 400); }
    const v = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    if (!Number.isSafeInteger(v.version) || Number(v.version) < 1) return json({ error: 'Version du brouillon invalide.' }, 400);
    const result = await saveCvDraft(principal, id, v.content, v.settings, Number(v.version));
    if (!result.ok) return json({ error: result.error }, result.error.includes('soumis') ? 409 : 400);
    return json(result);
  } catch (error) { return handleError(error); }
}