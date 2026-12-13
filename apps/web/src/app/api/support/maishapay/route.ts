import { NextResponse } from 'next/server';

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
  const upstream = `${redactionOrigin()}/api/redaction/public/payin/maishapay`;
  try {
    const body = await request.text();
    const res = await fetch(upstream, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(request.headers.get('x-forwarded-for')
          ? { 'x-forwarded-for': request.headers.get('x-forwarded-for')! }
          : {}),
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
