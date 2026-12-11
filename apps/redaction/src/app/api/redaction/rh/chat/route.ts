import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { resolveChatIdentity } from '@/lib/redaction/rh/chat-identity';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { db } from '@/lib/redaction/rh/database';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { pushRhChatMessage } from '@/lib/redaction/rh/chat-push';
import { ensureRhThread, isUuid, listRhInbox, listRhThread, rhChatAccess, saveRhChatMessage } from '@/lib/redaction/rh/chat-rh';
import { purgeEphemeralChat } from '@/lib/redaction/rh/chat-ephemeral';
import { unreadByRoom } from '@/lib/redaction/rh/chat-unread';
import { loadRhMessageLimits, RH_MESSAGE_BODY_MAX_BYTES } from '@/lib/redaction/rh/message-limits';

export const dynamic = 'force-dynamic';

/** Boîte de réception RH : les demandes adressées au service par les collaborateurs. */
export async function GET(request: Request) {
  try {
    const capabilities = await getRhCapabilities();
    if (!capabilities.teamRead) return json({ error: 'Accès RH refusé.' }, 403);
    const person = (await resolveChatIdentity()).person;
    if (!person) return json({ error: 'Dossier RH indisponible.' }, 403);
    const flags = await getRhFlags();
    if (!flags.chatEnabled) return json({ error: 'Chat RH désactivé.' }, 503);
    const canForwardToDisputes = capabilities.accessManage && flags.disputesEnabled;
    const { chatMaxChars } = await loadRhMessageLimits();
    await purgeEphemeralChat();
    const roomId = new URL(request.url).searchParams.get('room');
    if (!roomId) {
      const [rooms, unread] = await Promise.all([listRhInbox(capabilities), unreadByRoom(person.id)]);
      return json({
        rooms: rooms.map((room) => ({ ...room, unread: unread.rooms.find((item) => item.roomId === room.id)?.count ?? 0 })),
        currentId: person.id,
        unreadTotal: unread.total,
        canForwardToDisputes,
        maxChars: chatMaxChars,
      });
    }
    if (!isUuid(roomId)) return json({ error: 'Conversation invalide.' }, 400);
    const access = await rhChatAccess(person.id, capabilities, roomId);
    if (!access?.rh) return json({ error: 'Conversation indisponible.' }, 404);
    const thread = await listRhThread(roomId, person.id);
    const unread = await db().query(`SELECT count(*)::int AS count FROM redaction_rh.chat_messages m
      WHERE m.room_id=$1 AND m.sender_id<>$2 AND m.created_at > COALESCE((SELECT read_at FROM redaction_rh.chat_room_reads WHERE room_id=$1 AND collaborator_id=$2),to_timestamp(0))`,
      [roomId, person.id]).catch(() => ({ rows: [{ count: 0 }] }));
    return json({ roomId, currentId: person.id, messages: thread, unreadBefore: unread.rows[0]?.count ?? 0, canForwardToDisputes, maxChars: chatMaxChars });
  } catch (error) {
    return handleError(error);
  }
}

/** Réponse du service RH dans le fil du collaborateur. */
export async function POST(request: Request) {
  try {
    const capabilities = await getRhCapabilities();
    if (!capabilities.teamRead) return json({ error: 'Accès RH refusé.' }, 403);
    const person = (await resolveChatIdentity()).person;
    if (!person) return json({ error: 'Dossier RH indisponible.' }, 403);
    if (!(await getRhFlags()).chatEnabled) return json({ error: 'Chat RH désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { chatMaxChars } = await loadRhMessageLimits();
    const maxBytes = Math.max(RH_MESSAGE_BODY_MAX_BYTES, chatMaxChars * 4 + 4096);
    let body: unknown;
    try { body = await readBody(request, maxBytes); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const data = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    if (data.action === 'start_rh_thread') {
      if (!isUuid(data.collaboratorId)) return json({ error: 'Collaborateur invalide.' }, 400);
      const exists = await db().query(`SELECT 1 FROM redaction_rh.collaborators c WHERE c.id=$1 AND NOT c.archived`, [data.collaboratorId]);
      if (!exists.rowCount) return json({ error: 'Collaborateur indisponible.' }, 404);
      const createdId = await ensureRhThread(data.collaboratorId);
      if (!createdId) return json({ error: 'Aucun interlocuteur RH disponible.' }, 503);
      return json({ room: { id: createdId } });
    }
    const roomId = data.roomId;
    const text = typeof data.body === 'string' ? data.body.trim() : '';
    if (!isUuid(roomId) || !text || text.length > chatMaxChars) return json({ error: `Message vide ou trop long (max ${chatMaxChars.toLocaleString('fr-FR')} caractères).` }, 400);
    const access = await rhChatAccess(person.id, capabilities, roomId);
    if (!access?.rh) return json({ error: 'Conversation indisponible.' }, 404);
    if (data.replyTo !== undefined && data.replyTo !== null && !isUuid(data.replyTo)) return json({ error: 'Réponse invalide.' }, 400);
    const saved = await saveRhChatMessage({ roomId, senderId: person.id, asRh: true, body: text, replyTo: typeof data.replyTo === 'string' ? data.replyTo : null, senderEmail: (await requireRhPrincipal()).email });
    if ('error' in saved) return json({ error: saved.error }, 404);
    await pushRhChatMessage(saved.recipients, saved.notice);
    return json({ id: saved.id }, 201);
  } catch (error) {
    return handleError(error);
  }
}
