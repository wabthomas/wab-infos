import {
  EMPLOI_SITEMAP_HEADERS,
  emploiSitemapXml,
  fetchEmploiServer,
  type EmploiSitemapEntry,
} from '@/lib/emploi/seo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SitemapIndex = {
  sections: { section: 'jobs' | 'companies' | 'places'; count: number; pages: number }[];
  generatedAt: string;
};

export async function GET() {
  const index = await fetchEmploiServer<SitemapIndex>('/jobs-seo/sitemap', 3600);
  if (!index) {
    return new Response(emploiSitemapXml([{ path: '/emploi' }], { index: true }), {
      headers: EMPLOI_SITEMAP_HEADERS,
    });
  }

  const entries: EmploiSitemapEntry[] = [
    { path: '/emploi', lastModified: index.generatedAt },
  ];
  for (const section of index.sections) {
    const prefix =
      section.section === 'companies'
        ? 'entreprises-'
        : section.section === 'places'
          ? 'villes-'
          : '';
    for (let page = 1; page <= section.pages; page += 1) {
      entries.push({
        path: `/emploi/sitemaps/sitemap-${prefix}${page}.xml`,
        lastModified: index.generatedAt,
      });
    }
  }

  return new Response(emploiSitemapXml(entries, { index: true }), {
    headers: EMPLOI_SITEMAP_HEADERS,
  });
}
