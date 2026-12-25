import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { validOrigin } from '@/lib/redaction/rh/api';
import { generateWebAuthnChallenge } from '@/lib/redaction/rh/user-security-db';
import { signStatelessChallenge } from '@/lib/redaction/security/auth-session-helpers';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/redaction/security/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const PASSKEY_LOGIN_CHALLENGE_COOKIE = 'wab_passkey_login_challenge';

export async function POST(request: Request) {
  if (request.headers.get('origin') && !validOrigin(request)) {
    return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
  }
  const reqHeaders = await headers();
  const clientAddress = clientAddressFromHeaders(reqHeaders);
  const limit = checkRateLimit(`auth:passkey-chal:ip:${clientAddress}`, 30, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Trop de requêtes Passkey. Réessayez dans quelques minutes.' },
      { status: 429, headers: rateLimitHeaders(limit) },
    );
  }

  const challenge = generateWebAuthnChallenge();
  const response = NextResponse.json({ challenge });
  response.cookies.set(
    PASSKEY_LOGIN_CHALLENGE_COOKIE,
    signStatelessChallenge(challenge, 'passkey-login'),
    {
      httpOnly: true,
      sameSite: 'lax',
      secure: request.url.startsWith('https://'),
      maxAge: 300,
      path: '/',
    },
  );
  return response;
}
