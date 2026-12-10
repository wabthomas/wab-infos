import 'server-only';
import { db } from './database';

export interface RoomUnread {
  roomId: string;
  count: number;
}

/**
 * Nombre de messages non lus par conversation, façon WhatsApp : seuls les
 * messages d'autrui postérieurs au dernier horodatage de lecture comptent.
 * Silencieux quand la migration des accusés de lecture n'est pas en place.
 */
export async function unreadByRoom(collaboratorId: string): Promise<{ ready: boolean; rooms: RoomUnread[]; total: number }> {
  const support = await db().query("SELECT to_regclass('redaction_rh.chat_room_reads') IS NOT NULL AS ready");
  if (!support.rows[0]?.ready) return { ready: false, rooms: [], total: 0 };
  const result = await db().query(`SELECT m.room_id AS "roomId", count(*)::int AS count
    FROM redaction_rh.chat_messages m
    JOIN redaction_rh.chat_rooms r ON r.id=m.room_id
    LEFT JOIN redaction_rh.chat_room_reads read ON read.room_id=m.room_id AND read.collaborator_id=$1
    WHERE m.sender_id<>$1
      AND (r.kind='group' OR EXISTS(SELECT 1 FROM redaction_rh.chat_room_members member WHERE member.room_id=r.id AND member.collaborator_id=$1))
      AND (read.read_at IS NULL OR m.created_at>read.read_at)
    GROUP BY m.room_id`, [collaboratorId]);
  const rooms = result.rows as RoomUnread[];
  return { ready: true, rooms, total: rooms.reduce((sum, room) => sum + room.count, 0) };
}
