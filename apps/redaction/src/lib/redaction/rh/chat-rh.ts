import 'server-only';
import { db } from './database';
import { rhChatRoomNotice, type RhChatPushNotice } from './chat-notify';
import type { RhPrincipal } from './principal';
import type { RhCapabilities } from './permissions';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

export interface RhChatAccess {
  collaboratorId: string;
  rh: boolean;
}

/**
 * Un message privé adressé au RH est un fil « private » dont l'autre membre fait
 * partie de l'équipe RH. Le collaborateur y accède comme membre ; l'équipe RH y
 * accède par ses droits, et répond en tant que RH.
 */
export async function rhChatAccess(collaboratorId: string, capabilities: RhCapabilities, roomId: string): Promise<RhChatAccess | null> {
  const result = await db().query(`SELECT r.kind, r.private_key,
      EXISTS(SELECT 1 FROM redaction_rh.chat_room_members me WHERE me.room_id=r.id AND me.collaborator_id=$2) AS "isMember"
    FROM redaction_rh.chat_rooms r WHERE r.id=$1`, [roomId, collaboratorId]);
  const room = result.rows[0];
  if (!room) return null;
  if (room.kind === 'group') return { collaboratorId, rh: false };
  const rhThread = typeof room.private_key === 'string' && room.private_key.startsWith('rh:');
  if (rhThread) return capabilities.teamRead ? { collaboratorId, rh: true } : room.isMember ? { collaboratorId, rh: false } : null;
  if (room.isMember) return { collaboratorId, rh: false };
  return null;
}

export interface RhChatRoomSummary {
  id: string;
  title: string;
  kind: 'group' | 'private';
  rh: boolean;
  collaboratorId: string | null;
  lastMessageAt: string | null;
  lastBody: string | null;
}

/** Fils où le collaborateur a écrit au RH : les messages restent adressés à l'équipe, pas à une personne. */
export async function listRhInbox(capabilities: RhCapabilities): Promise<RhChatRoomSummary[]> {
  if (!capabilities.teamRead) return [];
  const result = await db().query(`SELECT r.id, c.first_name||' '||c.last_name AS title, r.kind, true AS rh, c.id AS "collaboratorId",
      (SELECT max(m.created_at) FROM redaction_rh.chat_messages m WHERE m.room_id=r.id) AS "lastMessageAt",
      (SELECT m.body FROM redaction_rh.chat_messages m WHERE m.room_id=r.id AND length(m.body)>0 ORDER BY m.created_at DESC LIMIT 1) AS "lastBody"
    FROM redaction_rh.chat_rooms r
    JOIN redaction_rh.chat_room_members writer ON writer.room_id=r.id
    JOIN redaction_rh.collaborators c ON c.id=writer.collaborator_id AND NOT c.archived
    WHERE r.private_key LIKE 'rh:%' AND NOT c.archived
      AND NOT EXISTS(SELECT 1 FROM redaction_rh.role_grants g WHERE g.collaborator_id=writer.collaborator_id)
    ORDER BY "lastMessageAt" DESC NULLS LAST LIMIT 200`);
  return result.rows;
}

/** Le fil « écrit au RH » d'un collaborateur, créé à la demande. */
export async function ensureRhThread(collaboratorId: string): Promise<string | null> {
  const existing = await db().query(`SELECT r.id FROM redaction_rh.chat_rooms r
    JOIN redaction_rh.chat_room_members me ON me.room_id=r.id AND me.collaborator_id=$1
    WHERE r.kind='private'
      AND EXISTS(SELECT 1 FROM redaction_rh.chat_room_members other
        JOIN redaction_rh.role_grants g ON g.collaborator_id=other.collaborator_id
        WHERE other.room_id=r.id AND other.collaborator_id<>$1)
    ORDER BY r.created_at DESC LIMIT 1`, [collaboratorId]);
  if (existing.rowCount) return existing.rows[0].id as string;

  const rhByAccount = (await db().query(`SELECT DISTINCT ON (l.account_id) g.collaborator_id AS id, l.account_id AS "accountId", g.account_email AS email
    FROM redaction_rh.role_grants g
    JOIN redaction_rh.account_links l ON l.collaborator_id=g.collaborator_id
    WHERE g.role IN ('rh_manager','rh_viewer') AND l.collaborator_id<>$1
    ORDER BY l.account_id, g.created_at`, [collaboratorId])).rows as Array<{ id: string; accountId: number; email: string }>;
  const rhIds = [...new Set(rhByAccount.map((row) => row.id))];
  if (!rhIds.length) return null;

  const id = crypto.randomUUID();
  const privateKey = `rh:${collaboratorId}`;
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const created = await client.query(`INSERT INTO redaction_rh.chat_rooms(id,kind,title,created_by,private_key)
      VALUES($1,'private','Ressources humaines',$2,$3) ON CONFLICT (private_key) WHERE private_key IS NOT NULL DO NOTHING RETURNING id`, [id, collaboratorId, privateKey]);
    if (!created.rowCount) {
      const concurrent = await client.query('SELECT id FROM redaction_rh.chat_rooms WHERE private_key=$1', [privateKey]);
      await client.query('COMMIT');
      return concurrent.rows[0]?.id ?? null;
    }
    // L'équipe RH est membre du fil : la demande reste adressée au service, pas à une personne.
    await client.query(`INSERT INTO redaction_rh.chat_room_members(room_id,collaborator_id)
      SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING`, [id, [collaboratorId, ...rhIds]]);
    await client.query('COMMIT');
    return id;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export interface RhChatSender {
  id: string;
  firstName: string;
  lastName: string;
  rh: boolean;
}

export async function chatSender(collaboratorId: string, capabilities: RhCapabilities): Promise<RhChatSender | null> {
  const result = await db().query('SELECT id, first_name AS "firstName", last_name AS "lastName" FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived', [collaboratorId]);
  const row = result.rows[0];
  if (!row) return null;
  return { ...row, rh: capabilities.teamRead };
}

export interface RhChatMessageInput {
  roomId: string;
  senderId: string;
  asRh: boolean;
  body: string;
  replyTo: string | null;
}

/** Écrit le message, met la présence à jour et renvoie les comptes à notifier. */
export async function saveRhChatMessage(input: RhChatMessageInput & { senderEmail?: string }): Promise<{ id: string; recipients: string[]; notice?: RhChatPushNotice } | { error: string }> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const access = await client.query(`SELECT r.kind,
        EXISTS(SELECT 1 FROM redaction_rh.chat_room_members me WHERE me.room_id=r.id AND me.collaborator_id=$2) AS "isMember",
        EXISTS(SELECT 1 FROM redaction_rh.chat_room_members other JOIN redaction_rh.role_grants g ON g.collaborator_id=other.collaborator_id WHERE other.room_id=r.id AND other.collaborator_id<>$2) AS "hasRhCounterpart"
      FROM redaction_rh.chat_rooms r WHERE r.id=$1`, [input.roomId, input.senderId]);
    const room = access.rows[0];
    const allowed = room && (room.kind === 'group' || room.isMember || (input.asRh && room.hasRhCounterpart));
    if (!allowed) {
      await client.query('ROLLBACK');
      return { error: 'Conversation indisponible.' };
    }
    if (input.replyTo) {
      const parent = await client.query('SELECT 1 FROM redaction_rh.chat_messages WHERE id=$1 AND room_id=$2', [input.replyTo, input.roomId]);
      if (!parent.rowCount) {
        await client.query('ROLLBACK');
        return { error: 'Message de réponse introuvable.' };
      }
    }
    const id = crypto.randomUUID();
    await client.query('INSERT INTO redaction_rh.chat_messages(id,room_id,sender_id,reply_to,body) VALUES($1,$2,$3,$4,$5)',
      [id, input.roomId, input.senderId, input.replyTo, input.body]);
    await client.query(`INSERT INTO redaction_rh.chat_presence(collaborator_id,last_seen) VALUES($1,now())
      ON CONFLICT(collaborator_id) DO UPDATE SET last_seen=now(),typing_room=NULL,typing_until=NULL`, [input.senderId]);
    const recipients = await client.query(`SELECT DISTINCT l.account_email AS email
      FROM redaction_rh.chat_room_members m
      JOIN redaction_rh.account_links l ON l.collaborator_id=m.collaborator_id
      JOIN redaction_rh.collaborators c ON c.id=m.collaborator_id AND NOT c.archived
      WHERE m.room_id=$1 AND m.collaborator_id<>$2`, [input.roomId, input.senderId]);
    // Aperçu « style WhatsApp » calculé dans la transaction, avant le COMMIT.
    const notice = await rhChatRoomNotice(client, {
      roomId: input.roomId,
      senderId: input.senderId,
      senderEmail: input.senderEmail ?? '',
      body: input.body,
      replyTo: input.replyTo,
      kindHint: 'private',
    });
    await client.query('COMMIT');
    return { id, recipients: recipients.rows.map((row) => row.email as string), notice };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export interface RhChatMessage {
  id: string;
  senderId: string;
  body: string;
  replyTo: string | null;
  replyBody: string | null;
  createdAt: string;
  fileName: string | null;
  fileMime: string | null;
  firstName: string;
  lastName: string;
  rh: boolean;
}

/** Messages d'un fil RH, du plus ancien au plus récent, avec l'auteur marqué RH ou collaborateur. */
export async function listRhThread(roomId: string, readerId: string): Promise<RhChatMessage[]> {
  const result = await db().query(`SELECT m.id, m.sender_id AS "senderId", m.body, m.reply_to AS "replyTo", r.body AS "replyBody",
      m.created_at AS "createdAt", m.file_name AS "fileName", m.file_mime AS "fileMime",
      s.first_name AS "firstName", s.last_name AS "lastName",
      EXISTS(SELECT 1 FROM redaction_rh.role_grants g WHERE g.collaborator_id=m.sender_id) AS rh
    FROM redaction_rh.chat_messages m
    JOIN redaction_rh.collaborators s ON s.id=m.sender_id
    LEFT JOIN redaction_rh.chat_messages r ON r.id=m.reply_to
    WHERE m.room_id=$1
    ORDER BY m.created_at DESC LIMIT 100`, [roomId]);
  const receipts = await db().query("SELECT to_regclass('redaction_rh.chat_room_reads') IS NOT NULL AS ready");
  if (receipts.rows[0]?.ready) {
    const last = result.rows[0];
    if (last) {
      await db().query(`INSERT INTO redaction_rh.chat_room_reads(room_id,collaborator_id,read_at) VALUES($1,$2,$3)
        ON CONFLICT(room_id,collaborator_id) DO UPDATE SET read_at=GREATEST(redaction_rh.chat_room_reads.read_at,EXCLUDED.read_at)`,
        [roomId, readerId, last.createdAt]);
    }
  }
  return result.rows.reverse();
}
