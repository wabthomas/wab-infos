import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { saveProfileExtras } from '@/lib/redaction/rh/profile-extras-db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'Requête invalide.' }, 400);
    }
    const payload = body as Record<string, unknown>;
    const person = await getMyCollaborator(principal).catch(() => null);
    await saveProfileExtras(
      principal,
      {
        username: payload.username,
        bioInfo: payload.bioInfo,
        phone: payload.phone,
        coverPreset: payload.coverPreset,
        coverDataUrl: payload.coverDataUrl,
        socialLinks: payload.socialLinks,
      },
      person?.id ?? null,
    );
    return json({ ok: true });
  } catch (error) {
    if (error instanceof Error && /couverture invalide/i.test(error.message)) {
      return json({ error: error.message }, 400);
    }
    return handleError(error);
  }
}
