import { deleteApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import {
  getFirebaseClientConfig,
  getFirebaseVapidKey,
  type FirebaseClientConfig,
} from '@/lib/firebase/config';

let cachedConfig: FirebaseClientConfig | null = null;
let cachedVapidKey: string | null = null;
let fetchPromise: Promise<boolean> | null = null;

export type FcmTokenResult =
  | { ok: true; token: string }
  | { ok: false; code: string; message: string };

async function fetchFirebaseConfigFromServer(): Promise<boolean> {
  try {
    const res = await fetchRedaction('/api/redaction/push/vapid-key', { cache: 'no-store' });
    if (!res.ok) return false;

    const data = (await res.json()) as FirebaseClientConfig & {
      vapidKey?: string;
      publicKey?: string;
    };

    if (
      !data.apiKey ||
      !data.authDomain ||
      !data.projectId ||
      !data.messagingSenderId ||
      !data.appId
    ) {
      return false;
    }

    cachedConfig = {
      apiKey: data.apiKey,
      authDomain: data.authDomain,
      projectId: data.projectId,
      messagingSenderId: data.messagingSenderId,
      appId: data.appId,
      ...(data.storageBucket ? { storageBucket: data.storageBucket } : {}),
    };
    cachedVapidKey = data.vapidKey || data.publicKey || null;
    return Boolean(cachedVapidKey);
  } catch {
    return false;
  }
}

async function resolveFirebaseClientConfig(): Promise<FirebaseClientConfig | null> {
  const fromEnv = getFirebaseClientConfig();
  if (fromEnv) return fromEnv;
  if (cachedConfig) return cachedConfig;

  if (!fetchPromise) {
    fetchPromise = fetchFirebaseConfigFromServer().finally(() => {
      fetchPromise = null;
    });
  }

  await fetchPromise;
  return cachedConfig;
}

async function resolveVapidKey(): Promise<string | null> {
  const fromEnv = getFirebaseVapidKey();
  if (fromEnv) return fromEnv;
  if (cachedVapidKey) return cachedVapidKey;

  await resolveFirebaseClientConfig();
  return cachedVapidKey;
}

async function getOrInitApp(config: FirebaseClientConfig): Promise<FirebaseApp> {
  const apps = getApps();
  if (!apps.length) return initializeApp(config);

  const app = apps[0]!;
  if (app.options.projectId !== config.projectId) {
    try {
      await deleteApp(app);
    } catch {
      // App déjà supprimée ou en cours de nettoyage
    }
    return initializeApp(config);
  }
  return app;
}

function firebaseErrorMessage(code: string): string {
  switch (code) {
    case 'messaging/failed-service-worker-registration':
      return 'Service worker Firebase indisponible. Videz le cache du site et rechargez.';
    case 'messaging/token-subscribe-failed':
      return 'Clé Web Push Firebase invalide. Vérifiez NEXT_PUBLIC_FIREBASE_VAPID_KEY.';
    case 'messaging/permission-blocked':
      return 'Notifications bloquées dans le navigateur.';
    case 'messaging/unsupported-browser':
      return 'Navigateur non compatible avec les notifications push.';
    default:
      return 'Impossible d\'obtenir le token de notification. Réessayez ou videz le cache.';
  }
}

function extractErrorMessage(error: unknown, code: string): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const raw = (error as { message?: unknown }).message;
    if (typeof raw === 'string' && raw.trim()) {
      return raw;
    }
  }
  return firebaseErrorMessage(code);
}

const WORKER_ACTIVATION_TIMEOUT_MS = 10_000;

async function waitForRegistrationActive(
  registration: ServiceWorkerRegistration,
  timeoutMs = WORKER_ACTIVATION_TIMEOUT_MS
): Promise<void> {
  if (registration.active) return;

  try {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        const cleanups: Array<() => void> = [];

        const cleanup = () => {
          for (const fn of cleanups) fn();
        };

        const watchWorker = (worker: ServiceWorker) => {
          const onStateChange = () => {
            if (registration.active) {
              cleanup();
              resolve();
              return;
            }
            if (worker.state === 'redundant') {
              cleanup();
              reject(new Error('Service worker redundant'));
            }
          };

          worker.addEventListener('statechange', onStateChange);
          cleanups.push(() => worker.removeEventListener('statechange', onStateChange));
          onStateChange();
        };

        const onUpdateFound = () => {
          const installing = registration.installing;
          if (installing) watchWorker(installing);
        };

        registration.addEventListener('updatefound', onUpdateFound);
        cleanups.push(() => registration.removeEventListener('updatefound', onUpdateFound));

        const pending = registration.installing || registration.waiting;
        if (pending) {
          watchWorker(pending);
        } else if (registration.active) {
          resolve();
        }
      }),
      new Promise<void>((_, reject) => {
        setTimeout(
          () => reject(new Error('Service worker activation timeout')),
          timeoutMs
        );
      }),
    ]);
  } catch {
    // Timeout ou échec — getToken renverra une erreur explicite si active est absent
  }
}

async function prepareServiceWorker(
  registration: ServiceWorkerRegistration
): Promise<ServiceWorkerRegistration> {
  await registration.update().catch(() => undefined);

  const reg =
    (registration.scope
      ? await navigator.serviceWorker.getRegistration(registration.scope)
      : null) ?? registration;

  await waitForRegistrationActive(reg);

  // Ancien abonnement VAPID (web-push) incompatible avec FCM
  const stale = await reg.pushManager.getSubscription();
  if (stale) {
    await stale.unsubscribe().catch(() => undefined);
  }

  return reg;
}

export async function isFirebaseClientConfigured(): Promise<boolean> {
  const config = await resolveFirebaseClientConfig();
  const vapidKey = await resolveVapidKey();
  return Boolean(config && vapidKey);
}

export async function requestFcmToken(
  serviceWorkerRegistration: ServiceWorkerRegistration
): Promise<FcmTokenResult> {
  if (!(await isSupported())) {
    return {
      ok: false,
      code: 'messaging/unsupported-browser',
      message: firebaseErrorMessage('messaging/unsupported-browser'),
    };
  }

  const config = await resolveFirebaseClientConfig();
  const vapidKey = await resolveVapidKey();
  if (!config || !vapidKey) {
    return {
      ok: false,
      code: 'firebase/config-missing',
      message: 'Configuration Firebase indisponible sur le serveur.',
    };
  }

  try {
    const registration = await prepareServiceWorker(serviceWorkerRegistration);
    const app = await getOrInitApp(config);
    const messaging = getMessaging(app);

    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });

    if (!token) {
      return {
        ok: false,
        code: 'messaging/empty-token',
        message: firebaseErrorMessage('messaging/empty-token'),
      };
    }

    return { ok: true, token };
  } catch (error: unknown) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: string }).code)
        : 'messaging/unknown';
    const message = extractErrorMessage(error, code);

    console.error('[fcm] getToken failed', code, message);
    return { ok: false, code, message };
  }
}

/** Affiche les notifications quand l'app est ouverte au premier plan (Android / desktop). */
export async function setupForegroundFcmListener(): Promise<void> {
  if (typeof window === 'undefined' || !(await isSupported())) return;
  if (Notification.permission !== 'granted') return;

  const config = await resolveFirebaseClientConfig();
  if (!config) return;

  try {
    const app = await getOrInitApp(config);
    const messaging = getMessaging(app);
    onMessage(messaging, (payload) => {
      const title =
        payload.notification?.title || payload.data?.title || 'Wab Rédaction';
      const body = payload.notification?.body || payload.data?.body || '';
      const url = payload.data?.url || '/comments';
      // Photo de profil (chat) ou logo, + grande image si le serveur en fournit une.
      const icon = payload.data?.icon || '/logo.png';
      const image = payload.notification?.image;
      try {
        new Notification(title, {
          body,
          icon,
          badge: '/logo.png',
          ...(image ? { image } : {}),
          tag: 'wab-redaction-notification',
          data: { url },
        });
      } catch {
        // navigateur sans API Notification
      }
    });
  } catch (error) {
    console.warn('[fcm] foreground listener unavailable', error);
  }
}
