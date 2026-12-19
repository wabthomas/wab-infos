/**
 * Résout et appelle l'API interne d'apps/web depuis apps/redaction.
 * Sur l'hébergement N0C, les appels HTTPS sortants vers wab-infos.com passent par
 * le WAF/CDN en hairpin et renvoient 403/fetch failed ; en production Linux, on
 * privilégie donc le loopback local (127.0.0.1:3010) avec repli vers l'URL publique.
 */
export function resolveSiteInternalBaseUrls(): string[] {
  const configuredInternal = process.env.SITE_INTERNAL_URL?.trim().replace(/\/$/, '');
  const publicUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://wab-infos.com')
    .trim()
    .replace(/\/$/, '');
  const loopbackPort = process.env.SITE_INTERNAL_PORT?.trim() || '3010';
  const loopbackUrl = `http://127.0.0.1:${loopbackPort}`;

  const candidates: string[] = [];
  if (configuredInternal) {
    candidates.push(configuredInternal);
  }
  if (process.env.NODE_ENV === 'production' && process.platform === 'linux') {
    candidates.push(loopbackUrl);
  }
  candidates.push(publicUrl);
  if (!candidates.includes(loopbackUrl)) {
    candidates.push(loopbackUrl);
  }
  return [...new Set(candidates.filter(Boolean))];
}

function shouldRetryOnLoopback(status: number): boolean {
  return status === 403 || status >= 520 || status === 502 || status === 503 || status === 504;
}

export async function fetchSiteInternal(
  path: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 15_000, ...requestInit } = init;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const bases = resolveSiteInternalBaseUrls();

  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (let i = 0; i < bases.length; i += 1) {
    const base = bases[i]!;
    try {
      const response = await fetch(`${base}${normalizedPath}`, {
        cache: 'no-store',
        ...requestInit,
        signal: requestInit.signal ?? AbortSignal.timeout(timeoutMs),
      });
      if (response.ok || i === bases.length - 1 || !shouldRetryOnLoopback(response.status)) {
        return response;
      }
      lastResponse = response;
    } catch (err) {
      lastError = err;
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError instanceof Error ? lastError : new Error('Site web interne injoignable');
}
