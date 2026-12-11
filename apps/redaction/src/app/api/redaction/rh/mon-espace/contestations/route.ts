import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { isUuid } from '@/lib/redaction/rh/activities';
import { disputeText, validateDispute } from '@/lib/redaction/rh/disputes';
import {
  cancelMyDispute,
  closeMyDispute,
  createMyDispute,
  getMyCollaborator,
  listMyDisputes,
  replyMyDispute,
} from '@/lib/redaction/rh/database';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { loadRhMessageLimits, RH_MESSAGE_BODY_MAX_BYTES } from '@/lib/redaction/rh/message-limits';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).disputesEnabled) return json({ error: 'Contestations désactivées.' }, 503);
    if (!(await getMyCollaborator(principal))) return json({ error: 'Dossier indisponible.' }, 403);
    const [disputes, limits] = await Promise.all([listMyDisputes(principal), loadRhMessageLimits()]);
    return json({ disputes, maxChars: limits.disputeMaxChars });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).disputesEnabled) return json({ error: 'Contestations désactivées.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { disputeMaxChars } = await loadRhMessageLimits();
    const maxBytes = Math.max(RH_MESSAGE_BODY_MAX_BYTES, disputeMaxChars * 4 + 4096);
    let body: unknown;
    try {
      body = await readBody(request, maxBytes);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    const input = validateDispute(body, disputeMaxChars);
    if (!input) return json({ error: `Vérifiez le sujet et le message (1 à ${disputeMaxChars.toLocaleString('fr-FR')} caractères).` }, 400);
    const dispute = await createMyDispute(principal, input);
    if (!dispute) return json({ error: 'Dossier indisponible.' }, 409);
    return json({ dispute }, 201);
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).disputesEnabled) return json({ error: 'Contestations désactivées.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { disputeMaxChars } = await loadRhMessageLimits();
    const maxBytes = Math.max(RH_MESSAGE_BODY_MAX_BYTES, disputeMaxChars * 4 + 4096);
    let body: unknown;
    try {
      body = await readBody(request, maxBytes);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Requête invalide.' }, 400);
    const v = body as Record<string, unknown>;
    if (!isUuid(v.id) || !Number.isSafeInteger(v.version) || Number(v.version) < 1) {
      return json({ error: 'Requête invalide.' }, 400);
    }

    if (v.action === 'reply') {
      const message = disputeText(v.message, disputeMaxChars);
      if (!message) return json({ error: `Vérifiez votre message (1 à ${disputeMaxChars.toLocaleString('fr-FR')} caractères).` }, 400);
      const dispute = await replyMyDispute(principal, v.id, Number(v.version), message);
      if (!dispute) return json({ error: 'Dossier fermé, introuvable ou actualisation requise.' }, 409);
      return json({ ok: true, dispute });
    }

    if (v.action === 'close') {
      const dispute = await closeMyDispute(principal, v.id, Number(v.version));
      if (!dispute) return json({ error: 'Dossier déjà fermé ou actualisation requise.' }, 409);
      return json({ ok: true, dispute });
    }

    if (v.action === 'cancel') {
      if (!(await cancelMyDispute(principal, v.id, Number(v.version)))) {
        return json({ error: 'Contestation indisponible ou déjà traitée.' }, 409);
      }
      return json({ ok: true });
    }

    return json({ error: 'Action invalide.' }, 400);
  } catch (error) {
    return handleError(error);
  }
}
