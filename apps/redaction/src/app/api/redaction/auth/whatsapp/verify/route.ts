import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import {
  REDACTION_COOKIE_MAX_AGE,
  REDACTION_COOKIE_MAX_AGE_SESSION,
} from '@/lib/redaction/config';
import { sessionCookies } from '@/lib/redaction/session-cookie';
import { loginRedactionUserByAccount, RedactionAuthError } from '@/lib/redaction/strapi-editor';
import { validOrigin } from '@/lib/redaction/rh/api';
import { resolveLoginPhoneDigits, verifyWhatsAppLoginCode } from '@/lib/redaction/rh/whatsapp-login';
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

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_VERIFY_PER_ADDR = 30;
const MAX_VERIFY_PER_PHONE = 10;

export async function POST(request: Request) {
  try {
    if (!validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée.' }, { status: 403 });
    }
    const headerList = await headers();
    const address = clientAddressFromHeaders(headerList);
    const addrLimit = checkRateLimit(`login-wa-verify:addr:${address}`, MAX_VERIFY_PER_ADDR, WINDOW_MS);
    if (!addrLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives depuis ce réseau. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(addrLimit) },
      );
    }
    const persistentAddr = await checkPersistentAuthRateLimit(`login-wa-verify:addr:${address}`, MAX_VERIFY_PER_ADDR, WINDOW_MS);
    if (persistentAddr && !persistentAddr.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives depuis ce réseau. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(persistentAddr) },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      phone?: unknown;
      code?: unknown;
      remember?: unknown;
    } | null;

    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const rawCode = typeof body?.code === 'string' ? body.code.trim() : '';
    const digits = resolveLoginPhoneDigits(rawPhone);
    if (!digits || !rawCode) {
      return NextResponse.json({ error: 'Numéro WhatsApp et code de confirmation requis.' }, { status: 400 });
    }

    const phoneLimit = checkRateLimit(`login-wa-verify:phone:${digits}`, MAX_VERIFY_PER_PHONE, WINDOW_MS);
    if (!phoneLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives pour ce numéro. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(phoneLimit) },
      );
    }
    const persistentPhone = await checkPersistentAuthRateLimit(`login-wa-verify:phone:${digits}`, MAX_VERIFY_PER_PHONE, WINDOW_MS);
    if (persistentPhone && !persistentPhone.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives pour ce numéro. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(persistentPhone) },
      );
    }

    const verified = await verifyWhatsAppLoginCode(rawPhone, rawCode);
    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: verified.status });
    }

    const { jwt, user } = await loginRedactionUserByAccount(verified.accountId, verified.accountEmail);
    resetRateLimit(`login-wa:phone:${digits}`);
    resetRateLimit(`login-wa-verify:phone:${digits}`);
    await Promise.all([
      resetPersistentAuthRateLimit(`login-wa:phone:${digits}`),
      resetPersistentAuthRateLimit(`login-wa-verify:phone:${digits}`),
    ]);

    const remember = body?.remember !== false;
    const maxAge = remember ? REDACTION_COOKIE_MAX_AGE : REDACTION_COOKIE_MAX_AGE_SESSION;
    const proto = request.headers.get('x-forwarded-proto');
    const session = sessionCookies(jwt, remember, maxAge, proto, request.url);

    const response = NextResponse.json({ user });
    response.cookies.set(session.token.name, session.token.value, session.token.options);
    response.cookies.set(session.remember.name, session.remember.value, session.remember.options);
    return response;
  } catch (err) {
    if (err instanceof RedactionAuthError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: 'Service indisponible.' }, { status: 503 });
  }
}
