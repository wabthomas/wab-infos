import { siteConfig } from '@/config/site';
import { getWabMarketApiBaseUrl } from '@/lib/emploi/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Flux RSS des offres d'emploi, servi sous https://wab-infos.com/emploi/feed.rss.
 */
export async function GET() {
  const siteBase = siteConfig.url.replace(/\/+$/, '');
  try {
    const upstream = await fetch(`${getWabMarketApiBaseUrl()}/jobs/feed.rss`, {
      headers: { Accept: 'application/rss+xml, application/xml' },
      signal: AbortSignal.timeout(10_000),
      next: { revalidate: 900 },
    });
    if (!upstream.ok) {
      return new Response('Flux emploi indisponible', { status: 503 });
    }
    const rawXml = await upstream.text();
    const xml = rawXml
      .replace(/https?:\/\/(?:www\.)?wabmarket\.app\/emploi/gi, `${siteBase}/emploi`)
      .replace(/Wab-Market Emploi/g, `${siteConfig.name} Emploi`);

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
