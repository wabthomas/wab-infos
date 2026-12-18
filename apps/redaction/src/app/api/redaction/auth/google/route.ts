import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import {
  createRedactionGoogleSession,
} from '@/lib/redaction/google-auth-session';
import { validOrigin } from '@/lib/redaction/rh/api';
import { RedactionAuthError } from '@/lib/redaction/strapi-editor';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/redaction/security/rate-limit';

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') && !validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }
    const address = clientAddressFromHeaders(await headers());
    const limit = checkRateLimit(`google-auth:${address}`, 25, 10 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(limit) },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      accessToken?: string;
      remember?: boolean;
    } | null;

    const accessToken = typeof body?.accessToken === 'string' ? body.accessToken.trim() : '';
    if (!accessToken || accessToken.length > 4096) {
      return NextResponse.json({ error: 'Jeton Google manquant' }, { status: 400 });
    }

    const remember = body?.remember !== false;
    const { user } = await createRedactionGoogleSession(request, accessToken, remember);

    return NextResponse.json({ user });
  } catch (err) {
    if (err instanceof RedactionAuthError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    console.error('[redaction/auth/google]', err);
    return NextResponse.json({ error: 'Service indisponible' }, { status: 503 });
  }
}
