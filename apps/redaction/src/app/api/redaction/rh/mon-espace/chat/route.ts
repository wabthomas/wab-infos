import { randomUUID } from 'node:crypto';
import { resolveChatIdentity, CHAT_ACT_AS_COOKIE } from '@/lib/redaction/rh/chat-identity';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { db } from '@/lib/redaction/rh/database';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { pushRhChatMessage } from '@/lib/redaction/rh/chat-push';
import { rhChatRoomNotice } from '@/lib/redaction/rh/chat-notify';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { ensureRhThread } from '@/lib/redaction/rh/chat-rh';
import { purgeEphemeralChat } from '@/lib/redaction/rh/chat-ephemeral';
import { linkPreview } from '@/lib/redaction/rh/chat-links';
import { loadRhMessageLimits, RH_MESSAGE_BODY_MAX_BYTES } from '@/lib/redaction/rh/message-limits';

export const dynamic = 'force-dynamic';

const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

async function canAccess(client: any, room: string, person: string) {
  const result = await client.query(`SELECT 1 FROM redaction_rh.chat_rooms r
    WHERE r.id=$1 AND (r.kind='group' OR EXISTS(SELECT 1 FROM redaction_rh.chat_room_members m WHERE m.room_id=r.id AND m.collaborator_id=$2))`,
    [room, person]);
  return !!result.rowCount;
}

/** Le fil adressé au service RH : une seule entrée, distincte des contacts. */
async function rhThread(client: any, person: string) {
  const result = await client.query(`SELECT r.id FROM redaction_rh.chat_rooms r
    JOIN redaction_rh.chat_room_members m ON m.room_id=r.id AND m.collaborator_id=$1
    WHERE r.kind='private' AND r.private_key LIKE 'rh:%'
    ORDER BY r.created_at DESC LIMIT 1`, [person]);
  return (result.rows[0]?.id as string) ?? null;
}

/**
 * Lecture d'un fil : soit les conversations, soit les messages d'une pièce.
 * Le super-admin sans fiche RH propre rebascule sur un gestionnaire RH mémorisé
 * dans un cookie (`redaction_rh_chat_as`) ; sans bascule, il reçoit la liste des
 * comptes qu'il peut consulter pour choisir.
 */
export async function GET(request: Request) {
  try {
    const identity = await resolveChatIdentity();
    if (!identity.person && !identity.superAdmin) return json({ error: 'Dossier RH indisponible.' }, 403);
    const flags = await getRhFlags();
    if (!flags.chatEnabled) return json({ error: 'Chat RH désactivé.' }, 503);
    const canForwardToDisputes = flags.disputesEnabled
      ? await getRhCapabilities().then((c) => c.accessManage).catch(() => false)
      : false;
    const { chatMaxChars } = await loadRhMessageLimits();
    const person = identity.person;
    const base = { superAdmin: identity.superAdmin, actingAs: identity.actingAs, targets: identity.targets, own: identity.own, canForwardToDisputes, maxChars: chatMaxChars };
    if (!person) return json({ rooms: [], people: [], currentId: null, ...base });

    await purgeEphemeralChat();
    const client = await db().connect();
    try {
      await client.query(`INSERT INTO redaction_rh.chat_presence(collaborator_id,last_seen) VALUES($1,now())
        ON CONFLICT(collaborator_id) DO UPDATE SET last_seen=now()`, [person.id]);
      const roomId = new URL(request.url).searchParams.get('room');
      if (!roomId) {
        const [rooms, people, thread] = await Promise.all([
          client.query(`SELECT r.id,
              CASE WHEN r.kind='private' THEN COALESCE((SELECT c.first_name||' '||c.last_name FROM redaction_rh.chat_room_members x JOIN redaction_rh.collaborators c ON c.id=x.collaborator_id WHERE x.room_id=r.id AND x.collaborator_id<>$1 LIMIT 1),'Discussion privée') ELSE r.title END AS title,
              r.kind,
              CASE WHEN r.kind='private' THEN (SELECT x.collaborator_id FROM redaction_rh.chat_room_members x WHERE x.room_id=r.id AND x.collaborator_id<>$1 LIMIT 1) ELSE NULL END AS "photoId",
              (SELECT max(m.created_at) FROM redaction_rh.chat_messages m WHERE m.room_id=r.id) AS "lastMessageAt",
              (SELECT CASE WHEN length(trim(m.body))>0 THEN m.body WHEN m.file_name IS NOT NULL THEN 'Pièce jointe : '||m.file_name ELSE NULL END
                FROM redaction_rh.chat_messages m WHERE m.room_id=r.id ORDER BY m.created_at DESC LIMIT 1) AS "lastBody",
              r.expires_at AS "expiresAt",
              COALESCE((SELECT count(*)::int FROM redaction_rh.chat_messages um
                LEFT JOIN redaction_rh.chat_room_reads ur ON ur.room_id=um.room_id AND ur.collaborator_id=$1
                WHERE um.room_id=r.id AND um.sender_id<>$1 AND (ur.read_at IS NULL OR um.created_at>ur.read_at)),0) AS unread
            FROM redaction_rh.chat_rooms r
            WHERE r.kind='group' OR EXISTS(SELECT 1 FROM redaction_rh.chat_room_members rm WHERE rm.room_id=r.id AND rm.collaborator_id=$1)
            ORDER BY r.kind DESC,r.created_at DESC`, [person.id]),
          client.query(`SELECT c.id,c.first_name AS "firstName",c.last_name AS "lastName",c.job_title AS "jobTitle" FROM redaction_rh.collaborators c
            WHERE c.id<>$1 AND NOT c.archived AND EXISTS(SELECT 1 FROM redaction_rh.account_links l WHERE l.collaborator_id=c.id)
            ORDER BY c.first_name,c.last_name LIMIT 500`, [person.id]),
          rhThread(client, person.id),
        ]);
        return json({ rooms: rooms.rows, people: people.rows, currentId: person.id, rhRoom: thread, ...base });
      }
      if (!uuid(roomId) || !await canAccess(client, roomId, person.id)) return json({ error: 'Conversation indisponible.' }, 404);
      const receiptsReady = (await client.query("SELECT to_regclass('redaction_rh.chat_room_reads') IS NOT NULL AS ready")).rows[0].ready;
      const readSql = receiptsReady
        ? `CASE WHEN m.sender_id=$2 THEN CASE WHEN EXISTS(SELECT 1 FROM redaction_rh.chat_rooms WHERE id=m.room_id AND kind='private') THEN
            NOT EXISTS(SELECT 1 FROM redaction_rh.chat_room_members member LEFT JOIN redaction_rh.chat_room_reads read ON read.room_id=m.room_id AND read.collaborator_id=member.collaborator_id
              WHERE member.room_id=m.room_id AND member.collaborator_id<>m.sender_id AND (read.read_at IS NULL OR read.read_at<m.created_at))
          ELSE NOT EXISTS(SELECT 1 FROM redaction_rh.collaborators recipient JOIN redaction_rh.account_links link ON link.collaborator_id=recipient.id
            LEFT JOIN redaction_rh.chat_room_reads read ON read.room_id=m.room_id AND read.collaborator_id=recipient.id
            WHERE NOT recipient.archived AND recipient.id<>m.sender_id AND (read.read_at IS NULL OR read.read_at<m.created_at)) END
          ELSE false END AS "read"`
        : 'false AS "read"';
      const [messages, presence, room] = await Promise.all([
        client.query(`SELECT m.id,m.sender_id AS "senderId",m.body,m.reply_to AS "replyTo",m.created_at AS "createdAt",m.file_name AS "fileName",m.file_mime AS "fileMime",
            m.file_expires_at AS "fileExpiresAt",
            s.first_name AS "firstName",s.last_name AS "lastName",
            EXISTS(SELECT 1 FROM redaction_rh.role_grants gr WHERE gr.collaborator_id=m.sender_id) AS rh,
            r.body AS "replyBody",r.sender_id AS "replySenderId",${readSql}
          FROM redaction_rh.chat_messages m
          JOIN redaction_rh.collaborators s ON s.id=m.sender_id
          LEFT JOIN redaction_rh.chat_messages r ON r.id=m.reply_to
          WHERE m.room_id=$1 ORDER BY m.created_at DESC LIMIT 100`, [roomId, person.id]),
        // Dans le groupe, la présence couvre toute la rédaction, pas seulement les membres déclarés.
        client.query(`SELECT c.id,c.first_name AS "firstName",c.last_name AS "lastName",
            (p.last_seen>now()-interval '45 seconds') AS online,(p.typing_until>now() AND p.typing_room=$1) AS typing
          FROM redaction_rh.chat_room_members rm
          JOIN redaction_rh.collaborators c ON c.id=rm.collaborator_id
          LEFT JOIN redaction_rh.chat_presence p ON p.collaborator_id=c.id
          WHERE rm.room_id=$1 AND c.id<>$2
          UNION ALL
          SELECT c.id,c.first_name AS "firstName",c.last_name AS "lastName",
            (p.last_seen>now()-interval '45 seconds') AS online,(p.typing_until>now() AND p.typing_room=$1) AS typing
          FROM redaction_rh.chat_rooms r
          JOIN redaction_rh.collaborators c ON c.id<>$2
          JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
          LEFT JOIN redaction_rh.chat_presence p ON p.collaborator_id=c.id
          WHERE r.id=$1 AND r.kind='group' AND NOT c.archived`, [roomId, person.id]),
        client.query(`SELECT r.title,r.kind,r.expires_at AS "expiresAt",
            CASE WHEN r.kind='private' THEN (SELECT x.collaborator_id FROM redaction_rh.chat_room_members x WHERE x.room_id=r.id AND x.collaborator_id<>$2 LIMIT 1) ELSE NULL END AS "photoId"
          FROM redaction_rh.chat_rooms r WHERE r.id=$1`, [roomId, person.id]),
      ]);
      return json({ messages: messages.rows.reverse(), presence: presence.rows, currentId: person.id, receiptsReady, room: room.rows[0] ?? null, ...base });
    } finally {
      client.release();
    }
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const identity = await resolveChatIdentity();
    if (!identity.person && !identity.superAdmin) return json({ error: 'Dossier RH indisponible.' }, 403);
    if (!(await getRhFlags()).chatEnabled) return json({ error: 'Chat RH désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { chatMaxChars } = await loadRhMessageLimits();
    const maxBytes = Math.max(RH_MESSAGE_BODY_MAX_BYTES, chatMaxChars * 4 + 4096);
    let body: unknown;
    try { body = await readBody(request, maxBytes); } catch { return json({ error: 'Requête invalide.' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Requête invalide.' }, 400);
    const d = body as Record<string, unknown>;

    // Bascule de compte (super-admin) : traitée avant toute connexion à la base de préversion.
    if (d.action === 'switch_identity') {
      if (!identity.superAdmin) return json({ error: 'Action indisponible.' }, 403);
      const targetId = typeof d.collaboratorId === 'string' && uuid(d.collaboratorId) ? d.collaboratorId : null;
      if (targetId && !identity.targets.some((target) => target.id === targetId)) return json({ error: 'Compte indisponible.' }, 400);
      const response = json({ ok: true, actingAs: targetId });
      if (targetId) response.cookies.set(CHAT_ACT_AS_COOKIE, targetId, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 12 });
      else response.cookies.delete(CHAT_ACT_AS_COOKIE);
      return response;
    }
    // Aperçu de lien : aucune connexion base nécessaire.
    if (d.action === 'link_preview') {
      const preview = typeof d.url === 'string' ? await linkPreview(d.url) : null;
      return json({ preview });
    }

    const person = identity.person;
    if (!person) return json({ error: 'Dossier RH indisponible.' }, 403);

    // Traité avant toute prise de connexion : la base de préversion n'accepte qu'un client à la fois.
    if (d.action === 'rh_room') {
      const room = await ensureRhThread(person.id);
      if (!room) return json({ error: 'Aucun interlocuteur RH n’est disponible pour le moment.' }, 503);
      return json({ room: { id: room, title: 'Ressources humaines', kind: 'private', photoId: null } });
    }

    const client = await db().connect();
    let released = false;
    const release = () => { if (!released) { client.release(); released = true; } };
    let pushEmails: string[] = [];
    try {
      await client.query('BEGIN');
      if (d.action === 'read') {
        const wholeRoom = d.messageId === undefined || d.messageId === null;
        if (!uuid(d.roomId) || (!wholeRoom && !uuid(d.messageId)) || !await canAccess(client, d.roomId, person.id)) {
          await client.query('ROLLBACK');
          return json({ error: 'Conversation indisponible.' }, 404);
        }
        const ready = (await client.query("SELECT to_regclass('redaction_rh.chat_room_reads') IS NOT NULL AS ready")).rows[0].ready;
        if (!ready) { await client.query('ROLLBACK'); return json({ error: 'Migration des accusés de lecture requise.' }, 503); }
        if (wholeRoom) {
          await client.query(`INSERT INTO redaction_rh.chat_room_reads(room_id,collaborator_id,read_at) VALUES($1,$2,now())
            ON CONFLICT(room_id,collaborator_id) DO UPDATE SET read_at=GREATEST(redaction_rh.chat_room_reads.read_at,EXCLUDED.read_at)`,
            [d.roomId, person.id]);
        } else {
          await client.query(`INSERT INTO redaction_rh.chat_room_reads(room_id,collaborator_id,read_at)
            SELECT m.room_id,$2,m.created_at FROM redaction_rh.chat_messages m WHERE m.id=$3 AND m.room_id=$1
            ON CONFLICT(room_id,collaborator_id) DO UPDATE SET read_at=GREATEST(redaction_rh.chat_room_reads.read_at,EXCLUDED.read_at)`,
            [d.roomId, person.id, d.messageId]);
        }
        await client.query('COMMIT');
        return json({ ok: true });
      }
      if (d.action === 'ephemeral') {
        if (!uuid(d.roomId) || !await canAccess(client, d.roomId, person.id)) {
          await client.query('ROLLBACK');
          return json({ error: 'Conversation indisponible.' }, 404);
        }
        const hours = d.hours;
        if (hours !== null && (typeof hours !== 'number' || ![1, 24, 168].includes(hours))) {
          await client.query('ROLLBACK');
          return json({ error: 'Durée éphémère invalide.' }, 400);
        }
        const updated = await client.query(`UPDATE redaction_rh.chat_rooms SET expires_at=CASE WHEN $2::int IS NULL THEN NULL ELSE now()+($2||' hours')::interval END WHERE id=$1 RETURNING expires_at AS "expiresAt"`, [d.roomId, hours]);
        if (!updated.rowCount) { await client.query('ROLLBACK'); return json({ error: 'Migration des discussions éphémères requise.' }, 503); }
        await client.query('COMMIT');
        return json({ expiresAt: updated.rows[0].expiresAt });
      }
      if (d.action === 'private_room') {
        if (!uuid(d.collaboratorId) || d.collaboratorId === person.id) { await client.query('ROLLBACK'); return json({ error: 'Destinataire invalide.' }, 400); }
        const target = await client.query(`SELECT c.id FROM redaction_rh.collaborators c JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
          WHERE c.id=$1 AND NOT c.archived`, [d.collaboratorId]);
        if (!target.rowCount) { await client.query('ROLLBACK'); return json({ error: 'Collaborateur indisponible.' }, 404); }
        const previous = await client.query(`SELECT r.id FROM redaction_rh.chat_rooms r
          JOIN redaction_rh.chat_room_members me ON me.room_id=r.id AND me.collaborator_id=$1
          JOIN redaction_rh.chat_room_members other ON other.room_id=r.id AND other.collaborator_id=$2
          WHERE r.kind='private' ORDER BY r.created_at DESC LIMIT 1`, [person.id, d.collaboratorId]);
        if (previous.rowCount) { await client.query('COMMIT'); return json({ room: { id: previous.rows[0].id, title: 'Discussion privée', kind: 'private' } }); }
        const privateKey = [person.id, d.collaboratorId].sort().join(':');
        const id = randomUUID();
        const created = await client.query(`INSERT INTO redaction_rh.chat_rooms(id,kind,title,created_by,private_key) VALUES($1,'private',$2,$3,$4)
          ON CONFLICT (private_key) WHERE private_key IS NOT NULL DO NOTHING RETURNING id`, [id, 'Discussion privée', person.id, privateKey]);
        if (!created.rowCount) {
          const concurrent = await client.query('SELECT id FROM redaction_rh.chat_rooms WHERE private_key=$1', [privateKey]);
          await client.query('COMMIT');
          return json({ room: { id: concurrent.rows[0]?.id, title: 'Discussion privée', kind: 'private' } });
        }
        await client.query(`INSERT INTO redaction_rh.chat_room_members(room_id,collaborator_id) VALUES($1,$2),($1,$3)`, [id, person.id, d.collaboratorId]);
        await client.query('COMMIT');
        return json({ room: { id, title: 'Discussion privée', kind: 'private' } }, 201);
      }
      if (d.action === 'presence') {
        const room = uuid(d.roomId) ? d.roomId : null;
        const typing = d.typing === true;
        if (room && !await canAccess(client, room, person.id)) { await client.query('ROLLBACK'); return json({ error: 'Conversation indisponible.' }, 404); }
        await client.query(`INSERT INTO redaction_rh.chat_presence(collaborator_id,last_seen,typing_room,typing_until)
          VALUES($1,now(),$2,CASE WHEN $3 THEN now()+interval '7 seconds' ELSE NULL END)
          ON CONFLICT(collaborator_id) DO UPDATE SET last_seen=now(),typing_room=EXCLUDED.typing_room,typing_until=EXCLUDED.typing_until`,
          [person.id, room, typing]);
        await client.query('COMMIT');
        return json({ ok: true });
      }
      if (d.action === 'message') {
        if (!uuid(d.roomId) || typeof d.body !== 'string' || d.body.trim().length > chatMaxChars || !d.body.trim()) {
          await client.query('ROLLBACK');
          return json({ error: `Message vide ou trop long (max ${chatMaxChars.toLocaleString('fr-FR')} caractères).` }, 400);
        }
        if (!await canAccess(client, d.roomId, person.id)) { await client.query('ROLLBACK'); return json({ error: 'Conversation indisponible.' }, 404); }
        if (d.replyTo && !uuid(d.replyTo)) { await client.query('ROLLBACK'); return json({ error: 'Réponse invalide.' }, 400); }
        if (d.replyTo) {
          const parent = await client.query('SELECT 1 FROM redaction_rh.chat_messages WHERE id=$1 AND room_id=$2', [d.replyTo, d.roomId]);
          if (!parent.rowCount) { await client.query('ROLLBACK'); return json({ error: 'Message de réponse introuvable.' }, 404); }
        }
        const messageId = randomUUID();
        const messageBody = d.body.trim();
        await client.query(`INSERT INTO redaction_rh.chat_messages(id,room_id,sender_id,reply_to,body) VALUES($1,$2,$3,$4,$5)`,
          [messageId, d.roomId, person.id, d.replyTo ?? null, messageBody]);
        await client.query(`INSERT INTO redaction_rh.chat_presence(collaborator_id,last_seen) VALUES($1,now())
          ON CONFLICT(collaborator_id) DO UPDATE SET last_seen=now(),typing_room=NULL,typing_until=NULL`, [person.id]);
        const recipients = await client.query(`SELECT DISTINCT l.account_email AS email FROM redaction_rh.chat_room_members m
          JOIN redaction_rh.account_links l ON l.collaborator_id=m.collaborator_id
          JOIN redaction_rh.collaborators c ON c.id=m.collaborator_id AND NOT c.archived
          WHERE m.room_id=$1 AND m.collaborator_id<>$2`, [d.roomId, person.id]);
        pushEmails = recipients.rows.map((row) => row.email as string);
        const notice = await rhChatRoomNotice(client, {
          roomId: d.roomId,
          senderId: person.id,
          senderEmail: (await requireRhPrincipal()).email,
          body: messageBody,
          replyTo: typeof d.replyTo === 'string' ? d.replyTo : null,
        });
        await client.query('COMMIT');
        release();
        await pushRhChatMessage(pushEmails, notice);
        return json({ id: messageId }, 201);
      }
      await client.query('ROLLBACK');
      return json({ error: 'Action invalide.' }, 400);
    } catch (error) {
      if (!released) await client.query('ROLLBACK');
      throw error;
    } finally {
      release();
    }
  } catch (error) {
    return handleError(error);
  }
}
