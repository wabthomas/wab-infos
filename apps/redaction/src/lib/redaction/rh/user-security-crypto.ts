import 'server-only';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPublicKey,
  randomBytes,
  scryptSync,
  timingSafeEqual,
  verify as verifySignature,
} from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function hashPinCode(pin: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? randomBytes(16).toString('hex');
  const derived = scryptSync(pin, actualSalt, 32).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPinCode(pin: string, storedHash: string, storedSalt: string): boolean {
  if (!storedHash || !storedSalt) return false;
  const candidate = scryptSync(pin, storedSalt, 32);
  const expected = Buffer.from(storedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export function generateTotpSecret(byteLength = 20): string {
  const bytes = randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Computes a 6-digit RFC 6238 TOTP token using HMAC-SHA1. */
export function computeTotpCode(secret: string, timeMs = Date.now(), stepSeconds = 30): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(timeMs / 1000 / stepSeconds);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, token: string, windowSteps = 1, nowMs = Date.now()): boolean {
  const normalized = token.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  const suppliedBuf = Buffer.from(normalized, 'utf8');
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const expected = computeTotpCode(secret, nowMs + delta * 30_000);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (suppliedBuf.length === expectedBuf.length && timingSafeEqual(suppliedBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export function buildTotpOtpAuthUri(email: string, secret: string, issuer = 'Wab-infos RH'): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

export function generateRecoveryCodes(count = 8): { plain: string[]; hashes: string[] } {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const partA = randomBytes(2).toString('hex').toUpperCase();
    const partB = randomBytes(2).toString('hex').toUpperCase();
    const code = `${partA}-${partB}`;
    plain.push(code);
    hashes.push(hashRecoveryCode(code));
  }
  return { plain, hashes };
}

export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

export function isValidIanaTimezone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed || trimmed.length > 80) return false;
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export interface PendingTwoFactorPayload {
  jwt: string;
  userId: number;
  email: string;
  remember: boolean;
  exp: number;
}

function deriveAes256Key(secret: string): Buffer {
  return createHash('sha256').update(`wab-2fa-v1:${secret}`).digest();
}

/** Chiffre un jeton temporaire de session en attente de validation 2FA (AES-256-GCM). */
export function sealPendingTwoFactorToken(
  payload: Omit<PendingTwoFactorPayload, 'exp'>,
  secret: string,
  ttlMs = 5 * 60_000,
): string {
  const fullPayload: PendingTwoFactorPayload = {
    ...payload,
    email: payload.email.trim().toLowerCase(),
    exp: Date.now() + ttlMs,
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveAes256Key(secret), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(fullPayload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/** Déchiffre et vérifie l'expiration d'un jeton temporaire 2FA. */
export function openPendingTwoFactorToken(
  token: string,
  secret: string,
  nowMs = Date.now(),
): PendingTwoFactorPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const encrypted = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || encrypted.length === 0) return null;
    const decipher = createDecipheriv('aes-256-gcm', deriveAes256Key(secret), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as Partial<PendingTwoFactorPayload>;
    if (
      typeof parsed.jwt !== 'string' ||
      !parsed.jwt ||
      typeof parsed.userId !== 'number' ||
      !Number.isSafeInteger(parsed.userId) ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < nowMs
    ) {
      return null;
    }
    return {
      jwt: parsed.jwt,
      userId: parsed.userId,
      email: parsed.email.trim().toLowerCase(),
      remember: parsed.remember !== false,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function encodePasskeyPublicKey(spkiBase64Url: string, alg: number): string {
  return JSON.stringify({ spki: spkiBase64Url.trim(), alg });
}

export function parsePasskeyPublicKey(raw: string | null | undefined): { spki: string; alg: number } | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as { spki?: unknown; alg?: unknown };
    if (typeof parsed.spki === 'string' && parsed.spki.length > 0 && typeof parsed.alg === 'number') {
      return { spki: parsed.spki, alg: parsed.alg };
    }
  } catch {
    // Fallback legacy raw base64url SPKI (-7 ES256)
    if (/^[A-Za-z0-9_-]{32,}$/.test(trimmed)) {
      return { spki: trimmed, alg: -7 };
    }
  }
  return null;
}

/** Vérifie cryptographiquement une assertion WebAuthn (challenge, origine, flag UP, signature SPKI DER). */
export function verifyWebAuthnAssertionSignature(params: {
  storedPublicKey: string | null | undefined;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  expectedChallenge: string;
  expectedOrigins: string[];
}): { ok: boolean; error?: string; signCount?: number } {
  const keyInfo = parsePasskeyPublicKey(params.storedPublicKey);
  if (!keyInfo) {
    return {
      ok: false,
      error: 'Cette Passkey ne contient pas de clé publique vérifiable. Supprimez-la puis réenregistrez-la dans vos paramètres.',
    };
  }

  let clientDataBuf: Buffer;
  let clientData: { type?: unknown; challenge?: unknown; origin?: unknown };
  try {
    clientDataBuf = Buffer.from(params.clientDataJSON, 'base64url');
    clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
      type?: unknown;
      challenge?: unknown;
      origin?: unknown;
    };
  } catch {
    return { ok: false, error: 'clientDataJSON WebAuthn invalide.' };
  }

  if (clientData.type !== 'webauthn.get') {
    return { ok: false, error: 'Type d’assertion WebAuthn invalide.' };
  }
  if (typeof clientData.challenge !== 'string') {
    return { ok: false, error: 'Défi WebAuthn absent.' };
  }
  const actualCh = Buffer.from(clientData.challenge, 'utf8');
  const expectedCh = Buffer.from(params.expectedChallenge, 'utf8');
  if (actualCh.length !== expectedCh.length || !timingSafeEqual(actualCh, expectedCh)) {
    return { ok: false, error: 'Défi WebAuthn expiré ou différent.' };
  }

  if (
    typeof clientData.origin !== 'string' ||
    (params.expectedOrigins.length > 0 && !params.expectedOrigins.includes(clientData.origin))
  ) {
    return { ok: false, error: 'Origine WebAuthn non autorisée.' };
  }

  const authDataBuf = Buffer.from(params.authenticatorData, 'base64url');
  if (authDataBuf.length < 37) {
    return { ok: false, error: 'Données d’authentification incomplètes.' };
  }
  const userPresent = (authDataBuf[32] & 0x01) === 0x01;
  if (!userPresent) {
    return { ok: false, error: 'Présence utilisateur non confirmée.' };
  }
  const signCount = authDataBuf.readUInt32BE(33);

  try {
    const clientDataHash = createHash('sha256').update(clientDataBuf).digest();
    const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
    const signatureBuf = Buffer.from(params.signature, 'base64url');
    const spkiDer = Buffer.from(keyInfo.spki, 'base64url');
    const publicKey = createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });

    const valid =
      keyInfo.alg === -7
        ? verifySignature('sha256', signedPayload, { key: publicKey, dsaEncoding: 'der' }, signatureBuf)
        : verifySignature('sha256', signedPayload, publicKey, signatureBuf);

    if (!valid) {
      return { ok: false, error: 'Signature Passkey invalide.' };
    }
    return { ok: true, signCount };
  } catch {
    return { ok: false, error: 'Échec de vérification cryptographique de la Passkey.' };
  }
}
