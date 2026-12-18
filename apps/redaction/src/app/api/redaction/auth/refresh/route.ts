import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import {
  REDACTION_COOKIE_MAX_AGE,
  REDACTION_COOKIE_MAX_AGE_SESSION,
} from '@/lib/redaction/config';
import { readRememberCookie, readSessionToken, sessionCookies } from '@/lib/redaction/session-cookie';
import { validOrigin } from '@/lib/redaction/rh/api';
import { RedactionAuthError, requireRedactionUser } from '@/lib/redaction/strapi-editor';

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') && !validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }
    const user = await requireRedactionUser();
    const jar = await cookies();
    const jwt = await readSessionToken();
    if (!jwt) {
      return NextResponse.json({ error: 'Non connecté' }, { status: 401 });
    }

    const headerList = await headers();
    const rememberValue = await readRememberCookie();
    const remember = rememberValue === undefined ? true : rememberValue === '1';
    const maxAge = remember ? REDACTION_COOKIE_MAX_AGE : REDACTION_COOKIE_MAX_AGE_SESSION;
    const session = sessionCookies(
      jwt,
      remember,
      maxAge,
      headerList.get('x-forwarded-proto'),
      request.url
    );

    jar.set(session.token.name, session.token.value, session.token.options);
    jar.set(session.remember.name, session.remember.value, session.remember.options);

    return NextResponse.json({ user });
  } catch (err) {
    if (err instanceof RedactionAuthError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: 'Session indisponible' }, { status: 503 });
  }
}
