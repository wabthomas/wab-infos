import { NextResponse } from 'next/server';
import {
  generateWebAuthnChallenge,
  getAccountLockConfig,
} from '@/lib/redaction/rh/user-security-db';
import { signStatelessChallenge } from '@/lib/redaction/security/auth-session-helpers';
import { requireRedactionUser } from '@/lib/redaction/strapi-editor';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const UNLOCK_CHALLENGE_COOKIE = 'wab_unlock_challenge';

export async function GET(request: Request) {
  try {
    const user = await requireRedactionUser();
    const config = await getAccountLockConfig({ id: user.id, email: user.email });
    const challenge =
      config.biometricEnabled && config.passkeyCredentials.length > 0
        ? generateWebAuthnChallenge()
        : null;

    const response = NextResponse.json({
      ...config,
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
