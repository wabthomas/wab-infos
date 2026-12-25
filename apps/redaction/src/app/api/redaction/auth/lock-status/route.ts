import { NextResponse } from 'next/server';
import {
  generateWebAuthnChallenge,
  getAccountLockConfig,
} from '@/lib/redaction/rh/user-security-db';
import { signStatelessChallenge } from '@/lib/redaction/security/auth-session-helpers';
import { readSessionToken } from '@/lib/redaction/session-cookie';
import { requireRedactionUser } from '@/lib/redaction/strapi-editor';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const UNLOCK_CHALLENGE_COOKIE = 'wab_unlock_challenge';

function extractJwtIssuedAtMs(token: string | null): number | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      iat?: unknown;
    };
    if (typeof payload.iat === 'number' && Number.isFinite(payload.iat)) {
      return payload.iat * 1000;
    }
  } catch {
    // ignore malformed JWT payload
  }
  return null;
}

export async function GET(request: Request) {
  try {
    const user = await requireRedactionUser();
    const [config, sessionToken] = await Promise.all([
      getAccountLockConfig({ id: user.id, email: user.email }),
      readSessionToken(),
    ]);
    const sessionIssuedAt = extractJwtIssuedAtMs(sessionToken);
    const challenge =
      config.biometricEnabled && config.passkeyCredentials.length > 0
        ? generateWebAuthnChallenge()
        : null;

    const response = NextResponse.json({
      ...config,
      sessionIssuedAt,
      challenge,
    });

    if (challenge) {
      response.cookies.set(
        UNLOCK_CHALLENGE_COOKIE,
        signStatelessChallenge(challenge, `unlock:${user.id}:${user.email.toLowerCase()}`),
        {
          httpOnly: true,
          sameSite: 'lax',
          secure: request.url.startsWith('https://'),
          maxAge: 300,
          path: '/',
        },
      );
    }
    return response;
  } catch {
    return NextResponse.json({ lockEnabled: false, pinEnabled: false, biometricEnabled: false }, { status: 401 });
  }
}
