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
  /** Texte complet du message (le corps peut être enrichi de la mention de réponse). */
  message: string;
  /** Nom de l'expéditeur : personne en privé, auteur du message dans un groupe. */
  senderName: string;
  image?: RhChatPushImage;
  /** Groupe ou conversation : cible de l'ouverture au clic. */
  roomId: string;
  kind: 'group' | 'private';
  senderId: string;
  /** Auteur du message cité quand il s'agit d'une réponse (mention « répond à … »). */
  replyToName?: string;
  /** Début du message cité, pour le contexte dans la notification. */
  replyPreview?: string;
  /**
   * L'administration peut recevoir cette notification : groupe de la rédaction ou fil
   * adressé au service RH. Une discussion privée entre deux collaborateurs reste hors
   * de portée, même pour un super-admin (il n'en est pas membre).
   */
  adminVisible?: boolean;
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

/**
 * Corps de notification d'une réponse : qui répond à qui, puis le message.
 * Dans un groupe, la mention évite la confusion entre plusieurs interlocuteurs.
 */
export function chatReplyNotice(
  senderName: string,
  replyToName: string | null | undefined,
  preview: string,
  kind: 'group' | 'private'
): string {
  const target = (replyToName ?? '').trim();
  if (!target) return preview;
  return kind === 'group'
    ? `${senderName} répond à ${target} : ${preview}`
    : `Réponse à ${target} : ${preview}`;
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
    /** Message auquel celui-ci répond : l'auteur cité apparaît dans la notification. */
    replyTo?: string | null;
  }
): Promise<RhChatPushNotice> {
  let kind: 'group' | 'private' = 'private';
  let roomTitle = '';
  let senderName = '';
  let senderPhoto = false;
  let replyToName = '';
  let replyPreview = '';
  let adminVisible = false;
  try {
    const room = await client.query(
      `SELECT r.kind, r.private_key AS "privateKey",
         COALESCE(NULLIF(r.title,''),'Discussion') AS title
       FROM redaction_rh.chat_rooms r WHERE r.id=$1`,
      [input.roomId]
    );
    const row = room.rows[0];
    if (row?.kind === 'group') kind = 'group';
    if (typeof row?.title === 'string') roomTitle = row.title.trim();
    const privateKey = typeof row?.privateKey === 'string' ? row.privateKey : '';
    adminVisible = row?.kind === 'group' || privateKey.startsWith('rh:');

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

    if (input.replyTo) {
      const parent = await client.query(
        `SELECT COALESCE(NULLIF(trim(c.first_name||' '||c.last_name),''),'un collègue') AS name,
           m.body, m.file_name AS file, m.file_mime AS mime
         FROM redaction_rh.chat_messages m
         JOIN redaction_rh.collaborators c ON c.id=m.sender_id
         WHERE m.id=$1 AND m.room_id=$2`,
        [input.replyTo, input.roomId]
      );
      const parentRow = parent.rows[0];
      if (typeof parentRow?.name === 'string') replyToName = parentRow.name.trim();
      replyPreview = chatNoticePreview(
        typeof parentRow?.body === 'string' ? parentRow.body : '',
        typeof parentRow?.file === 'string' ? parentRow.file : null,
        typeof parentRow?.mime === 'string' ? parentRow.mime : null
      );
    }
  } catch {
    // Base indisponible : la notification part avec le nom déduit de l'e-mail.
  }

  const name = senderName || (input.senderEmail ? input.senderEmail.split('@')[0] : '') || 'Un collègue';
  const preview = chatNoticePreview(input.body, input.fileName, input.mime);
  const title = kind === 'group' ? (roomTitle || 'Groupe de la rédaction') : name;
  // Une réponse le dit explicitement : « Alice répond à Bob : … » dans le groupe.
  const replyText = replyToName
    ? chatReplyNotice(name, replyToName, preview, kind)
    : preview;
  const body = kind === 'group' ? `${name} : ${replyText}` : replyText;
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
    message: preview,
    senderName: name,
    adminVisible,
    ...(replyToName ? { replyToName, replyPreview } : {}),
    image,
    roomId: input.roomId,
    kind: kind ?? input.kindHint ?? 'private',
    senderId: input.senderId,
  };
}
