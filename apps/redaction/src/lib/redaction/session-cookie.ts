import 'server-only';
import { cookies } from 'next/headers';
import type { ResponseCookie } from 'next/dist/compiled/@edge-runtime/cookies';
import { REDACTION_COOKIE, REDACTION_REMEMBER_COOKIE } from './config';
import { redactionSessionCookieNames } from './cookie-options';

type CookieDraft = { name: string; value: string; options: Omit<ResponseCookie, 'name' | 'value'> };

export function sessionCookies(
  jwt: string,
  remember: boolean,
  maxAge: number,
  proto: string | null,
  requestUrl?: string
): { token: CookieDraft; remember: CookieDraft } {
  const { options, tokenName, rememberName } = redactionSessionCookieNames(maxAge, proto, requestUrl);
  return {
    token: { name: tokenName, value: jwt, options },
    remember: { name: rememberName, value: remember ? '1' : '0', options },
  };
}

export async function readSessionToken(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(REDACTION_COOKIE)?.value ?? jar.get(`__Host-${REDACTION_COOKIE}`)?.value ?? null;
}

export async function readRememberCookie(): Promise<string | undefined> {
  const jar = await cookies();
  return (
    jar.get(REDACTION_REMEMBER_COOKIE)?.value ?? jar.get(`__Host-${REDACTION_REMEMBER_COOKIE}`)?.value
  );
}
