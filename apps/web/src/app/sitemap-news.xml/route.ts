import { NextResponse } from 'next/server';
import { normalizeSiteSeoSettings } from '@wab-infos/shared';
import { getArticlePath, siteConfig } from '@/config/site';
import { getSiteSettings } from '@/lib/site-settings.server';
import { SITEMAP_RESPONSE_HEADERS } from '@/lib/sitemap-data';
import { getRecentArticlesForNewsSitemap } from '@/lib/strapi';
import { getArticleDisplayDate, resolveArticleImageUrl } from '@/lib/utils';

export const revalidate = 60;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoPublicationDate(raw: string): string {
  const time = Date.parse(raw);
  return Number.isFinite(time) ? new Date(time).toISOString() : raw;
}

/**
 * Sitemap Google News (<news:news> + <image:image>) — fenêtre 48h conforme Google News.
 */
export async function GET() {
  const isBuild = process.env.NEXT_PHASE === 'phase-production-build';
  if (isBuild) {
    return new NextResponse(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n</urlset>`,
      { headers: SITEMAP_RESPONSE_HEADERS }
    );
  }

  let publicationName = siteConfig.googleNewsPublication;
  try {
    const seo = normalizeSiteSeoSettings((await getSiteSettings()).chrome.seo);
    if (seo.googleNewsPublication?.trim()) {
      publicationName = seo.googleNewsPublication.trim();
    }
  } catch {
    // fallback siteConfig
  }

  let articles: Awaited<ReturnType<typeof getRecentArticlesForNewsSitemap>> = [];
  try {
    articles = await getRecentArticlesForNewsSitemap(48);
  } catch {
    articles = [];
  }

  const urlsXml = articles
    .filter((article) => article.slug && article.title)
    .map((article) => {
      const loc = `${siteConfig.url}${getArticlePath(article)}`;
      const pubDate = toIsoPublicationDate(getArticleDisplayDate(article));
      const keywords = article.tags
        ?.map((t) => t.name.trim())
        .filter(Boolean)
        .slice(0, 10)
        .join(', ');
      const imageUrl = resolveArticleImageUrl(article.featuredImage, 'hero');

      return [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        '    <news:news>',
        '      <news:publication>',
        `        <news:name>${escapeXml(publicationName)}</news:name>`,
        '        <news:language>fr</news:language>',
        '      </news:publication>',
        `      <news:publication_date>${escapeXml(pubDate)}</news:publication_date>`,
        `      <news:title>${escapeXml((article.seoTitle || article.title).trim())}</news:title>`,
        ...(keywords ? [`      <news:keywords>${escapeXml(keywords)}</news:keywords>`] : []),
        '    </news:news>',
        ...(imageUrl && /^https?:\/\//i.test(imageUrl)
          ? [
              '    <image:image>',
              `      <image:loc>${escapeXml(imageUrl)}</image:loc>`,
              `      <image:title>${escapeXml(article.title.trim())}</image:title>`,
              '    </image:image>',
            ]
          : []),
        '  </url>',
      ].join('\n');
    })
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '  xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"',
    '  xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...(urlsXml ? [urlsXml] : []),
    '</urlset>',
  ].join('\n');

  return new NextResponse(xml, { headers: SITEMAP_RESPONSE_HEADERS });
}
