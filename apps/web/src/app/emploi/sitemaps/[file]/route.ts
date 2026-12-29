import {
  EMPLOI_SITEMAP_HEADERS,
  emploiSitemapXml,
  fetchEmploiServer,
  type EmploiSitemapEntry,
} from '@/lib/emploi/seo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SitemapPage = {
  section: 'jobs' | 'companies' | 'places';
  page: number;
  total: number;
  pages: number;
  entries: EmploiSitemapEntry[];
};

const FILE_PATTERN = /^sitemap-(?:(entreprises|villes)-)?(\d+)\.xml$/;

function parseFile(file: string): { section: SitemapPage['section']; page: number } | null {
  const match = FILE_PATTERN.exec(file);
  if (!match) return null;
  return {
    section:
      match[1] === 'entreprises'
        ? 'companies'
        : match[1] === 'villes'
          ? 'places'
          : 'jobs',
    page: Math.max(1, Number.parseInt(match[2], 10) || 1),
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ file: string }> }
) {
  const { file } = await context.params;
  const parsed = parseFile(file);
  if (!parsed) {
    return new Response('Sitemap emploi inconnu', { status: 404 });
  }

  const payload = await fetchEmploiServer<SitemapPage>(
    `/jobs-seo/sitemap/${parsed.section}/${parsed.page}`,
    900
  );
  if (!payload) {
    return new Response(emploiSitemapXml([]), {
      status: 503,
      headers: { ...EMPLOI_SITEMAP_HEADERS, 'Cache-Control': 'no-store', 'Retry-After': '300' },
    });
  }

  return new Response(emploiSitemapXml(payload.entries), {
    headers: EMPLOI_SITEMAP_HEADERS,
  });
}
