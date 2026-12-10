import { createHmac, timingSafeEqual } from 'node:crypto';
import { resolveChatIdentity } from '@/lib/redaction/rh/chat-identity';
import { db } from '@/lib/redaction/rh/database';
import { handleError, json } from '@/lib/redaction/rh/api';
import { getRhFlags } from '@/lib/redaction/rh/flags';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Une notification push n'a pas de session : le serveur signe une URL de courte durée
 * (`?sig=expiration.signature`). La signature couvre l'identifiant ET l'expiration.
 */
function validAvatarSignature(id: string, token: string | null): boolean {
  if (!token) return false;
  const secret = (
    process.env.REDACTION_CHAT_PUSH_SECRET?.trim() ||
    process.env.REVALIDATION_SECRET?.trim() ||
    ''
  );
  if (!secret || !/^\d{10,}\.[A-Za-z0-9_-]{16,64}$/.test(token)) return false;
  const [expiresRaw, provided] = token.split('.');
  const expires = Number(expiresRaw);
  if (!Number.isSafeInteger(expires) || expires * 1000 <= Date.now()) return false;
  const expected = createHmac('sha256', secret)
    .update(`chat-avatar:${id}:${expires}`)
    .digest('base64url')
    .slice(0, 32);
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return json({ error: 'Photo introuvable.' }, 404);
    if (!(await getRhFlags()).chatEnabled) return json({ error: 'Chat indisponible.' }, 403);

    const signature = new URL(request.url).searchParams.get('sig');
    if (validAvatarSignature(id, signature)) {
      // Image de notification : aucune session, mais URL signée et expirante.
      const publicPhoto = await db().query(`SELECT p.photo_bytes AS bytes,p.photo_mime AS mime
        FROM redaction_rh.collaborators c
        JOIN redaction_rh.employee_profiles p ON p.collaborator_id=c.id
        WHERE c.id=$1 AND NOT c.archived`, [id]);
      const photo = publicPhoto.rows[0];
      if (!photo?.bytes || !['image/jpeg', 'image/png', 'image/webp'].includes(photo.mime)) {
        return json({ error: 'Photo introuvable.' }, 404);
      }
      return new Response(new Uint8Array(photo.bytes), {
        headers: {
          'Content-Type': photo.mime,
          'Cache-Control': 'private, max-age=21600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const identity = await resolveChatIdentity();
    const person = identity.person;
    if (!person) return json({ error: 'Chat indisponible.' }, 403);
    const result = await db().query(`SELECT p.photo_bytes AS bytes,p.photo_mime AS mime
      FROM redaction_rh.collaborators c
      JOIN redaction_rh.employee_profiles p ON p.collaborator_id=c.id
      JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
      WHERE c.id=$1 AND NOT c.archived AND c.id<>$2 AND (
        EXISTS (SELECT 1 FROM redaction_rh.chat_rooms r
          JOIN redaction_rh.chat_room_members me ON me.room_id=r.id AND me.collaborator_id=$2
          JOIN redaction_rh.chat_room_members other ON other.room_id=r.id AND other.collaborator_id=$1
          WHERE r.kind='private')
        OR EXISTS (SELECT 1 FROM redaction_rh.chat_rooms WHERE kind='group')
      )`, [id, person.id]);
    const photo = result.rows[0];
    if (!photo?.bytes || !['image/jpeg', 'image/png', 'image/webp'].includes(photo.mime)) return json({ error: 'Photo introuvable.' }, 404);
    return new Response(new Uint8Array(photo.bytes), { headers: { 'Content-Type': photo.mime, 'Cache-Control': 'private, max-age=60', 'X-Content-Type-Options': 'nosniff' } });
  } catch (error) { return handleError(error); }
}
