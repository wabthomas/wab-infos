import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  REDACTION_COOKIE_MAX_AGE,
  REDACTION_COOKIE_MAX_AGE_SESSION,
} from '@/lib/redaction/config';
import { siteConfig } from '@/config/site';
import { sessionCookies } from '@/lib/redaction/session-cookie';
import type { verifyRedactionUser } from '@/lib/redaction/strapi-editor';

export function getAuthSigningSecret(): string {
  return (
    process.env.REVALIDATION_SECRET?.trim() ||
    process.env.PUSH_SECRET?.trim() ||
    process.env.STRAPI_API_TOKEN?.trim() ||
    'local-webauthn-dev'
  );
}

export function signStatelessChallenge(challenge: string, scope: string): string {
  const sig = createHmac('sha256', getAuthSigningSecret())
    .update(`${scope}:${challenge}`)
    .digest('hex');
  return `${challenge}.${sig}`;
}

export function verifyStatelessChallenge(
  cookieVal: string | undefined,
  challenge: string,
  scope: string,
): boolean {
  if (!cookieVal || !challenge) return false;
  const dot = cookieVal.indexOf('.');
  if (dot <= 0) return false;
  const storedChallenge = cookieVal.slice(0, dot);
  const storedSig = cookieVal.slice(dot + 1);
  if (storedChallenge !== challenge) return false;
  const expectedSig = createHmac('sha256', getAuthSigningSecret())
    .update(`${scope}:${storedChallenge}`)
    .digest('hex');
  const a = Buffer.from(storedSig, 'hex');
  const b = Buffer.from(expectedSig, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function allowedWebAuthnOrigins(request: Request): string[] {
  const origins = new Set<string>();
  try {
    origins.add(new URL(request.url).origin);
  } catch {
    // ignore
  }
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (forwardedHost) {
    origins.add(`${forwardedProto}://${forwardedHost}`);
  }
  const host = request.headers.get('host')?.trim();
  if (host) {
    origins.add(`${forwardedProto}://${host}`);
    origins.add(`http://${host}`);
    origins.add(`https://${host}`);
  }
  try {
    origins.add(new URL(siteConfig.url).origin);
  } catch {
    // ignore
  }
  return Array.from(origins);
}

export function buildAuthenticatedSessionResponse(params: {
  jwt: string;
  user: NonNullable<Awaited<ReturnType<typeof verifyRedactionUser>>>;
  remember: boolean;
  request: Request;
}) {
  const maxAge = params.remember ? REDACTION_COOKIE_MAX_AGE : REDACTION_COOKIE_MAX_AGE_SESSION;
  const proto = params.request.headers.get('x-forwarded-proto');
  const session = sessionCookies(params.jwt, params.remember, maxAge, proto, params.request.url);
  const response = NextResponse.json({ user: params.user });
  response.cookies.set(session.token.name, session.token.value, session.token.options);
  response.cookies.set(session.remember.name, session.remember.value, session.remember.options);
  return response;
}
