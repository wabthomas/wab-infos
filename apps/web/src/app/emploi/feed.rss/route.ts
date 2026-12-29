import { siteConfig } from '@/config/site';
import { getEmploiApiBaseUrl } from '@/lib/emploi/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Flux RSS des offres d'emploi, servi sous https://wab-infos.com/emploi/feed.rss.
 */
export async function GET() {
  try {
    const upstream = await fetch(`${getEmploiApiBaseUrl()}/jobs/feed.rss`, {
      headers: { Accept: 'application/rss+xml, application/xml' },
      signal: AbortSignal.timeout(10_000),
      next: { revalidate: 900 },
    });
    if (!upstream.ok) {
      return new Response('Flux emploi indisponible', { status: 503 });
    }
    const xml = await upstream.text();

    return new Response(xml, {
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=900, stale-while-revalidate=3600',
      },
    });
  } catch {
    return new Response('Flux emploi indisponible', { status: 503 });
  }
}

