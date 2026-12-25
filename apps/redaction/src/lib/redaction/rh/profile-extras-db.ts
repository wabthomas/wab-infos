import 'server-only';
import { db } from './database';
import type { RhPrincipal } from './principal';
import { COVER_PRESETS, type CoverPreset, type ProfileSocialLinks, type RhProfileDetails } from './account-menu';

export { COVER_PRESETS, type CoverPreset, type ProfileSocialLinks, type RhProfileDetails };

let schemaReadyPromise: Promise<void> | null = null;

async function ensureProfileExtrasSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await db().query(`
        CREATE TABLE IF NOT EXISTS redaction_rh.user_profile_extras (
          account_id integer NOT NULL,
          account_email varchar(320) NOT NULL,
          display_name varchar(120) NOT NULL DEFAULT '',
          username varchar(60) NOT NULL DEFAULT '',
          bio_info varchar(280) NOT NULL DEFAULT '',
          phone varchar(40) NOT NULL DEFAULT '',
          cover_preset varchar(32) NOT NULL DEFAULT 'wab',
          cover_bytes bytea,
          cover_mime varchar(40),
          avatar_bytes bytea,
          avatar_mime varchar(40),
          social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
          updated_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (account_id, account_email)
        );
        ALTER TABLE redaction_rh.user_profile_extras
          ADD COLUMN IF NOT EXISTS display_name varchar(120) NOT NULL DEFAULT '';
        ALTER TABLE redaction_rh.user_profile_extras
          ADD COLUMN IF NOT EXISTS avatar_bytes bytea;
        ALTER TABLE redaction_rh.user_profile_extras
          ADD COLUMN IF NOT EXISTS avatar_mime varchar(40);
      `);
    })().catch((error) => {
      schemaReadyPromise = null;
      throw error;
    });
  }
  await schemaReadyPromise;
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

export function normalizeUsername(value: unknown): string {
  return cleanText(value, 60)
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '');
}

export function normalizeSocialUrl(value: unknown, kind: keyof ProfileSocialLinks): string {
  const raw = cleanText(value, 240);
  if (!raw) return '';
  if (kind === 'whatsapp') {
    if (/^https?:\/\//i.test(raw)) return raw;
    const digits = raw.replace(/[^+\d]/g, '');
    return digits ? digits : '';
  }
  if (/^https?:\/\//i.test(raw)) return raw;
  const handle = raw.replace(/^@+/, '');
  if (!handle) return '';
  if (kind === 'twitter') return `https://x.com/${handle}`;
  if (kind === 'linkedin') return handle.includes('linkedin.com') ? `https://${handle}` : `https://linkedin.com/in/${handle}`;
  if (kind === 'facebook') return handle.includes('facebook.com') ? `https://${handle}` : `https://facebook.com/${handle}`;
  if (kind === 'instagram') return handle.includes('instagram.com') ? `https://${handle}` : `https://instagram.com/${handle}`;
  return `https://${handle}`;
}

function parseSocialLinks(raw: unknown, fallbackTwitter?: string): ProfileSocialLinks {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    whatsapp: normalizeSocialUrl(obj.whatsapp, 'whatsapp'),
    linkedin: normalizeSocialUrl(obj.linkedin, 'linkedin'),
    twitter: normalizeSocialUrl(obj.twitter ?? fallbackTwitter, 'twitter'),
    facebook: normalizeSocialUrl(obj.facebook, 'facebook'),
    instagram: normalizeSocialUrl(obj.instagram, 'instagram'),
    website: normalizeSocialUrl(obj.website, 'website'),
  };
}

export function parseCoverDataUrl(value: unknown): { bytes: Buffer; mime: string } | null | 'remove' | 'invalid' {
  if (value === undefined) return null;
  if (value === null || value === '') return 'remove';
  if (typeof value !== 'string') return 'invalid';
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value.trim());
  if (!match) return 'invalid';
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length === 0 || bytes.length > 3 * 1024 * 1024) return 'invalid';
  return { bytes, mime: match[1] };
}

export async function getProfileExtras(
  principal: RhPrincipal,
  fallbacks?: {
    displayName?: string;
    username?: string;
    bioInfo?: string;
    phone?: string;
    twitter?: string;
  },
): Promise<{
  displayName: string;
  hasAvatar: boolean;
  username: string;
  bioInfo: string;
  phone: string;
  coverPreset: CoverPreset;
  coverDataUrl: string | null;
  socialLinks: ProfileSocialLinks;
}> {
  await ensureProfileExtrasSchema();
  const res = await db().query(
    `SELECT display_name AS "displayName",
            (avatar_bytes IS NOT NULL) AS "hasAvatar",
            username, bio_info AS "bioInfo", phone, cover_preset AS "coverPreset",
            CASE WHEN cover_bytes IS NULL THEN NULL ELSE 'data:' || cover_mime || ';base64,' || encode(cover_bytes, 'base64') END AS "coverDataUrl",
            social_links AS "socialLinks"
       FROM redaction_rh.user_profile_extras
      WHERE account_id=$1 AND LOWER(account_email)=LOWER($2)`,
    [principal.id, principal.email],
  );
  const row = res.rows[0] ?? null;
  const preset = COVER_PRESETS.includes(row?.coverPreset) ? (row.coverPreset as CoverPreset) : 'wab';
  return {
    displayName: row?.displayName?.trim() || cleanText(fallbacks?.displayName, 120),
    hasAvatar: Boolean(row?.hasAvatar),
    username: row?.username?.trim() || normalizeUsername(fallbacks?.username),
    bioInfo: row?.bioInfo?.trim() || cleanText(fallbacks?.bioInfo, 280),
    phone: row?.phone?.trim() || cleanText(fallbacks?.phone, 40),
    coverPreset: preset,
    coverDataUrl: row?.coverDataUrl ?? null,
    socialLinks: parseSocialLinks(row?.socialLinks, fallbacks?.twitter),
  };
}

export async function getAccountAvatar(
  principal: RhPrincipal,
): Promise<{ bytes: Buffer; mime: string; dataUrl: string } | null> {
  await ensureProfileExtrasSchema();
  const res = await db().query<{ bytes: Buffer | null; mime: string | null }>(
    `SELECT avatar_bytes AS bytes, avatar_mime AS mime
       FROM redaction_rh.user_profile_extras
      WHERE account_id=$1 AND LOWER(account_email)=LOWER($2)`,
    [principal.id, principal.email],
  );
  const row = res.rows[0];
  if (!row?.bytes) return null;
  const mime = row.mime || 'image/jpeg';
  return {
    bytes: row.bytes,
    mime,
    dataUrl: `data:${mime};base64,${row.bytes.toString('base64')}`,
  };
}

export async function saveAccountAvatar(
  principal: RhPrincipal,
  bytes: Buffer,
  mime: string,
): Promise<void> {
  await ensureProfileExtrasSchema();
  await db().query(
    `INSERT INTO redaction_rh.user_profile_extras
       (account_id, account_email, avatar_bytes, avatar_mime, updated_at)
     VALUES ($1, LOWER($2), $3, $4, now())
     ON CONFLICT (account_id, account_email) DO UPDATE
       SET avatar_bytes = EXCLUDED.avatar_bytes,
           avatar_mime = EXCLUDED.avatar_mime,
           updated_at = now()`,
    [principal.id, principal.email, bytes, mime],
  );
}

export async function saveProfileExtras(
  principal: RhPrincipal,
  input: {
    displayName?: unknown;
    username?: unknown;
    bioInfo?: unknown;
    phone?: unknown;
    coverPreset?: unknown;
    coverDataUrl?: unknown;
    socialLinks?: unknown;
  },
  collaboratorId?: string | null,
): Promise<{ ok: true }> {
  await ensureProfileExtrasSchema();
  const hasDisplayName = input.displayName !== undefined;
  const displayName = hasDisplayName ? cleanText(input.displayName, 120) : '';
  const username = normalizeUsername(input.username);
  const bioInfo = cleanText(input.bioInfo, 280);
  const phone = cleanText(input.phone, 40);
  const coverPreset = COVER_PRESETS.includes(input.coverPreset as CoverPreset)
    ? (input.coverPreset as CoverPreset)
    : 'wab';
  const coverParsed = parseCoverDataUrl(input.coverDataUrl);
  if (coverParsed === 'invalid') {
    throw new Error('Image de couverture invalide (JPG, PNG ou WebP, 3 Mo max).');
  }
  const socialLinks = parseSocialLinks(input.socialLinks);

  const client = await db().connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO redaction_rh.user_profile_extras
         (account_id, account_email, display_name, username, bio_info, phone, cover_preset, cover_bytes, cover_mime, social_links, updated_at)
       VALUES ($1, LOWER($2), $3, $4, $5, $6, $7, $8, $9, $10::jsonb, now())
       ON CONFLICT (account_id, account_email) DO UPDATE
         SET display_name = CASE
               WHEN $11 THEN EXCLUDED.display_name
               ELSE redaction_rh.user_profile_extras.display_name
             END,
             username = EXCLUDED.username,
             bio_info = EXCLUDED.bio_info,
             phone = EXCLUDED.phone,
             cover_preset = EXCLUDED.cover_preset,
             cover_bytes = CASE
               WHEN $12 = 'remove' THEN NULL
               WHEN $12 = 'keep' THEN redaction_rh.user_profile_extras.cover_bytes
               ELSE EXCLUDED.cover_bytes
             END,
             cover_mime = CASE
               WHEN $12 = 'remove' THEN NULL
               WHEN $12 = 'keep' THEN redaction_rh.user_profile_extras.cover_mime
               ELSE EXCLUDED.cover_mime
             END,
             social_links = EXCLUDED.social_links,
             updated_at = now()`,
      [
        principal.id,
        principal.email,
        displayName,
        username,
        bioInfo,
        phone,
        coverPreset,
        typeof coverParsed === 'object' && coverParsed ? coverParsed.bytes : null,
        typeof coverParsed === 'object' && coverParsed ? coverParsed.mime : null,
        JSON.stringify(socialLinks),
        hasDisplayName,
        coverParsed === 'remove' ? 'remove' : coverParsed === null ? 'keep' : 'set',
      ],
    );

    if (collaboratorId && phone) {
      await client.query(
        `UPDATE redaction_rh.employee_profiles
            SET phone = $2, updated_at = now()
          WHERE collaborator_id = $1`,
        [collaboratorId, phone],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return { ok: true };
}
