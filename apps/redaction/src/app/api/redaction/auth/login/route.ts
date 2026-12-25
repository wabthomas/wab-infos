import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { getAccountTwoFactorEnabled } from '@/lib/redaction/rh/user-security-db';
import { sealPendingTwoFactorToken } from '@/lib/redaction/rh/user-security-crypto';
import {
  buildAuthenticatedSessionResponse,
  getAuthSigningSecret,
} from '@/lib/redaction/security/auth-session-helpers';
import { validOrigin } from '@/lib/redaction/rh/api';
import { loginRedactionUser, RedactionAuthError } from '@/lib/redaction/strapi-editor';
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

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS_PER_ACCOUNT = 8;
const MAX_ATTEMPTS_PER_ADDRESS = 40;

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') && !validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const headerList = await headers();
    const address = clientAddressFromHeaders(headerList);

    const addressLimit = checkRateLimit(`login:addr:${address}`, MAX_ATTEMPTS_PER_ADDRESS, WINDOW_MS);
    if (!addressLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives depuis ce réseau. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(addressLimit) }
      );
    }

    const persistentAddr = await checkPersistentAuthRateLimit(
      `login:addr:${address}`,
      MAX_ATTEMPTS_PER_ADDRESS,
      WINDOW_MS
    );
    if (persistentAddr && !persistentAddr.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives depuis ce réseau. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(persistentAddr) }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      identifier?: string;
      password?: string;
      remember?: boolean;
    } | null;

    const identifier = typeof body?.identifier === 'string' ? body.identifier.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const accountKey = identifier ? `login:acct:${identifier.toLowerCase()}` : '';

    if (!identifier || !password || identifier.length > 254 || password.length > 256) {
      return NextResponse.json({ error: 'Identifiants requis' }, { status: 400 });
    }

    const accountLimit = checkRateLimit(accountKey, MAX_ATTEMPTS_PER_ACCOUNT, WINDOW_MS);
    if (!accountLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives pour ce compte. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(accountLimit) }
      );
    }

    const persistentAcct = await checkPersistentAuthRateLimit(
      accountKey,
      MAX_ATTEMPTS_PER_ACCOUNT,
      WINDOW_MS
    );
    if (persistentAcct && !persistentAcct.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives pour ce compte. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(persistentAcct) }
      );
    }

    const { jwt, user } = await loginRedactionUser(identifier, password);
    resetRateLimit(accountKey);
    await resetPersistentAuthRateLimit(accountKey);

    const remember = body?.remember !== false;
    const totpEnabled = await getAccountTwoFactorEnabled(user.id, user.email);
    if (totpEnabled) {
      const challengeToken = sealPendingTwoFactorToken(
        {
          jwt,
          userId: user.id,
          email: user.email,
          remember,
        },
        getAuthSigningSecret(),
      );
      return NextResponse.json({
        requiresTwoFactor: true,
        challengeToken,
        email: user.email,
      });
    }

    // Les cookies doivent être portés par la réponse renvoyée au navigateur.
    return buildAuthenticatedSessionResponse({ jwt, user, remember, request });
  } catch (err) {
    if (err instanceof RedactionAuthError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: 'Service indisponible' }, { status: 503 });
  }
}
