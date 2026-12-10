import 'server-only';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { strapiAdminFetch } from '@/lib/push/strapi-admin';

/**
 * Push « nouvelle version de l'APK Rédaction ».
 *
 * Source de vérité : le manifeste publié (JSON `versionCode` + `versionName`). Dès qu'une APK
 * est publiée avec un `versionCode` supérieur au dernier annoncé, les rédacteurs abonnés
 * reçoivent une notification unique. La version est réservée dans le journal (single-type
 * Strapi `apk-push-log`) avant l'envoi : plusieurs instances du cron peuvent tourner sans
 * notifier deux fois, et le verrou par version de la route Rédaction couvre le cas simultané.
 *
 * Le cron du site ne fait que déclencher l'app Rédaction : c'est elle qui possède les
 * abonnements push des rédacteurs et les identifiants Firebase.
 */

const MANIFEST_FILE = 'wab-redaction-apk-version.json';
const MANIFEST_PATH = '/api/redaction/apk-version';
const ANNOUNCE_PATH = '/api/redaction/push/apk-update';
const LOG_PATH = '/apk-push-log';

export interface ApkPushOutcome {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  sent?: number;
  failed?: number;
  versionCode?: number;
  versionName?: string;
}

export function redactionOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_REDACTION_URL ||
    process.env.REDACTION_APP_URL ||
    'http://127.0.0.1:3001'
  ).replace(/\/$/, '');
}

function internalHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-revalidation-secret': process.env.REVALIDATION_SECRET ?? '',
  };
}

function parseManifest(raw: unknown): { versionCode: number; versionName: string; releaseNotes?: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const versionCode = Number(data.versionCode);
  const versionName = typeof data.versionName === 'string' ? data.versionName.trim() : '';
  if (!Number.isSafeInteger(versionCode) || versionCode <= 0 || !versionName) return null;
  return {
    versionCode,
    versionName,
    ...(typeof data.releaseNotes === 'string' && data.releaseNotes.trim()
      ? { releaseNotes: data.releaseNotes.trim() }
      : {}),
  };
}

/**
 * Lit le manifeste APK publié (`public/downloads/wab-redaction-apk-version.json`, écrit par
 * `npm run reader-android:copy-apk:redaction`). Repli HTTP sur l'app Rédaction si le fichier
 * n'est pas déployé à côté du serveur. Toute réponse invalide renvoie `null` (aucun envoi).
 */
export async function readApkManifest(): Promise<{ versionCode: number; versionName: string; releaseNotes?: string } | null> {
  try {
    const local = await readFile(join(process.cwd(), 'public', 'downloads', MANIFEST_FILE), 'utf8');
    const parsed = parseManifest(JSON.parse(local));
    if (parsed) return parsed;
  } catch {
    // Fichier absent ou illisible : on tente la lecture distante.
  }
  try {
    const response = await fetch(`${redactionOrigin()}${MANIFEST_PATH}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) return null;
    return parseManifest(await response.json());
  } catch {
    return null;
  }
}

/** Dernière version déjà annoncée, lue depuis le journal Strapi. */
export async function readAnnouncedVersion(): Promise<number | null> {
  try {
    const data = await strapiAdminFetch<{ data?: { versionCode?: unknown } | null }>(LOG_PATH);
    const code = Number(data.data?.versionCode);
    return Number.isSafeInteger(code) && code > 0 ? code : null;
  } catch {
    return null;
  }
}

export async function rememberAnnouncedVersion(entry: {
  versionCode: number;
  versionName: string;
  recipients: number;
}): Promise<boolean> {
  const body = JSON.stringify({
    data: {
      versionCode: entry.versionCode,
      versionName: entry.versionName,
      sentAt: new Date().toISOString(),
      recipients: entry.recipients,
    },
  });
  // Single-type : PUT met à jour, POST crée l'entrée au premier enregistrement.
  for (const method of ['PUT', 'POST'] as const) {
    try {
      await strapiAdminFetch(LOG_PATH, undefined, { method, body });
      return true;
    } catch {
      // On tente la méthode suivante.
    }
  }
  return false;
}

/** Texte de la notification : la version et, si disponible, le résumé de publication. */
export function buildApkPushMessage(manifest: { versionName: string; releaseNotes?: string }): {
  title: string;
  body: string;
} {
  const title = `Nouvelle application Rédaction ${manifest.versionName}`;
  const notes = (manifest.releaseNotes ?? '').replace(/\s+/g, ' ').trim();
  const body = notes
    ? notes.slice(0, 160)
    : 'Mise à jour disponible. Ouvrez l’application pour installer la nouvelle version.';
  return { title, body };
}

/**
 * Annonce la version publiée si elle est plus récente que la dernière annoncée.
 *
 * Ordre volontaire : la version est **réservée** dans le journal avant l'envoi. Deux crons
 * concurrents ne peuvent donc pas notifier deux fois la même APK. Si l'envoi échoue, le journal
 * revient à la version précédente : le cron suivant réessaie.
 *
 * Le tout premier passage enregistre la version courante sans notifier (pas de push rétroactif).
 */
export async function announceRedactionApkUpdateIfNeeded(): Promise<ApkPushOutcome> {
  const manifest = await readApkManifest();
  if (!manifest) return { ok: true, skipped: true, reason: 'manifest_unavailable' };

  const announced = await readAnnouncedVersion();
  if (announced !== null && announced >= manifest.versionCode) {
    return {
      ok: true,
      skipped: true,
      reason: 'already_announced',
      versionCode: manifest.versionCode,
      versionName: manifest.versionName,
    };
  }
  if (announced === null) {
    // Aucun journal lisible (CMS indisponible ou première exécution) : ne rien envoyer
    // tant que la version courante n'a pas pu être enregistrée comme point de départ.
    const baseline = await rememberAnnouncedVersion({
      versionCode: manifest.versionCode,
      versionName: manifest.versionName,
      recipients: 0,
    });
    return {
      ok: baseline,
      skipped: true,
      reason: baseline ? 'baseline_recorded' : 'log_unavailable',
      versionCode: manifest.versionCode,
      versionName: manifest.versionName,
    };
  }

  // Réservation avant envoi : c'est elle qui garantit « une seule notification par version ».
  const claimed = await rememberAnnouncedVersion({
    versionCode: manifest.versionCode,
    versionName: manifest.versionName,
    recipients: 0,
  });
  if (!claimed) {
    return {
      ok: true,
      skipped: true,
      reason: 'log_unavailable',
      versionCode: manifest.versionCode,
      versionName: manifest.versionName,
    };
  }

  const rollback = async () => {
    await rememberAnnouncedVersion({
      versionCode: announced,
      versionName: manifest.versionName,
      recipients: 0,
    }).catch(() => undefined);
  };

  const { title, body } = buildApkPushMessage(manifest);
  try {
    const response = await fetch(`${redactionOrigin()}${ANNOUNCE_PATH}`, {
      method: 'POST',
      headers: internalHeaders(),
      body: JSON.stringify({
        title,
        body,
        url: '/profil',
        versionCode: manifest.versionCode,
      }),
      cache: 'no-store',
    });
    const data = (await response.json().catch(() => ({}))) as {
      sent?: number;
      failed?: number;
      error?: string;
      skipped?: boolean;
      reason?: string;
    };
    if (!response.ok) {
      await rollback();
      return {
        ok: false,
        reason: data.error || `HTTP ${response.status}`,
        versionCode: manifest.versionCode,
        versionName: manifest.versionName,
      };
    }
    if (data.skipped) {
      // `already_sent` : une instance concurrente a diffusé — le journal doit rester à cette
      // version. `firebase_not_configured` : rien n'est parti — on rend la main au cron suivant.
      if (data.reason !== 'already_sent') await rollback();
      return {
        ok: true,
        skipped: true,
        reason: data.reason ?? 'skipped',
        versionCode: manifest.versionCode,
        versionName: manifest.versionName,
      };
    }
    const sent = typeof data.sent === 'number' ? data.sent : 0;
    await rememberAnnouncedVersion({
      versionCode: manifest.versionCode,
      versionName: manifest.versionName,
      recipients: sent,
    }).catch(() => undefined);
    return {
      ok: true,
      sent,
      failed: data.failed,
      versionCode: manifest.versionCode,
      versionName: manifest.versionName,
    };
  } catch (error) {
    await rollback();
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'apk_push_failed',
      versionCode: manifest.versionCode,
      versionName: manifest.versionName,
    };
  }
}
