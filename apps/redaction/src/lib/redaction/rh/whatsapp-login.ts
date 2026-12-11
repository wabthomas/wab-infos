import 'server-only';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { db } from './database';
import { formatInternationalPhoneInput, maskWhatsAppNumber, normalizeWhatsAppNumber } from './whatsapp';
import { sendWhatsAppLoginOtp } from './whatsapp-settings';

const OTP_TTL_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 45;

function otpSecret(): string {
  const secret =
    process.env.REVALIDATION_SECRET?.trim() ||
    process.env.PUSH_SECRET?.trim() ||
    process.env.STRAPI_API_TOKEN?.trim() ||
    '';
  if (!secret) throw new Error('Configuration de sécurité manquante');
  return secret;
}

function hashOtpCode(challengeId: string, code: string): string {
  return createHmac('sha256', otpSecret()).update(`${challengeId}:${code}`).digest('hex');
}

function sameHash(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Résout les chiffres internationaux d'un numéro (accepte +243... et 09xxxxxxxx).
 */
export function resolveLoginPhoneDigits(raw: string): string | null {
  const formatted = formatInternationalPhoneInput(raw);
  return formatted ? normalizeWhatsAppNumber(formatted) : null;
}

interface MatchedCollaborator {
  collaboratorId: string;
  accountId: number;
  accountEmail: string;
  phoneDigits: string;
}

async function findCollaboratorByPhoneDigits(digits: string): Promise<{ ok: true; match: MatchedCollaborator } | { ok: false; error: string }> {
  // Accepte également en base une fiche historique saisie sans +243 (ex. 0991850610 -> 243991850610)
  const localRdcDigits = digits.startsWith('243') && digits.length >= 11 ? `0${digits.slice(3)}` : '';
  const result = await db().query<{ collaborator_id: string; account_id: number; account_email: string; stored_phone: string }>(
    `SELECT c.id AS collaborator_id, l.account_id, lower(l.account_email) AS account_email, p.phone AS stored_phone
     FROM redaction_rh.collaborators c
     JOIN redaction_rh.employee_profiles p ON p.collaborator_id = c.id
     JOIN redaction_rh.account_links l ON l.collaborator_id = c.id
     WHERE NOT c.archived
       AND (
         regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g') = $1
         OR ($2 <> '' AND regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g') = $2)
       )`,
    [digits, localRdcDigits],
  );

  if (!result.rowCount) {
    return { ok: false, error: 'Aucun compte RH actif associé à ce numéro WhatsApp. Vérifiez le numéro sur votre fiche RH.' };
  }
  if (result.rowCount > 1) {
    return { ok: false, error: 'Ce numéro est associé à plusieurs fiches RH. Contactez un administrateur.' };
  }
  const row = result.rows[0];
  return {
    ok: true,
    match: {
      collaboratorId: row.collaborator_id,
      accountId: row.account_id,
      accountEmail: row.account_email,
      phoneDigits: digits,
    },
  };
}

export async function requestWhatsAppLoginCode(
  rawPhone: string,
): Promise<{ ok: true; maskedPhone: string; expiresInSeconds: number } | { ok: false; status: number; error: string }> {
  const digits = resolveLoginPhoneDigits(rawPhone);
  if (!digits) {
    return { ok: false, status: 400, error: 'Saisissez un numéro WhatsApp valide (ex. +243 991 850 610 ou 0991850610).' };
  }

  const lookup = await findCollaboratorByPhoneDigits(digits);
  if (!lookup.ok) {
    return { ok: false, status: 404, error: lookup.error };
  }
  const { collaboratorId, accountId, accountEmail } = lookup.match;

  const recent = await db().query<{ wait_sec: number }>(
    `SELECT GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((created_at + ($2 || ' seconds')::interval) - now()))))::int AS wait_sec
     FROM redaction_rh.whatsapp_login_codes
     WHERE phone_digits = $1
       AND consumed_at IS NULL
       AND created_at > now() - ($2 || ' seconds')::interval
     ORDER BY created_at DESC
     LIMIT 1`,
    [digits, RESEND_COOLDOWN_SECONDS],
  );
  if (recent.rowCount) {
    const wait = recent.rows[0].wait_sec;
    return { ok: false, status: 429, error: `Patientez ${wait} s avant de demander un nouveau code.` };
  }

  const challengeId = randomUUID();
  const code = String(randomInt(100000, 1000000));
  const codeHash = hashOtpCode(challengeId, code);

  await db().query(
    `INSERT INTO redaction_rh.whatsapp_login_codes
       (id, collaborator_id, account_id, account_email, phone_digits, code_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() + ($7 || ' minutes')::interval)`,
    [challengeId, collaboratorId, accountId, accountEmail, digits, codeHash, OTP_TTL_MINUTES],
  );

  const sendRes = await sendWhatsAppLoginOtp(digits, code);
  if (!sendRes.ok) {
    await db().query('DELETE FROM redaction_rh.whatsapp_login_codes WHERE id = $1', [challengeId]).catch(() => undefined);
    const errorMsg = sendRes.missingTemplate
      ? sendRes.error || 'Le modèle WhatsApp de connexion n’est pas encore approuvé chez Meta.'
      : sendRes.skipped === 'disabled'
        ? 'L’envoi WhatsApp n’est pas activé pour le moment.'
        : 'Impossible d’envoyer le code sur WhatsApp pour le moment. Réessayez ou utilisez l’e-mail / Google.';
    return { ok: false, status: 503, error: errorMsg };
  }

  return {
    ok: true,
    maskedPhone: maskWhatsAppNumber(digits),
    expiresInSeconds: OTP_TTL_MINUTES * 60,
  };
}

export async function verifyWhatsAppLoginCode(
  rawPhone: string,
  rawCode: string,
): Promise<{ ok: true; accountId: number; accountEmail: string; collaboratorId: string } | { ok: false; status: number; error: string }> {
  const digits = resolveLoginPhoneDigits(rawPhone);
  if (!digits) {
    return { ok: false, status: 400, error: 'Numéro WhatsApp invalide.' };
  }
  const code = rawCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, status: 400, error: 'Saisissez le code de confirmation à 6 chiffres.' };
  }

  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const res = await client.query<{
      id: string;
      collaborator_id: string;
      account_id: number;
      account_email: string;
      code_hash: string;
      attempts: number;
      max_attempts: number;
    }>(
      `SELECT id, collaborator_id, account_id, account_email, code_hash, attempts, max_attempts
       FROM redaction_rh.whatsapp_login_codes
       WHERE phone_digits = $1
         AND consumed_at IS NULL
         AND expires_at > now()
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [digits],
    );

    if (!res.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false, status: 401, error: 'Code expiré ou introuvable. Demandez un nouveau code.' };
    }

    const row = res.rows[0];
    if (row.attempts >= row.max_attempts) {
      await client.query('UPDATE redaction_rh.whatsapp_login_codes SET consumed_at = now() WHERE id = $1', [row.id]);
      await client.query('COMMIT');
      return { ok: false, status: 401, error: 'Nombre maximal de tentatives atteint. Demandez un nouveau code.' };
    }

    const expected = hashOtpCode(row.id, code);
    if (!sameHash(expected, row.code_hash)) {
      const nextAttempts = row.attempts + 1;
      const exhausted = nextAttempts >= row.max_attempts;
      await client.query(
        'UPDATE redaction_rh.whatsapp_login_codes SET attempts = $2, consumed_at = CASE WHEN $3 THEN now() ELSE NULL END WHERE id = $1',
        [row.id, nextAttempts, exhausted],
      );
      await client.query('COMMIT');
      return {
        ok: false,
        status: 401,
        error: exhausted
          ? 'Code incorrect. Limite de tentatives atteinte, demandez un nouveau code.'
          : 'Code de confirmation incorrect.',
      };
    }

    const collab = await client.query(
      `SELECT 1 FROM redaction_rh.collaborators c
       JOIN redaction_rh.account_links l ON l.collaborator_id = c.id
       WHERE c.id = $1 AND NOT c.archived AND l.account_id = $2 AND lower(l.account_email) = lower($3)`,
      [row.collaborator_id, row.account_id, row.account_email],
    );
    if (!collab.rowCount) {
      await client.query('UPDATE redaction_rh.whatsapp_login_codes SET consumed_at = now() WHERE id = $1', [row.id]);
      await client.query('COMMIT');
      return { ok: false, status: 403, error: 'Compte RH inactif ou délié.' };
    }

    await client.query(
      'UPDATE redaction_rh.whatsapp_login_codes SET consumed_at = now() WHERE phone_digits = $1 AND consumed_at IS NULL',
      [digits],
    );
    await client.query(
      'INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id) VALUES ($1, $2, $3)',
      [row.account_email, 'whatsapp_login', row.collaborator_id],
    );
    await client.query('COMMIT');

    return {
      ok: true,
      accountId: row.account_id,
      accountEmail: row.account_email,
      collaboratorId: row.collaborator_id,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
