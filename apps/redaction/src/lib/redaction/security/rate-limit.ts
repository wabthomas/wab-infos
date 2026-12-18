import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';

type Bucket = {
  key: string;
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();
const MAX_KEYS = 5_000;

let sweeper: ReturnType<typeof setInterval> | null = null;

function sweep(now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  if (buckets.size > MAX_KEYS) {
    const sorted = [...buckets.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
    for (const [key] of sorted.slice(0, buckets.size - MAX_KEYS)) buckets.delete(key);
  }
}

function startSweeper() {
  if (sweeper) return;
  sweeper = setInterval(() => sweep(Date.now()), 60_000);
  if (typeof sweeper === 'object' && 'unref' in sweeper) sweeper.unref();
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
};

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now()
): RateLimitResult {
  startSweeper();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { key, count: 1, resetAt });
    return { allowed: true, remaining: limit - 1, resetAt, retryAfterSeconds: Math.ceil(windowMs / 1000) };
  }
  bucket.count += 1;
  const remaining = Math.max(0, limit - bucket.count);
  const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  return {
    allowed: bucket.count <= limit,
    remaining,
    resetAt: bucket.resetAt,
    retryAfterSeconds,
  };
}

export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

function sanitizeIp(raw: string | null | undefined): string {
  if (!raw) return '';
  let candidate = raw.trim();
  if (candidate.startsWith('::ffff:')) candidate = candidate.slice(7);
  // Refuse des valeurs arbitraires ou trop longues pouvant saturer la clé.
  if (!candidate || candidate.length > 64 || !/^[0-9a-fA-F:.]+$/.test(candidate)) return '';
  return candidate;
}

/**
 * Résout l'IP réelle en privilégiant l'en-tête injecté par Cloudflare (`cf-connecting-ip`)
 * puis `x-real-ip` avant le dernier saut de `x-forwarded-for`, afin d'empêcher
 * l'usurpation par injection d'un faux `X-Forwarded-For: 1.2.3.4` en tête de liste.
 */
export function clientAddressFromHeaders(headerList: Headers): string {
  const cf = sanitizeIp(headerList.get('cf-connecting-ip'));
  if (cf) return cf;

  const trueClient = sanitizeIp(headerList.get('true-client-ip'));
  if (trueClient) return trueClient;

  const realIp = sanitizeIp(headerList.get('x-real-ip'));
  if (realIp) return realIp;

  const forwarded = headerList.get('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded.split(',').map((part) => sanitizeIp(part)).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }

  return 'unknown';
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
  };
  if (!result.allowed) headers['Retry-After'] = String(result.retryAfterSeconds);
  return headers;
}

/** Vérification à temps constant d'un secret interne (cron, revalidation, push). */
export function hasValidInternalSecret(
  supplied: string | null | undefined,
  ...candidates: Array<string | undefined | null>
): boolean {
  const received = typeof supplied === 'string' ? supplied.trim() : '';
  if (!received) return false;
  const receivedDigest = createHash('sha256').update(received).digest();
  let matched = false;
  for (const candidate of candidates) {
    const expected = typeof candidate === 'string' ? candidate.trim() : '';
    if (expected.length < 16) continue;
    const expectedDigest = createHash('sha256').update(expected).digest();
    if (timingSafeEqual(receivedDigest, expectedDigest)) {
      matched = true;
    }
  }
  return matched;
}
