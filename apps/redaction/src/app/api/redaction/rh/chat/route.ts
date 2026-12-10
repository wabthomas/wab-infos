import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { pushRhChatMessage } from '@/lib/redaction/rh/chat-push';
import { isUuid, listRhInbox, listRhThread, rhChatAccess, saveRhChatMessage } from '@/lib/redaction/rh/chat-rh';

export const dynamic = 'force-dynamic';

/** Boîte de réception RH : les demandes adressées au service par les collaborateurs. */
export async function GET(request: Request) {
  try {
    const capabilities = await getRhCapabilities();
    if (!capabilities.teamRead) return json({ error: 'Accès RH refusé.' }, 403);
    const person = await getMyCollaborator(await requireRhPrincipal());
    if (!person) return json({ error: 'Dossier RH indisponible.' }, 403);
    if (!(await getRhFlags()).chatEnabled) return json({ error: 'Chat RH désactivé.' }, 503);
    const roomId = new URL(request.url).searchParams.get('room');
    if (!roomId) return json({ rooms: await listRhInbox(capabilities), currentId: person.id });
    if (!isUuid(roomId)) return json({ error: 'Conversation invalide.' }, 400);
    const access = await rhChatAccess(person.id, capabilities, roomId);
    if (!access?.rh) return json({ error: 'Conversation indisponible.' }, 404);
    return json({ roomId, currentId: person.id, messages: await listRhThread(roomId, person.id) });
  } catch (error) {
    return handleError(error);
  }
}

/** Réponse du service RH dans le fil du collaborateur. */
export async function POST(request: Request) {
  try {
    const capabilities = await getRhCapabilities();
    if (!capabilities.teamRead) return json({ error: 'Accès RH refusé.' }, 403);
    const person = await getMyCollaborator(await requireRhPrincipal());
    if (!person) return json({ error: 'Dossier RH indisponible.' }, 403);
    if (!(await getRhFlags()).chatEnabled) return json({ error: 'Chat RH désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try { body = await readBody(request); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const data = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    const roomId = data.roomId;
    const text = typeof data.body === 'string' ? data.body.trim() : '';
    if (!isUuid(roomId) || !text || text.length > 4000) return json({ error: 'Message vide ou trop long.' }, 400);
    const access = await rhChatAccess(person.id, capabilities, roomId);
    if (!access?.rh) return json({ error: 'Conversation indisponible.' }, 404);
    if (data.replyTo !== undefined && data.replyTo !== null && !isUuid(data.replyTo)) return json({ error: 'Réponse invalide.' }, 400);
    const saved = await saveRhChatMessage({ roomId, senderId: person.id, asRh: true, body: text, replyTo: typeof data.replyTo === 'string' ? data.replyTo : null });
    if ('error' in saved) return json({ error: saved.error }, 404);
    await pushRhChatMessage(saved.recipients);
    return json({ id: saved.id }, 201);
  } catch (error) {
    return handleError(error);
  }
}
