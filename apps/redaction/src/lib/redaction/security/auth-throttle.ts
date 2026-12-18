import 'server-only';
import { createHash } from 'node:crypto';
import { db } from '@/lib/redaction/rh/database';
import type { RateLimitResult } from './rate-limit';

let tableReadyPromise: Promise<boolean> | null = null;

async function ensureThrottleTable(): Promise<boolean> {
  if (!process.env.REDACTION_RH_DATABASE_URL) return false;
  if (!tableReadyPromise) {
    tableReadyPromise = db()
      .query(
        `CREATE TABLE IF NOT EXISTS redaction_rh.auth_rate_limits (
           bucket_key varchar(255) PRIMARY KEY,
           attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
           window_start timestamptz NOT NULL DEFAULT now(),
           reset_at timestamptz NOT NULL,
           updated_at timestamptz NOT NULL DEFAULT now()
         )`,
      )
      .then(() => true)
      .catch(() => {
        tableReadyPromise = null;
        return false;
      });
  }
  return tableReadyPromise;
}

function stableBucketKey(rawKey: string): string {
  return `auth:${createHash('sha256').update(rawKey).digest('hex')}`;
}

/**
 * Limitation anti-brute-force persistée en PostgreSQL (partagée entre workers Passenger
 * et redémarrages). Retourne `null` si la base n'est pas joignable (le limiteur mémoire reste actif).
 */
export async function checkPersistentAuthRateLimit(
  rawKey: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult | null> {
  if (!(await ensureThrottleTable())) return null;
  const key = stableBucketKey(rawKey);
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  try {
    const res = await db().query<{ attempts: number; reset_ms: string }>(
      `INSERT INTO redaction_rh.auth_rate_limits (bucket_key, attempts, window_start, reset_at, updated_at)
       VALUES ($1, 1, now(), now() + ($2 || ' seconds')::interval, now())
       ON CONFLICT (bucket_key) DO UPDATE SET
         attempts = CASE
           WHEN redaction_rh.auth_rate_limits.reset_at <= now() THEN 1
           ELSE redaction_rh.auth_rate_limits.attempts + 1
         END,
         window_start = CASE
           WHEN redaction_rh.auth_rate_limits.reset_at <= now() THEN now()
           ELSE redaction_rh.auth_rate_limits.window_start
         END,
         reset_at = CASE
           WHEN redaction_rh.auth_rate_limits.reset_at <= now() THEN now() + ($2 || ' seconds')::interval
           ELSE redaction_rh.auth_rate_limits.reset_at
         END,
         updated_at = now()
       RETURNING attempts, GREATEST(1, CEIL(EXTRACT(EPOCH FROM reset_at) * 1000))::text AS reset_ms`,
      [key, windowSec],
    );
    const row = res.rows[0];
    if (!row) return null;
    const resetAt = Number(row.reset_ms);
    const now = Date.now();
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
    return {
      allowed: row.attempts <= limit,
      remaining: Math.max(0, limit - row.attempts),
      resetAt,
      retryAfterSeconds,
    };
  } catch {
    return null;
  }
}

export async function resetPersistentAuthRateLimit(rawKey: string): Promise<void> {
  if (!(await ensureThrottleTable())) return;
  try {
    await db().query('DELETE FROM redaction_rh.auth_rate_limits WHERE bucket_key = $1', [
      stableBucketKey(rawKey),
    ]);
  } catch {
    // best-effort
  }
}
