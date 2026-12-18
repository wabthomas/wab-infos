import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  isAllowedPublicOrigin,
  rateLimitHeaders,
} from '@/lib/security/rate-limit';

function redactionOrigin(): string {
  return (
    process.env.REDACTION_URL?.trim()
    || process.env.NEXT_PUBLIC_REDACTION_URL?.trim()
    || 'https://app.wab-infos.com'
  ).replace(/\/+$/, '');
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const ref = url.searchParams.get('reference');
  const upstream = ref
    ? `${redactionOrigin()}/api/redaction/public/payin/maishapay?reference=${encodeURIComponent(ref)}`
    : `${redactionOrigin()}/api/redaction/public/payin/maishapay`;

  try {
    const res = await fetch(upstream, {
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
    const data = await res.json().catch(() => ({ available: false }));
    return NextResponse.json(data, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { available: false, error: 'Passerelle de paiement temporairement inaccessible' },
      { status: 502 },
    );
  }
}

export async function POST(request: Request) {
  if (!isAllowedPublicOrigin(request)) {
    return NextResponse.json({ error: 'Origine non autorisée.' }, { status: 403 });
  }

  const address = clientAddressFromHeaders(await headers());
  const limit = checkRateLimit(`support-pay:${address}`, 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Trop de tentatives. Réessayez dans une minute.' },
      { status: 429, headers: rateLimitHeaders(limit) },
    );
  }

  const upstream = `${redactionOrigin()}/api/redaction/public/payin/maishapay`;
  try {
    const body = await request.text();
    if (body.length > 4096) {
      return NextResponse.json({ error: 'Requête trop volumineuse' }, { status: 413 });
    }
    const res = await fetch(upstream, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(address !== 'unknown' ? { 'x-real-ip': address } : {}),
      },
      body,
      signal: AbortSignal.timeout(32_000),
    });
    const data = await res.json().catch(() => ({ error: 'Réponse invalide du serveur de paiement' }));
    return NextResponse.json(data, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { error: 'Impossible de joindre le service MaishaPay.' },
      { status: 502 },
    );
  }
}
