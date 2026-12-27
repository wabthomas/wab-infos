import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { getStrapiUrl } from '@/lib/redaction/config';
import { validOrigin } from '@/lib/redaction/rh/api';
import { escapeHtml, rhMailFrom, rhMailTransport } from '@/lib/redaction/rh/rh-mailer';
import { getAuthSigningSecret } from '@/lib/redaction/security/auth-session-helpers';
import {
  checkPersistentAuthRateLimit,
  resetPersistentAuthRateLimit,
} from '@/lib/redaction/security/auth-throttle';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
  resetRateLimit,
} from '@/lib/redaction/security/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const RESET_COOKIE = 'wab_pw_reset';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_TTL_MS = 15 * 60 * 1000;

interface ResetTokenPayload {
  email: string;
  codeHash: string;
  exp: number;
}

function internalSecret(): string {
  return process.env.REVALIDATION_SECRET?.trim() || process.env.PUSH_SECRET?.trim() || '';
}

function hashOtp(email: string, code: string): string {
  return createHmac('sha256', getAuthSigningSecret())
    .update(`pw-reset:${email}:${code}`)
    .digest('hex');
}

function sealResetToken(payload: ResetTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getAuthSigningSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function openResetToken(raw: string | undefined): ResetTokenPayload | null {
  if (!raw) return null;
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const encoded = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = createHmac('sha256', getAuthSigningSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ResetTokenPayload;
    if (
      !parsed ||
      typeof parsed.email !== 'string' ||
      typeof parsed.codeHash !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function callCmsReset(payload: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const secret = internalSecret();
  if (!secret) {
    return { ok: false, status: 500, data: { error: 'Service de réinitialisation non configuré' } };
  }
  const res = await fetch(`${getStrapiUrl()}/auth/redaction-reset-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-revalidation-secret': secret,
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, data };
}

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') && !validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const headerList = await headers();
    const address = clientAddressFromHeaders(headerList);
    const addrLimit = checkRateLimit(`forgot:addr:${address}`, 15, 15 * 60 * 1000);
    if (!addrLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de demandes. Patientez quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(addrLimit) },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      action?: string;
      email?: string;
      code?: string;
      newPassword?: string;
      confirmPassword?: string;
    } | null;

    const action = typeof body?.action === 'string' ? body.action.trim() : 'request';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || !EMAIL_RE.test(email) || email.length > 254) {
      return NextResponse.json({ error: 'Adresse e-mail invalide.' }, { status: 400 });
    }

    if (action === 'request') {
      const acctKey = `forgot:req:${email}`;
      const acctLimit = checkRateLimit(acctKey, 4, 15 * 60 * 1000);
      if (!acctLimit.allowed) {
        return NextResponse.json(
          { error: 'Code déjà envoyé récemment. Patientez quelques minutes.' },
          { status: 429, headers: rateLimitHeaders(acctLimit) },
        );
      }
      const pLimit = await checkPersistentAuthRateLimit(acctKey, 4, 15 * 60 * 1000);
      if (pLimit && !pLimit.allowed) {
        return NextResponse.json(
          { error: 'Code déjà envoyé récemment. Patientez quelques minutes.' },
          { status: 429, headers: rateLimitHeaders(pLimit) },
        );
      }

      const transport = rhMailTransport();
      if (!transport) {
        return NextResponse.json(
          { error: 'Service e-mail non configuré. Contactez un administrateur.' },
          { status: 503 },
        );
      }

      const check = await callCmsReset({ action: 'exists', email });
      const response = NextResponse.json({
        ok: true,
        message: 'Si ce compte existe, un code de réinitialisation à 6 chiffres a été envoyé par e-mail.',
      });

      if (check.ok && check.data.exists === true) {
        const code = String(randomInt(100000, 1000000));
        await transport.sendMail({
          from: rhMailFrom(),
          to: email,
          subject: 'WAB Rédaction — Code de réinitialisation du mot de passe',
          text: `Votre code de réinitialisation WAB Rédaction est : ${code}\nCe code expire dans 15 minutes.`,
          html: `
            <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
              <h2 style="margin:0 0 12px;color:#111827;">Réinitialisation du mot de passe</h2>
              <p style="margin:0 0 16px;color:#374151;font-size:14px;">Voici votre code de vérification à 6 chiffres pour l’espace <strong>WAB Rédaction</strong> :</p>
              <div style="font-size:28px;font-weight:700;letter-spacing:6px;text-align:center;padding:14px;background:#f3f4f6;border-radius:10px;color:#c41e3a;">
                ${escapeHtml(code)}
              </div>
              <p style="margin:16px 0 0;color:#6b7280;font-size:12px;">Ce code expire dans 15 minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.</p>
            </div>
          `,
        });

        const token = sealResetToken({
          email,
          codeHash: hashOtp(email, code),
          exp: Date.now() + CODE_TTL_MS,
        });
        response.cookies.set(RESET_COOKIE, token, {
          httpOnly: true,
          sameSite: 'lax',
          secure: request.url.startsWith('https://'),
          maxAge: Math.floor(CODE_TTL_MS / 1000),
          path: '/',
        });
      }

      return response;
    }

    if (action === 'confirm') {
      const verifyKey = `forgot:verify:${email}`;
      const verifyLimit = checkRateLimit(verifyKey, 6, 15 * 60 * 1000);
      if (!verifyLimit.allowed) {
        return NextResponse.json(
          { error: 'Trop de tentatives. Demandez un nouveau code.' },
          { status: 429, headers: rateLimitHeaders(verifyLimit) },
        );
      }

      const code = typeof body?.code === 'string' ? body.code.replace(/\D/g, '') : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword = typeof body?.confirmPassword === 'string' ? body.confirmPassword : '';

      if (code.length !== 6) {
        return NextResponse.json({ error: 'Entrez le code à 6 chiffres reçu par e-mail.' }, { status: 400 });
      }
      if (newPassword.length < 8 || newPassword.length > 128 || newPassword !== confirmPassword) {
        return NextResponse.json(
          { error: 'Le mot de passe doit contenir au moins 8 caractères et être confirmé à l’identique.' },
          { status: 400 },
        );
      }

      const jar = await cookies();
      const token = openResetToken(jar.get(RESET_COOKIE)?.value);
      if (!token || token.email !== email) {
        return NextResponse.json(
          { error: 'Code expiré ou invalide. Demandez un nouveau code.' },
          { status: 400 },
        );
      }

      const providedHash = createHash('sha256').update(hashOtp(email, code)).digest();
      const expectedHash = createHash('sha256').update(token.codeHash).digest();
      if (!timingSafeEqual(providedHash, expectedHash)) {
        return NextResponse.json({ error: 'Code incorrect.' }, { status: 400 });
      }

      const resetRes = await callCmsReset({ action: 'reset', email, newPassword });
      if (!resetRes.ok) {
        return NextResponse.json(
          { error: String(resetRes.data.error || 'Réinitialisation impossible pour ce compte.') },
          { status: resetRes.status >= 400 ? resetRes.status : 500 },
        );
      }

      resetRateLimit(verifyKey);
      await resetPersistentAuthRateLimit(verifyKey);
      const res = NextResponse.json({ ok: true });
      res.cookies.delete(RESET_COOKIE);
      return res;
    }

    return NextResponse.json({ error: 'Action invalide.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Erreur serveur lors de la réinitialisation.' }, { status: 500 });
  }
}
