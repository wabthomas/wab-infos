import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import {
  REDACTION_COOKIE_MAX_AGE,
  REDACTION_COOKIE_MAX_AGE_SESSION,
} from '@/lib/redaction/config';
import { sessionCookies } from '@/lib/redaction/session-cookie';
import { loginRedactionUser, RedactionAuthError } from '@/lib/redaction/strapi-editor';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
  resetRateLimit,
} from '@/lib/redaction/security/rate-limit';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS_PER_ACCOUNT = 8;
const MAX_ATTEMPTS_PER_ADDRESS = 40;

export async function POST(request: Request) {
  try {
    const headerList = await headers();
    const address = clientAddressFromHeaders(headerList);

    const addressLimit = checkRateLimit(`login:addr:${address}`, MAX_ATTEMPTS_PER_ADDRESS, WINDOW_MS);
    if (!addressLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives depuis ce réseau. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(addressLimit) }
      );
    }

    const body = (await request.json()) as {
      identifier?: string;
      password?: string;
      remember?: boolean;
    };

    const identifier = body.identifier?.trim() ?? '';
    const password = body.password ?? '';
    const accountKey = identifier ? `login:acct:${identifier.toLowerCase()}` : '';

    if (!identifier || !password) {
      return NextResponse.json({ error: 'Identifiants requis' }, { status: 400 });
    }

    const accountLimit = checkRateLimit(accountKey, MAX_ATTEMPTS_PER_ACCOUNT, WINDOW_MS);
    if (!accountLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives pour ce compte. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(accountLimit) }
      );
    }

    const { jwt, user } = await loginRedactionUser(identifier, password);
    resetRateLimit(accountKey);

    const jar = await cookies();
    const remember = body.remember !== false;
    const maxAge = remember ? REDACTION_COOKIE_MAX_AGE : REDACTION_COOKIE_MAX_AGE_SESSION;
    const proto = request.headers.get('x-forwarded-proto');
    const session = sessionCookies(jwt, remember, maxAge, proto, request.url);

    jar.set(session.token.name, session.token.value, session.token.options);
    jar.set(session.remember.name, session.remember.value, session.remember.options);

    return NextResponse.json({ user });
  } catch (err) {
    if (err instanceof RedactionAuthError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: 'Service indisponible' }, { status: 503 });
  }
}
