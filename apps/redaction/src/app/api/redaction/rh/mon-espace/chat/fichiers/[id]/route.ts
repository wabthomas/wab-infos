import { resolveChatIdentity } from '@/lib/redaction/rh/chat-identity';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { db } from '@/lib/redaction/rh/database';
import { handleError, json } from '@/lib/redaction/rh/api';
import { NextResponse } from 'next/server';
import { getRhFlags } from '@/lib/redaction/rh/flags';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const identity = await resolveChatIdentity();
    const person = identity.person;
    if (!person) return json({ error: 'Dossier indisponible.' }, 403);
    if (!(await getRhFlags()).chatEnabled) return json({ error: 'Chat RH désactivé.' }, 503);
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Fichier invalide.' }, 400);
    const capabilities = await getRhCapabilities().catch(() => ({ teamRead: false }));
    const r = await db().query(
      `SELECT m.file_name,m.file_mime,m.file_bytes
       FROM redaction_rh.chat_messages m
       JOIN redaction_rh.chat_rooms room ON room.id=m.room_id
       WHERE m.id=$1 AND m.file_bytes IS NOT NULL
         AND (
           room.kind='group'
           OR EXISTS(SELECT 1 FROM redaction_rh.chat_room_members x WHERE x.room_id=room.id AND x.collaborator_id=$2)
           OR ($3::boolean AND room.private_key LIKE 'rh:%')
         )`,
      [id, person.id, capabilities.teamRead],
    );
    if (!r.rowCount) return json({ error: 'Fichier introuvable.' }, 404);
    return new NextResponse(r.rows[0].file_bytes, {
      headers: {
        'Content-Type': r.rows[0].file_mime,
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(r.rows[0].file_name)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
