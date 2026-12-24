import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import type { Message } from 'firebase-admin/messaging';
import { getFirebaseServiceAccount } from '@/lib/firebase/config';

let initAttempted = false;

export function ensureFirebaseAdmin(): App | null {
  if (getApps().length) {
    return getApps()[0]!;
  }

  if (initAttempted) return null;
  initAttempted = true;

  const serviceAccount = getFirebaseServiceAccount();
  if (!serviceAccount) return null;

  try {
    return initializeApp({
      credential: cert({
        projectId: serviceAccount.projectId,
        clientEmail: serviceAccount.clientEmail,
        privateKey: serviceAccount.privateKey,
      }),
    });
  } catch (error) {
    console.error('[firebase/admin] init failed', error);
    return null;
  }
}

/**
 * Image affichée par la notification. `url` = grande image (aperçu), `roundUrl` = photo de
 * profil ronde. C'est ce couple qui donne le rendu « WhatsApp » : photo à côté du nom.
 */
export interface FcmNotificationImage {
  url: string;
  roundUrl?: string;
}

/**
 * Message de chat : rendu natif « fil de discussion » (nom, groupe, photo de profil).
 * Ces messages partent en données seules ; `FcmService` côté Android construit la
 * notification. Un navigateur (web push) reçoit le rendu standard équivalent.
 */
export interface FcmChatPayload {
  title: string;
  body: string;
  url: string;
  image?: FcmNotificationImage;
  chat: {
    /** Nom de l'expéditeur (ou titre du groupe pour le fil). */
    sender: string;
    conversation: string;
    kind: 'group' | 'private';
    /** Message seul, sans la mention de réponse (le fil natif ajoute sa propre citation). */
    message?: string;
    /** Auteur cité et début du message cité, quand il s'agit d'une réponse. */
    replyTo?: string;
    replyPreview?: string;
  };
}

export interface FcmNotificationPayload {
  title: string;
  body: string;
  url: string;
  image?: FcmNotificationImage;
  chat?: FcmChatPayload['chat'];
}

/** Données lues par `FcmService` : identiques quel que soit le type de notification. */
function dataPayload(
  payload: FcmNotificationPayload | FcmChatPayload,
  absoluteUrl: string
): Record<string, string> {
  return {
    title: payload.title,
    body: payload.body,
    url: absoluteUrl,
    ...(payload.image?.roundUrl ? { icon: payload.image.roundUrl } : {}),
    ...('chat' in payload && payload.chat
      ? {
          chat: '1',
          chatKind: payload.chat.kind,
          sender: payload.chat.sender,
          conversation: payload.chat.conversation,
          ...(payload.chat.message ? { message: payload.chat.message } : {}),
          ...(payload.chat.replyTo ? { replyTo: payload.chat.replyTo } : {}),
          ...(payload.chat.replyPreview ? { replyPreview: payload.chat.replyPreview } : {}),
          ...(payload.image?.roundUrl ? { avatar: payload.image.roundUrl } : {}),
        }
      : {}),
  };
}

function getRedactionAppOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_REDACTION_URL ||
    process.env.REDACTION_APP_URL ||
    'http://localhost:3001'
  ).replace(/\/$/, '');
}

/**
 * Construit le message remis à FCM (pur : testable sans Firebase).
 *
 * - chat : données seules → `FcmService` dessine le fil (photo ronde, nom, empilement).
 * - autres notifications : bloc `notification`, rendu système standard.
 */
export function buildFcmMessage(
  token: string,
  payload: FcmNotificationPayload,
  appOrigin = getRedactionAppOrigin()
): Message {
  const origin = appOrigin.replace(/\/$/, '');
  const absoluteUrl = payload.url.startsWith('http')
    ? payload.url
    : `${origin}${payload.url.startsWith('/') ? payload.url : `/${payload.url}`}`;

  const icon = payload.image?.roundUrl || payload.image?.url || `${origin}/logo.png`;
  const chat = payload.chat;
  const data = dataPayload(payload, absoluteUrl);

  return {
    token,
    ...(chat
      ? {}
      : {
          notification: {
            title: payload.title,
            body: payload.body,
            ...(payload.image ? { imageUrl: payload.image.url } : {}),
          },
        }),
    data,
    android: {
      priority: 'high',
      ttl: 86400,
      ...(chat
        ? {}
        : {
            notification: {
              channelId: 'wabinfos_notifications',
              sound: 'default',
              defaultSound: true,
              defaultVibrateTimings: true,
              ...(payload.image?.roundUrl ? { imageUrl: payload.image.roundUrl } : {}),
            },
          }),
    },
    webpush: {
      fcmOptions: { link: absoluteUrl },
      notification: {
        title: payload.title,
        body: payload.body,
        ...(payload.image ? { image: payload.image.url } : {}),
        icon,
        badge: `${origin}/logo.png`,
      },
    },
  } as Message;
}

export async function sendFcmToToken(
  token: string,
  payload: FcmNotificationPayload
): Promise<void> {
  const app = ensureFirebaseAdmin();
  if (!app) throw new Error('Firebase Admin non configuré');
  await getMessaging(app).send(buildFcmMessage(token, payload));
}

export function isInvalidFcmTokenError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code =
    'code' in error && typeof (error as { code?: string }).code === 'string'
      ? (error as { code: string }).code
      : '';
  return (
    code === 'messaging/registration-token-not-registered' ||
    code === 'messaging/invalid-registration-token'
  );
}
