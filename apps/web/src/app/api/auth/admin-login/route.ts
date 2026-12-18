import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  isAllowedPublicOrigin,
  rateLimitHeaders,
  resetRateLimit,
} from '@/lib/security/rate-limit';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS_PER_ADDRESS = 20;
const MAX_ATTEMPTS_PER_EMAIL = 6;

function getStrapiUrl(): string {
  return (
    process.env.STRAPI_URL ||
    process.env.NEXT_PUBLIC_STRAPI_URL ||
    'http://localhost:8090'
  ).replace(/\/$/, '');
}

export async function POST(request: Request) {
  try {
    if (!isAllowedPublicOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée.' }, { status: 403 });
    }

    const address = clientAddressFromHeaders(await headers());
    const addrLimit = checkRateLimit(`admin-login:addr:${address}`, MAX_ATTEMPTS_PER_ADDRESS, WINDOW_MS);
    if (!addrLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives depuis ce réseau. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(addrLimit) }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      email?: string;
      password?: string;
      remember?: boolean;
    } | null;

    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || email.length > 160 || !EMAIL_PATTERN.test(email) || !password || password.length > 256) {
      return NextResponse.json(
        { error: 'Adresse e-mail ou mot de passe invalide.' },
        { status: 400 }
      );
    }

    const acctKey = `admin-login:acct:${email}`;
    const acctLimit = checkRateLimit(acctKey, MAX_ATTEMPTS_PER_EMAIL, WINDOW_MS);
    if (!acctLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives pour ce compte. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(acctLimit) }
      );
    }

    const strapiUrl = getStrapiUrl();
    const loginResponse = await fetch(`${strapiUrl}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      cache: 'no-store',
    });

    const loginData = (await loginResponse.json().catch(() => ({}))) as {
      data?: { token?: string };
      error?: { message?: string };
    };

    if (!loginResponse.ok || !loginData.data?.token) {
      return NextResponse.json(
        { error: 'Identifiants incorrects ou compte introuvable.' },
        { status: 401 }
      );
    }

    resetRateLimit(acctKey);
    const remember = body?.remember !== false ? '1' : '0';
    const bridgeUrl = `${strapiUrl}/wab-auth-bridge.html#token=${encodeURIComponent(loginData.data.token)}&remember=${remember}`;

    return NextResponse.json({ redirectUrl: bridgeUrl });
  } catch {
    return NextResponse.json(
      { error: 'Le service de connexion est indisponible. Réessayez plus tard.' },
      { status: 503 }
    );
  }
}
