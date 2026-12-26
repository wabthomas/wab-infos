import { clientAddressFromHeaders } from '@/lib/security/rate-limit';

export function resolveSurface(
  pathname: string
): 'article' | 'home' | 'category' | 'tv' | 'other' {
  if (pathname === '/' || !pathname) return 'home';
  if (pathname === '/tv' || pathname.startsWith('/tv/')) return 'tv';
  const parts = pathname.split('/').filter(Boolean);
  if (
    parts.length === 1 &&
    ![
      'contact',
      'a-propos',
      'soutenir',
      'recherche',
      'compte',
      'connexion',
      'mentions-legales',
      'politique-confidentialite',
    ].includes(parts[0]!)
  ) {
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
