import 'server-only';
import { randomBytes, randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { db } from './database';
import type { RhPrincipal } from './principal';
import {
  buildTotpOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  hashPinCode,
  hashRecoveryCode,
  isValidIanaTimezone,
  isValidPinFormat,
  verifyPinCode,
  verifyTotpCode,
} from './user-security-crypto';

export interface UserPasskeySummary {
  id: string;
  label: string;
  deviceInfo: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface UserSecuritySummary {
  timezone: string;
  pinEnabled: boolean;
  pinProtectSensitive: boolean;
  pinUpdatedAt: string | null;
  totpEnabled: boolean;
  totpPendingSecret: string | null;
  totpQrDataUrl: string | null;
  totpEnabledAt: string | null;
  recoveryCodesRemaining: number;
  biometricFingerprint: boolean;
  biometricFaceId: boolean;
  biometricProtectSensitive: boolean;
  passkeys: UserPasskeySummary[];
}

export const SUPPORTED_TIMEZONES = [
  { value: 'Africa/Kinshasa', label: 'Kinshasa (WAT, UTC+1)' },
  { value: 'Africa/Lubumbashi', label: 'Lubumbashi / Goma / Bukavu (CAT, UTC+2)' },
  { value: 'Africa/Brazzaville', label: 'Brazzaville (WAT, UTC+1)' },
  { value: 'Africa/Kigali', label: 'Kigali (CAT, UTC+2)' },
  { value: 'Africa/Nairobi', label: 'Nairobi (EAT, UTC+3)' },
  { value: 'Europe/Paris', label: 'Paris (CET/CEST)' },
  { value: 'Europe/Brussels', label: 'Bruxelles (CET/CEST)' },
  { value: 'UTC', label: 'Temps universel coordonné (UTC)' },
] as const;

let schemaReadyPromise: Promise<void> | null = null;

async function ensureSecuritySchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const client = await db().connect();
      try {
        await client.query(`
          CREATE TABLE IF NOT EXISTS redaction_rh.user_security_settings (
            account_id integer NOT NULL,
            account_email varchar(320) NOT NULL,
            timezone varchar(80) NOT NULL DEFAULT 'Africa/Kinshasa',
            pin_hash text,
            pin_salt text,
            pin_length smallint,
            pin_protect_sensitive boolean NOT NULL DEFAULT false,
            pin_updated_at timestamptz,
            totp_secret text,
            totp_enabled boolean NOT NULL DEFAULT false,
            totp_recovery_hashes jsonb NOT NULL DEFAULT '[]'::jsonb,
            totp_enabled_at timestamptz,
            biometric_fingerprint boolean NOT NULL DEFAULT false,
            biometric_face_id boolean NOT NULL DEFAULT false,
            biometric_protect_sensitive boolean NOT NULL DEFAULT false,
            updated_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (account_id, account_email)
          );
          CREATE TABLE IF NOT EXISTS redaction_rh.user_passkeys (
            id uuid PRIMARY KEY,
            account_id integer NOT NULL,
            account_email varchar(320) NOT NULL,
            credential_id text NOT NULL UNIQUE,
            public_key text,
            transports jsonb NOT NULL DEFAULT '[]'::jsonb,
            label varchar(100) NOT NULL,
            device_info varchar(120) NOT NULL DEFAULT '',
            created_at timestamptz NOT NULL DEFAULT now(),
            last_used_at timestamptz
          );
          ALTER TABLE redaction_rh.user_security_settings
            ADD COLUMN IF NOT EXISTS pin_length smallint;
        `);
      } finally {
        client.release();
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

type SettingsRow = {
  timezone: string;
  pin_hash: string | null;
  pin_salt: string | null;
  pin_length: number | null;
  pin_protect_sensitive: boolean;
  pin_updated_at: string | Date | null;
  totp_secret: string | null;
  totp_enabled: boolean;
  totp_recovery_hashes: string[] | null;
  totp_enabled_at: string | Date | null;
  biometric_fingerprint: boolean;
  biometric_face_id: boolean;
  biometric_protect_sensitive: boolean;
};

async function ensureSettingsRow(principal: RhPrincipal): Promise<SettingsRow> {
  await ensureSecuritySchema();
  const email = principal.email.toLowerCase();
  const res = await db().query<SettingsRow>(
    `INSERT INTO redaction_rh.user_security_settings (account_id, account_email)
     VALUES ($1, $2)
     ON CONFLICT (account_id, account_email) DO UPDATE SET updated_at = redaction_rh.user_security_settings.updated_at
     RETURNING timezone, pin_hash, pin_salt, pin_length, pin_protect_sensitive, pin_updated_at,
               totp_secret, totp_enabled, totp_recovery_hashes, totp_enabled_at,
               biometric_fingerprint, biometric_face_id, biometric_protect_sensitive`,
    [principal.id, email],
  );
  return res.rows[0];
}

function toIso(value: string | Date | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

export async function getUserSecuritySummary(principal: RhPrincipal): Promise<UserSecuritySummary> {
  const email = principal.email.toLowerCase();
  const row = await ensureSettingsRow(principal);
  const passkeyRes = await db().query<{
    id: string;
    label: string;
    deviceInfo: string;
    createdAt: string | Date;
    lastUsedAt: string | Date | null;
  }>(
    `SELECT id::text AS id, label, device_info AS "deviceInfo",
            created_at AS "createdAt", last_used_at AS "lastUsedAt"
     FROM redaction_rh.user_passkeys
     WHERE account_id = $1 AND account_email = $2
     ORDER BY created_at DESC`,
    [principal.id, email],
  );

  let totpPendingSecret: string | null = null;
  let totpQrDataUrl: string | null = null;
  if (!row.totp_enabled && row.totp_secret) {
    totpPendingSecret = row.totp_secret;
    const uri = buildTotpOtpAuthUri(email, row.totp_secret);
    totpQrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 220 }).catch(() => null);
  }

  return {
    timezone: row.timezone || 'Africa/Kinshasa',
    pinEnabled: Boolean(row.pin_hash),
    pinProtectSensitive: Boolean(row.pin_protect_sensitive),
    pinUpdatedAt: toIso(row.pin_updated_at),
    totpEnabled: Boolean(row.totp_enabled),
    totpPendingSecret,
    totpQrDataUrl,
    totpEnabledAt: toIso(row.totp_enabled_at),
    recoveryCodesRemaining: Array.isArray(row.totp_recovery_hashes) ? row.totp_recovery_hashes.length : 0,
    biometricFingerprint: Boolean(row.biometric_fingerprint),
    biometricFaceId: Boolean(row.biometric_face_id),
    biometricProtectSensitive: Boolean(row.biometric_protect_sensitive),
    passkeys: passkeyRes.rows.map((item) => ({
      id: item.id,
      label: item.label,
      deviceInfo: item.deviceInfo,
      createdAt: toIso(item.createdAt) ?? new Date().toISOString(),
      lastUsedAt: toIso(item.lastUsedAt),
    })),
  };
}

export async function updateUserTimezone(principal: RhPrincipal, timezone: string): Promise<string> {
  if (!isValidIanaTimezone(timezone)) {
    throw new Error('Fuseau horaire invalide.');
  }
  await ensureSettingsRow(principal);
  const clean = timezone.trim();
  await db().query(
    `UPDATE redaction_rh.user_security_settings
     SET timezone = $3, updated_at = now()
     WHERE account_id = $1 AND account_email = $2`,
    [principal.id, principal.email.toLowerCase(), clean],
  );
  return clean;
}

export async function setOrChangeUserPin(
  principal: RhPrincipal,
  input: { currentPin?: string; newPin: string; protectSensitive?: boolean },
): Promise<void> {
  if (!isValidPinFormat(input.newPin)) {
    throw new Error('Le code PIN doit contenir entre 4 et 6 chiffres.');
  }
  const row = await ensureSettingsRow(principal);
  if (row.pin_hash && row.pin_salt) {
    if (!input.currentPin || !verifyPinCode(input.currentPin, row.pin_hash, row.pin_salt)) {
      throw new Error('Code PIN actuel incorrect.');
    }
  }
  const { hash, salt } = hashPinCode(input.newPin);
  await db().query(
    `UPDATE redaction_rh.user_security_settings
     SET pin_hash = $3,
         pin_salt = $4,
         pin_length = $5,
         pin_protect_sensitive = COALESCE($6, pin_protect_sensitive),
         pin_updated_at = now(),
         updated_at = now()
     WHERE account_id = $1 AND account_email = $2`,
    [
      principal.id,
      principal.email.toLowerCase(),
      hash,
      salt,
      input.newPin.length,
      typeof input.protectSensitive === 'boolean' ? input.protectSensitive : null,
    ],
  );
}

export async function updatePinProtectionOnly(principal: RhPrincipal, protectSensitive: boolean): Promise<void> {
  const row = await ensureSettingsRow(principal);
  if (!row.pin_hash) {
    throw new Error('Définissez d’abord un code PIN.');
  }
  await db().query(
    `UPDATE redaction_rh.user_security_settings
     SET pin_protect_sensitive = $3, updated_at = now()
     WHERE account_id = $1 AND account_email = $2`,
    [principal.id, principal.email.toLowerCase(), protectSensitive],
  );
}

export async function disableUserPin(principal: RhPrincipal, currentPin: string): Promise<void> {
  const row = await ensureSettingsRow(principal);
  if (!row.pin_hash || !row.pin_salt) return;
  if (!verifyPinCode(currentPin, row.pin_hash, row.pin_salt)) {
    throw new Error('Code PIN actuel incorrect.');
  }
  await db().query(
    `UPDATE redaction_rh.user_security_settings
     SET pin_hash = NULL, pin_salt = NULL, pin_length = NULL, pin_protect_sensitive = false, updated_at = now()
     WHERE account_id = $1 AND account_email = $2`,
    [principal.id, principal.email.toLowerCase()],
  );
}

export async function setupTotpSecret(
  principal: RhPrincipal,
): Promise<{ secret: string; qrDataUrl: string }> {
  const email = principal.email.toLowerCase();
  const row = await ensureSettingsRow(principal);
  if (row.totp_enabled) {
    throw new Error('La double authentification (2FA) est déjà activée.');
  }
  const secret = generateTotpSecret();
  await db().query(
    `UPDATE redaction_rh.user_security_settings
     SET totp_secret = $3, updated_at = now()
     WHERE account_id = $1 AND account_email = $2`,
    [principal.id, email, secret],
  );
  const qrDataUrl = await QRCode.toDataURL(buildTotpOtpAuthUri(email, secret), {
    margin: 1,
    width: 220,
  });
  return { secret, qrDataUrl };
}

export async function activateTotp(
  principal: RhPrincipal,
  code: string,
): Promise<{ recoveryCodes: string[] }> {
  const email = principal.email.toLowerCase();
  const row = await ensureSettingsRow(principal);
  if (!row.totp_secret) {
    throw new Error('Aucune clé 2FA en attente. Générez un QR code d’abord.');
  }
  if (!verifyTotpCode(row.totp_secret, code, 1)) {
    throw new Error('Code à 6 chiffres invalide ou expiré.');
  }
  const { plain, hashes } = generateRecoveryCodes(8);
  await db().query(
    `UPDATE redaction_rh.user_security_settings
     SET totp_enabled = true,
         totp_recovery_hashes = $3::jsonb,
         totp_enabled_at = now(),
         updated_at = now()
     WHERE account_id = $1 AND account_email = $2`,
    [principal.id, email, JSON.stringify(hashes)],
  );
  return { recoveryCodes: plain };
}

export async function deactivateTotp(principal: RhPrincipal, code: string): Promise<void> {
  const email = principal.email.toLowerCase();
  const row = await ensureSettingsRow(principal);
  if (!row.totp_enabled || !row.totp_secret) return;
  const recoveryHash = hashRecoveryCode(code);
  const isRecovery = Array.isArray(row.totp_recovery_hashes) && row.totp_recovery_hashes.includes(recoveryHash);
  if (!isRecovery && !verifyTotpCode(row.totp_secret, code, 1)) {
    throw new Error('Code 2FA ou code de secours incorrect.');
  }
  await db().query(
    `UPDATE redaction_rh.user_security_settings
     SET totp_enabled = false,
         totp_secret = NULL,
         totp_recovery_hashes = '[]'::jsonb,
         totp_enabled_at = NULL,
         updated_at = now()
     WHERE account_id = $1 AND account_email = $2`,
    [principal.id, email],
  );
}

export async function updateBiometricPreferences(
  principal: RhPrincipal,
  input: { fingerprint: boolean; faceId: boolean; protectSensitive: boolean },
): Promise<void> {
  await ensureSettingsRow(principal);
  await db().query(
    `UPDATE redaction_rh.user_security_settings
     SET biometric_fingerprint = $3,
         biometric_face_id = $4,
         biometric_protect_sensitive = $5,
         updated_at = now()
     WHERE account_id = $1 AND account_email = $2`,
    [
      principal.id,
      principal.email.toLowerCase(),
      input.fingerprint,
      input.faceId,
      input.protectSensitive,
    ],
  );
}

export function generateWebAuthnChallenge(): string {
  return randomBytes(32).toString('base64url');
}

export async function registerUserPasskey(
  principal: RhPrincipal,
  input: {
    credentialId: string;
    publicKey?: string;
    transports?: string[];
    label: string;
    deviceInfo?: string;
  },
): Promise<UserPasskeySummary> {
  await ensureSecuritySchema();
  const id = randomUUID();
  const label = input.label.trim().slice(0, 100) || 'Passkey appareil';
  const deviceInfo = (input.deviceInfo ?? '').trim().slice(0, 120);
  const res = await db().query<{
    id: string;
    label: string;
    deviceInfo: string;
    createdAt: string | Date;
    lastUsedAt: string | Date | null;
  }>(
    `INSERT INTO redaction_rh.user_passkeys (id, account_id, account_email, credential_id, public_key, transports, label, device_info)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
     RETURNING id::text AS id, label, device_info AS "deviceInfo", created_at AS "createdAt", last_used_at AS "lastUsedAt"`,
    [
      id,
      principal.id,
      principal.email.toLowerCase(),
      input.credentialId.trim(),
      input.publicKey?.slice(0, 4096) ?? null,
      JSON.stringify(Array.isArray(input.transports) ? input.transports.slice(0, 6) : []),
      label,
      deviceInfo,
    ],
  );
  const row = res.rows[0];
  return {
    id: row.id,
    label: row.label,
    deviceInfo: row.deviceInfo,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    lastUsedAt: toIso(row.lastUsedAt),
  };
}

export async function deleteUserPasskey(principal: RhPrincipal, passkeyId: string): Promise<void> {
  await ensureSecuritySchema();
  await db().query(
    `DELETE FROM redaction_rh.user_passkeys
     WHERE id = $1::uuid AND account_id = $2 AND account_email = $3`,
    [passkeyId, principal.id, principal.email.toLowerCase()],
  );
}

/** Indique si la double authentification TOTP est activée pour ce compte. */
export async function getAccountTwoFactorEnabled(accountId: number, email: string): Promise<boolean> {
  await ensureSecuritySchema();
  const res = await db().query<{ totp_enabled: boolean }>(
    `SELECT totp_enabled
     FROM redaction_rh.user_security_settings
     WHERE account_id = $1 AND account_email = $2`,
    [accountId, email.trim().toLowerCase()],
  );
  return Boolean(res.rows[0]?.totp_enabled);
}

/**
 * Vérifie un code TOTP (6 chiffres) ou consomme un code de secours lors de la connexion 2FA.
 */
export async function verifyUserTwoFactorLogin(
  accountId: number,
  email: string,
  code: string,
): Promise<boolean> {
  await ensureSecuritySchema();
  const normalizedEmail = email.trim().toLowerCase();
  const res = await db().query<{
    totp_enabled: boolean;
    totp_secret: string | null;
    totp_recovery_hashes: string[] | null;
  }>(
    `SELECT totp_enabled, totp_secret, totp_recovery_hashes
     FROM redaction_rh.user_security_settings
     WHERE account_id = $1 AND account_email = $2`,
    [accountId, normalizedEmail],
  );
  const row = res.rows[0];
  if (!row?.totp_enabled || !row.totp_secret) return false;

  if (verifyTotpCode(row.totp_secret, code, 1)) {
    return true;
  }

  const recoveryHash = hashRecoveryCode(code);
  const hashes = Array.isArray(row.totp_recovery_hashes) ? row.totp_recovery_hashes : [];
  if (hashes.includes(recoveryHash)) {
    const remaining = hashes.filter((h) => h !== recoveryHash);
    await db().query(
      `UPDATE redaction_rh.user_security_settings
       SET totp_recovery_hashes = $3::jsonb, updated_at = now()
       WHERE account_id = $1 AND account_email = $2`,
      [accountId, normalizedEmail, JSON.stringify(remaining)],
    );
    return true;
  }

  return false;
}

export interface StoredPasskeyRecord {
  id: string;
  accountId: number;
  accountEmail: string;
  credentialId: string;
  publicKey: string | null;
  transports: string[];
}

export async function findPasskeyForVerification(credentialId: string): Promise<StoredPasskeyRecord | null> {
  await ensureSecuritySchema();
  const res = await db().query<{
    id: string;
    accountId: number;
    accountEmail: string;
    credentialId: string;
    publicKey: string | null;
    transports: string[] | null;
  }>(
    `SELECT id::text AS id,
            account_id AS "accountId",
            account_email AS "accountEmail",
            credential_id AS "credentialId",
            public_key AS "publicKey",
            transports
     FROM redaction_rh.user_passkeys
     WHERE credential_id = $1
     LIMIT 1`,
    [credentialId.trim()],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    accountId: Number(row.accountId),
    accountEmail: String(row.accountEmail),
    credentialId: row.credentialId,
    publicKey: row.publicKey,
    transports: Array.isArray(row.transports) ? row.transports : [],
  };
}

export async function touchPasskeyLastUsed(passkeyId: string): Promise<void> {
  await ensureSecuritySchema();
  await db().query(
    `UPDATE redaction_rh.user_passkeys SET last_used_at = now() WHERE id = $1::uuid`,
    [passkeyId],
  );
}

export interface AccountLockConfig {
  lockEnabled: boolean;
  pinEnabled: boolean;
  pinLength: number | null;
  biometricEnabled: boolean;
  biometricFingerprint: boolean;
  biometricFaceId: boolean;
  passkeyCredentials: Array<{ credentialId: string; transports: string[] }>;
}

/** Retourne les options de déverrouillage après inactivité (PIN, biométrie, passkeys liées). */
export async function getAccountLockConfig(principal: RhPrincipal): Promise<AccountLockConfig> {
  const row = await ensureSettingsRow(principal);
  const passkeys = await db().query<{ credentialId: string; transports: string[] | null }>(
    `SELECT credential_id AS "credentialId", transports
     FROM redaction_rh.user_passkeys
     WHERE account_id = $1 AND account_email = $2 AND public_key IS NOT NULL
     ORDER BY last_used_at DESC NULLS LAST, created_at DESC`,
    [principal.id, principal.email.toLowerCase()],
  );
  const pinEnabled = Boolean(row.pin_hash);
  const pinLength =
    typeof row.pin_length === 'number' && row.pin_length >= 4 && row.pin_length <= 6
      ? row.pin_length
      : null;
  const biometricFingerprint = Boolean(row.biometric_fingerprint);
  const biometricFaceId = Boolean(row.biometric_face_id);
  const biometricEnabled = biometricFingerprint || biometricFaceId;
  return {
    lockEnabled: pinEnabled || biometricEnabled,
    pinEnabled,
    pinLength,
    biometricEnabled,
    biometricFingerprint,
    biometricFaceId,
    passkeyCredentials: passkeys.rows.map((p) => ({
      credentialId: p.credentialId,
      transports: Array.isArray(p.transports) ? p.transports : [],
    })),
  };
}

export async function verifyAccountUnlockPin(principal: RhPrincipal, pin: string): Promise<boolean> {
  if (!isValidPinFormat(pin)) return false;
  const row = await ensureSettingsRow(principal);
  if (!row.pin_hash || !row.pin_salt) return false;
  const valid = verifyPinCode(pin, row.pin_hash, row.pin_salt);
  if (valid && !row.pin_length) {
    await db()
      .query(
        `UPDATE redaction_rh.user_security_settings
         SET pin_length = $3
         WHERE account_id = $1 AND account_email = $2 AND pin_length IS NULL`,
        [principal.id, principal.email.toLowerCase(), pin.length],
      )
      .catch(() => undefined);
  }
  return valid;
}
