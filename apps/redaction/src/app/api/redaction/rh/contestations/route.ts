import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { isUuid } from '@/lib/redaction/rh/activities';
import { disputeText, forwardNoteText, isDisputeCategory } from '@/lib/redaction/rh/disputes';
import {
  answerDispute,
  closeDisputeAsRh,
  forwardChatMessageToDispute,
  getDisputeById,
  listAllDisputes,
  listDisputes,
  listOpenDisputes,
  reopenDisputeAsRh,
  replyDisputeAsRh,
} from '@/lib/redaction/rh/database';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { loadRhMessageLimits, RH_MESSAGE_BODY_MAX_BYTES } from '@/lib/redaction/rh/message-limits';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireRhPermission('access_manage');
    if (!(await getRhFlags()).disputesEnabled) return json({ error: 'Contestations désactivées.' }, 503);
    const params = new URL(request.url).searchParams;
    const { disputeMaxChars } = await loadRhMessageLimits();
    const disputeId = params.get('id');
    if (disputeId) {
      if (!isUuid(disputeId)) return json({ error: 'Dossier invalide.' }, 400);
      const dispute = await getDisputeById(disputeId);
      if (!dispute) return json({ error: 'Dossier introuvable.' }, 404);
      return json({ dispute, maxChars: disputeMaxChars });
    }
    const status = params.get('status');
    if (status === 'open' && !params.has('collaboratorId')) {
      return json({ disputes: await listOpenDisputes(), maxChars: disputeMaxChars });
    }
    if ((status === 'all' || status === 'closed') && !params.has('collaboratorId')) {
      return json({ disputes: await listAllDisputes(status), maxChars: disputeMaxChars });
    }
    const id = params.get('collaboratorId');
    if (!isUuid(id)) return json({ error: 'Collaborateur invalide.' }, 400);
    return json({ disputes: await listDisputes(id), maxChars: disputeMaxChars });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRhPermission('access_manage');
    if (!(await getRhFlags()).disputesEnabled) return json({ error: 'Contestations désactivées.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Requête invalide.' }, 400);
    const v = body as Record<string, unknown>;
    if (v.action !== 'forward_chat' || !isUuid(v.chatMessageId)) {
      return json({ error: 'Message Chat RH invalide.' }, 400);
    }
    const targetDisputeId = v.disputeId === undefined || v.disputeId === null || v.disputeId === '' ? null : v.disputeId;
    if (targetDisputeId !== null && !isUuid(targetDisputeId)) {
      return json({ error: 'Dossier cible invalide.' }, 400);
    }
    if (v.category !== undefined && v.category !== null && !isDisputeCategory(v.category)) {
      return json({ error: 'Sujet invalide.' }, 400);
    }
    const note = forwardNoteText(v.note);
    if (typeof v.note === 'string' && v.note.trim().length > 0 && !note) {
      return json({ error: 'Note de transfert invalide (max 500 caractères).' }, 400);
    }
    const res = await forwardChatMessageToDispute({
      chatMessageId: v.chatMessageId,
      targetDisputeId,
      category: isDisputeCategory(v.category) ? v.category : 'autre',
      reopen: v.reopen === true,
      note,
      actor: user.email,
    });
    if (!res.ok) return json({ error: res.reason || 'Transfert impossible.' }, 409);
    return json(
      {
        ok: true,
        dispute: res.dispute,
        reopened: res.reopened ?? false,
        created: res.created ?? false,
        emailed: res.emailed ?? false,
      },
      res.created ? 201 : 200,
    );
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireRhPermission('access_manage');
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
      return json({ error: 'Vérifiez le dossier et la version.' }, 400);
    }

    if (v.action === 'reply') {
      const response = disputeText(v.response, disputeMaxChars);
      if (!response) return json({ error: `Vérifiez la réponse (1 à ${disputeMaxChars.toLocaleString('fr-FR')} caractères).` }, 400);
      const close = v.close === true;
      const res = await replyDisputeAsRh(v.id, Number(v.version), response, user.email, close);
      if (!res.ok) return json({ error: 'Dossier indisponible, déjà fermé ou propre dossier.' }, 409);
      return json({ ok: true, dispute: res.dispute, emailed: res.emailed ?? false });
    }

    if (v.action === 'close') {
      const hasNote = typeof v.response === 'string' && v.response.trim().length > 0;
      const closingNote = hasNote ? disputeText(v.response, disputeMaxChars) : null;
      if (hasNote && !closingNote) return json({ error: 'Vérifiez le message de clôture.' }, 400);
      const res = await closeDisputeAsRh(v.id, Number(v.version), user.email, closingNote);
      if (!res.ok) return json({ error: 'Dossier indisponible, déjà fermé ou propre dossier.' }, 409);
      return json({ ok: true, dispute: res.dispute, emailed: res.emailed ?? false });
    }

    if (v.action === 'reopen') {
      const hasNote = typeof v.response === 'string' && v.response.trim().length > 0;
      const reopenNote = hasNote ? disputeText(v.response, disputeMaxChars) : null;
      if (hasNote && !reopenNote) return json({ error: 'Vérifiez la note de réouverture.' }, 400);
      const res = await reopenDisputeAsRh(v.id, Number(v.version), user.email, reopenNote);
      if (!res.ok) return json({ error: 'Dossier indisponible, déjà ouvert ou propre dossier.' }, 409);
      return json({ ok: true, dispute: res.dispute, emailed: res.emailed ?? false });
    }

    // Compatibilité avec les appels historiques sans `action`.
    const response = disputeText(v.response, disputeMaxChars);
    if (!response) return json({ error: 'Vérifiez la réponse et la version.' }, 400);
    if (!(await answerDispute(v.id, Number(v.version), response, user.email))) {
      return json({ error: 'Contestation indisponible, déjà traitée ou propre dossier.' }, 409);
    }
    return json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
