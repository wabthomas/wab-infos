import 'server-only';
import { db } from './database';
import { seasonalWishDetailsForDate } from './brand';
import { notifyAllEditors } from '@/lib/redaction/web-push';
import { isFirebaseAdminConfigured } from '@/lib/firebase/config';

let tableReadyPromise: Promise<void> | null = null;
let inFlightKey: string | null = null;

async function ensureFestivePushTable(): Promise<void> {
  if (!tableReadyPromise) {
    tableReadyPromise = (async () => {
      await db().query(`
        CREATE SCHEMA IF NOT EXISTS redaction_rh;
        CREATE TABLE IF NOT EXISTS redaction_rh.festive_wish_push_log (
          wish_key varchar(80) PRIMARY KEY,
          wish_title text NOT NULL,
          sent_count integer NOT NULL DEFAULT 0,
          sent_at timestamptz NOT NULL DEFAULT now()
        );
      `);
    })().catch((err) => {
      tableReadyPromise = null;
      throw err;
    });
  }
  await tableReadyPromise;
}

function kinshasaCalendarDate(now = new Date()): Date {
  const kinshasaMs = now.getTime() + 60 * 60 * 1000;
  const shifted = new Date(kinshasaMs);
  return new Date(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    shifted.getUTCHours(),
    shifted.getUTCMinutes(),
  );
}

/**
 * Envoie une notification push idempotente (une seule fois par fête et par année) à tous
 * les utilisateurs enregistrés lorsque la date du jour correspond à une célébration.
 */
export async function sendFestiveWishPushIfNeeded(
  now = new Date(),
): Promise<{ triggered: boolean; wishKey: string | null; sent: number; failed: number }> {
  const details = seasonalWishDetailsForDate(kinshasaCalendarDate(now));
  if (!details) {
    return { triggered: false, wishKey: null, sent: 0, failed: 0 };
  }
  if (!isFirebaseAdminConfigured()) {
    return { triggered: false, wishKey: details.key, sent: 0, failed: 0 };
  }
  if (inFlightKey === details.key) {
    return { triggered: false, wishKey: details.key, sent: 0, failed: 0 };
  }

  inFlightKey = details.key;
  try {
    await ensureFestivePushTable();
    const claim = await db().query<{ wish_key: string }>(
      `INSERT INTO redaction_rh.festive_wish_push_log (wish_key, wish_title, sent_count)
       VALUES ($1, $2, 0)
       ON CONFLICT (wish_key) DO NOTHING
       RETURNING wish_key`,
      [details.key, details.title],
    );
    if (claim.rowCount === 0) {
      return { triggered: false, wishKey: details.key, sent: 0, failed: 0 };
    }

    const result = await notifyAllEditors({
      title: details.title,
      body: details.message,
      url: '/',
    });

    if (result.sent > 0) {
      await db()
        .query(
          `UPDATE redaction_rh.festive_wish_push_log SET sent_count = $2 WHERE wish_key = $1`,
          [details.key, result.sent],
        )
        .catch(() => undefined);
    } else if (result.failed === 0) {
      // Aucun abonné push trouvé pour l'instant : ne pas marquer comme envoyé définitivement.
      await db()
        .query(`DELETE FROM redaction_rh.festive_wish_push_log WHERE wish_key = $1`, [details.key])
        .catch(() => undefined);
      return { triggered: false, wishKey: details.key, sent: 0, failed: 0 };
    }

    return { triggered: true, wishKey: details.key, sent: result.sent, failed: result.failed };
  } catch (err) {
    console.warn('[festive-push] ignoré:', err instanceof Error ? err.message : 'erreur');
    return { triggered: false, wishKey: details.key, sent: 0, failed: 0 };
  } finally {
    if (inFlightKey === details.key) inFlightKey = null;
  }
}
