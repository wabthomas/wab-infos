import 'server-only';
import { createHmac } from 'node:crypto';
import { redactionBasePathFromPublicUrl } from '@wab-infos/shared';

/**
 * Pièce jointe visuelle d'une notification de chat, style WhatsApp.
 *
 * Elle part dans le bloc `android.notification` de FCM : l'application affiche alors la photo
 * de profil de l'expéditeur, à côté de son nom et du message. L'URL est signée et expire
 * (l'endpoint exigeait une session : un push n'en a pas).
 */
export type RhChatPushImage = {
  /** Photo de profil de l'expéditeur, ou logo de l'application à défaut. */
  url: string;
  /** Vignette ronde : photo du groupe, sinon photo de l'expéditeur. */
  roundUrl?: string;
};

export type RhChatPushNotice = {
  title: string;
  body: string;
  /** Nom de l'expéditeur : personne en privé, auteur du message dans un groupe. */
  senderName: string;
  image?: RhChatPushImage;
  /** Groupe ou conversation : cible de l'ouverture au clic. */
  roomId: string;
  kind: 'group' | 'private';
  senderId: string;
};

const AVATAR_TTL_SECONDS = 6 * 60 * 60;

/**
 * Racine publique de l'app. Quand elle est servie sous `/redaction` (basePath Next),
 * l'URL contient déjà ce préfixe : les chemins absolus doivent donc passer par `publicUrl()`.
 */
export function redactionPushOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_REDACTION_URL ||
    process.env.REDACTION_APP_URL ||
    'http://localhost:3001'
  ).replace(/\/$/, '');
}

/**
 * Racine de l'app **sans** le basePath (`https://wab-infos.com` même quand l'app est
 * publiée sous `https://wab-infos.com/redaction`), puis chemin préfixé une seule fois.
 */
function publicUrl(pathname: string): string {
  const publicBase = redactionPushOrigin();
  const base = redactionBasePathFromPublicUrl(publicBase);
  const origin = base && publicBase.endsWith(base) ? publicBase.slice(0, -base.length) : publicBase;
  const suffix = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${origin}${base}${suffix}`;
}

function signingSecret(): string {
  return (
    process.env.REDACTION_CHAT_PUSH_SECRET?.trim() ||
    process.env.REVALIDATION_SECRET?.trim() ||
    ''
  );
}

/**
 * Jeton `expiration.signature` pour `/api/redaction/rh/mon-espace/chat/photos/{id}`.
 * Sans secret configuré, aucun jeton n'est émis (la notification part sans photo).
 */
export function signChatAvatarToken(collaboratorId: string, now = Date.now()): string | null {
  const secret = signingSecret();
  if (!secret) return null;
  const expires = Math.floor(now / 1000) + AVATAR_TTL_SECONDS;
  const signature = createHmac('sha256', secret)
    .update(`chat-avatar:${collaboratorId}:${expires}`)
    .digest('base64url')
    .slice(0, 32);
  return `${expires}.${signature}`;
}

export function chatAvatarUrl(collaboratorId: string, now = Date.now()): string | null {
  const token = signChatAvatarToken(collaboratorId, now);
  if (!token) return null;
  return `${publicUrl(`/api/redaction/rh/mon-espace/chat/photos/${collaboratorId}`)}?sig=${token}`;
}

/** Extrait lisible : texte du message, ou la nature de la pièce jointe. */
export function chatNoticePreview(body: string, fileName?: string | null, mime?: string | null): string {
  const text = body.replace(/\s+/g, ' ').trim();
  if (text) return text.length > 180 ? `${text.slice(0, 177)}…` : text;
  if (fileName || mime) {
    if (mime?.startsWith('image/')) return 'Photo';
    if (mime?.startsWith('audio/')) return 'Message vocal';
    if (mime?.startsWith('video/')) return 'Vidéo';
    if (mime === 'application/pdf') return 'Document PDF';
    return fileName ? `Pièce jointe : ${fileName}` : 'Pièce jointe';
  }
  return 'Nouveau message';
}

/**
 * Rassemble tout ce qu'il faut pour une notification « style WhatsApp » :
 * nom de l'expéditeur (ou titre du groupe), photo de profil, extrait du message.
 */
export async function rhChatRoomNotice(
  client: { query: (text: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> },
  input: {
    roomId: string;
    senderId: string;
    senderEmail: string;
    body: string;
    fileName?: string | null;
    mime?: string | null;
    /** Libellé de repli quand la pièce est illisible (fil RH adressé au service). */
    kindHint?: 'group' | 'private';
  }
): Promise<RhChatPushNotice> {
  let kind: 'group' | 'private' = 'private';
  let roomTitle = '';
  let senderName = '';
  let senderPhoto = false;
  try {
    const room = await client.query(
      `SELECT r.kind, COALESCE(NULLIF(r.title,''),'Discussion') AS title
       FROM redaction_rh.chat_rooms r WHERE r.id=$1`,
      [input.roomId]
    );
    const row = room.rows[0];
    if (row?.kind === 'group') kind = 'group';
    if (typeof row?.title === 'string') roomTitle = row.title.trim();

    const sender = await client.query(
      `SELECT c.first_name||' '||c.last_name AS name,
         EXISTS(SELECT 1 FROM redaction_rh.employee_profiles p
           WHERE p.collaborator_id=c.id AND p.photo_bytes IS NOT NULL) AS photo
       FROM redaction_rh.collaborators c WHERE c.id=$1`,
      [input.senderId]
    );
    const senderRow = sender.rows[0];
    if (typeof senderRow?.name === 'string') senderName = senderRow.name.trim();
    senderPhoto = senderRow?.photo === true;
  } catch {
    // Base indisponible : la notification part avec le nom déduit de l'e-mail.
  }

  const name = senderName || (input.senderEmail ? input.senderEmail.split('@')[0] : '') || 'Un collègue';
  const preview = chatNoticePreview(input.body, input.fileName, input.mime);
  const title = kind === 'group' ? (roomTitle || 'Groupe de la rédaction') : name;
  const body = kind === 'group' ? `${name} : ${preview}` : preview;
  const photoUrl = senderPhoto ? chatAvatarUrl(input.senderId) : null;
  const logoUrl = publicUrl('/logo.png');
  const image: RhChatPushImage | undefined = kind === 'group' && roomTitle
    ? { url: logoUrl, ...(photoUrl ? { roundUrl: photoUrl } : {}) }
    : photoUrl
      ? { url: photoUrl, roundUrl: photoUrl }
      : { url: logoUrl };

  return {
    title,
    body,
    senderName: name,
    image,
    roomId: input.roomId,
    kind: kind ?? input.kindHint ?? 'private',
    senderId: input.senderId,
  };
}
