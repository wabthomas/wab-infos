import { cookies } from 'next/headers';
import {
  REDACTION_COOKIE_MAX_AGE,
  REDACTION_COOKIE_MAX_AGE_SESSION,
} from '@/lib/redaction/config';
import { sessionCookies } from '@/lib/redaction/session-cookie';
import { loginRedactionUserWithGoogleAccessToken } from '@/lib/redaction/strapi-editor';

export async function createRedactionGoogleSession(
  request: Request,
  accessToken: string,
  remember: boolean
) {
  const { jwt, user } = await loginRedactionUserWithGoogleAccessToken(accessToken);
  const jar = await cookies();
  const maxAge = remember ? REDACTION_COOKIE_MAX_AGE : REDACTION_COOKIE_MAX_AGE_SESSION;
  const proto = request.headers.get('x-forwarded-proto');
  const session = sessionCookies(jwt, remember, maxAge, proto, request.url);

  jar.set(session.token.name, session.token.value, session.token.options);
  jar.set(session.remember.name, session.remember.value, session.remember.options);

  return { jwt, user };
}
