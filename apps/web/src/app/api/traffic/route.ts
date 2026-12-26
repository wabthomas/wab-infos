import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

function resolveSurface(pathname: string): 'article' | 'home' | 'category' | 'tv' | 'other' {
  if (pathname === '/' || !pathname) return 'home';
  if (pathname === '/tv' || pathname.startsWith('/tv/')) return 'tv';
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 1 && !['contact', 'a-propos', 'soutenir', 'recherche', 'compte', 'connexion', 'mentions-legales', 'politique-confidentialite'].includes(parts[0]!)) {
    return 'category';
  }
  if (parts.length === 2 && !['tv', 'tag', 'auteur', 'newsletter'].includes(parts[0]!)) {
    return 'article';
  }
  return 'other';
}

export async function forwardTrafficHit(params: {
  headerList: Headers;
  path: string;
  title?: string;
  surface?: 'article' | 'home' | 'category' | 'tv' | 'other';
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  query?: string;
}): Promise<void> {
  const strapiUrl = (
    process.env.STRAPI_URL ||
    process.env.NEXT_PUBLIC_STRAPI_URL ||
    'http://localhost:8090'
  ).replace(/\/$/, '');
  const secret =
    process.env.REVALIDATION_SECRET?.trim() || process.env.STRAPI_API_TOKEN?.trim() || '';
  if (!secret) return;

  const ip = clientAddressFromHeaders(params.headerList);
  const countryCode = params.headerList.get('cf-ipcountry')?.trim() || '';
  const userAgent = params.headerList.get('user-agent')?.trim() || '';
  const fallbackReferrer = params.headerList.get('referer')?.trim() || '';

  await fetch(`${strapiUrl}/api/traffic/hit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-revalidation-secret': secret,
    },
    body: JSON.stringify({
      path: params.path,
      title: params.title,
      surface: params.surface ?? resolveSurface(params.path),
      referrer: params.referrer || fallbackReferrer,
      utmSource: params.utmSource,
      utmMedium: params.utmMedium,
      query: params.query,
      countryCode,
      userAgent,
      ip,
    }),
    cache: 'no-store',
  }).catch(() => undefined);
}

export async function POST(request: Request) {
  const headerList = await headers();
  const address = clientAddressFromHeaders(headerList);
  const limit = checkRateLimit(`traffic:ip:${address}`, 180, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ ok: false }, { status: 429, headers: rateLimitHeaders(limit) });
  }

  const body = (await request.json().catch(() => ({}))) as {
    path?: string;
    title?: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    query?: string;
  };
  const path = typeof body.path === 'string' && body.path.startsWith('/') ? body.path : '/';

  void forwardTrafficHit({
    headerList,
    path,
    title: typeof body.title === 'string' ? body.title : undefined,
    referrer: typeof body.referrer === 'string' ? body.referrer : undefined,
    utmSource: typeof body.utmSource === 'string' ? body.utmSource : undefined,
    utmMedium: typeof body.utmMedium === 'string' ? body.utmMedium : undefined,
    query: typeof body.query === 'string' ? body.query : undefined,
  });

  return NextResponse.json({ ok: true });
}
