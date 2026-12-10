import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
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

export interface FcmNotificationPayload {
  title: string;
  body: string;
  url: string;
  image?: FcmNotificationImage;
}

function getRedactionAppOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_REDACTION_URL ||
    process.env.REDACTION_APP_URL ||
    'http://localhost:3001'
  ).replace(/\/$/, '');
}

export async function sendFcmToToken(
  token: string,
  payload: FcmNotificationPayload
): Promise<void> {
  const app = ensureFirebaseAdmin();
  if (!app) throw new Error('Firebase Admin non configuré');

  const appOrigin = getRedactionAppOrigin();
  const absoluteUrl = payload.url.startsWith('http')
    ? payload.url
    : `${appOrigin}${payload.url.startsWith('/') ? payload.url : `/${payload.url}`}`;

  const icon = payload.image?.roundUrl || payload.image?.url || `${appOrigin}/logo.png`;

  await getMessaging(app).send({
    token,
    notification: {
      title: payload.title,
      body: payload.body,
      ...(payload.image ? { imageUrl: payload.image.url } : {}),
    },
    data: {
      title: payload.title,
      body: payload.body,
      url: absoluteUrl,
      ...(payload.image?.roundUrl ? { icon: payload.image.roundUrl } : {}),
    },
    android: {
      priority: 'high',
      ttl: 86400,
      notification: {
        channelId: 'wabinfos_notifications',
        sound: 'default',
        defaultSound: true,
        defaultVibrateTimings: true,
        // Photo de profil ronde (Android 7+) : le message ressemble à un fil WhatsApp.
        ...(payload.image?.roundUrl ? { imageUrl: payload.image.roundUrl } : {}),
      },
    },
    webpush: {
      fcmOptions: { link: absoluteUrl },
      notification: {
        title: payload.title,
        body: payload.body,
        ...(payload.image ? { image: payload.image.url } : {}),
        icon,
        badge: `${appOrigin}/logo.png`,
      },
    },
  });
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
