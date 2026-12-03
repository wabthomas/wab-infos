import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { logCvVersionAction, getVersionForManager, getVersionForOwner } from '@/lib/redaction/rh/cv-db';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Version figée d'un CV : consultation par son propriétaire ou par la RH (team_read).
 * La consultation côté RH est journalisée ; le téléchargement côté RH aussi.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    const { id } = await params;
    const owned = await getVersionForOwner(principal, id);
    if (owned) return json({ version: owned, manager: false });
    const capabilities = await getRhCapabilities().catch(() => null);
    if (!capabilities?.teamRead) return json({ error: 'Version introuvable.' }, 404);
    const version = await getVersionForManager({ email: principal.email }, id);
    if (!version) return json({ error: 'Version introuvable.' }, 404);
    return json({ version, manager: true });
  } catch (error) { return handleError(error); }
}

/** Téléchargement d'une version : journalisé quand c'est la RH qui télécharge. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { id } = await params;
    let raw: unknown;
    try { raw = await readBody(request, 4096); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const v = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    if (v.action !== 'telechargement') return json({ error: 'Action invalide.' }, 400);
    const owned = await getVersionForOwner(principal, id);
    if (owned) {
      // Le collaborateur télécharge son propre CV : pas d'entrée au journal RH.
      return json({ ok: true });
    }
    const capabilities = await getRhCapabilities().catch(() => null);
    if (!capabilities?.teamRead) return json({ error: 'Version introuvable.' }, 404);
    await logCvVersionAction({ email: principal.email }, id, 'cv_telechargement');
    return json({ ok: true });
  } catch (error) { return handleError(error); }
}