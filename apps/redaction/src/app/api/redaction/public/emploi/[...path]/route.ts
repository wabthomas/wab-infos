import { headers } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  buildPublicJobsRss,
  createPublicJobAlert,
  createPublicJobReport,
  estimatePublicSalary,
  getEmploiMediaById,
  getObservedSalaryIndex,
  getPublicCompanyPage,
  getPublicJobAvailability,
  getPublicJobBySlug,
  getPublicPlacePage,
  getPublicSitemapIndex,
  getPublicSitemapSection,
  getSimilarPublicJobs,
  recordPublicJobView,
  searchPublicJobs,
  listPublicCategories,
  submitPublicApplication,
  trackPublicApplication,
  unsubscribeJobAlert,
} from '@/lib/redaction/rh/emploi-db';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/redaction/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const PUBLIC_CACHE = { 'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=300' };
const LONG_CACHE = { 'Cache-Control': 'public, max-age=120, s-maxage=300, stale-while-revalidate=900' };

function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>) {
  return NextResponse.json(data, { status, headers: { ...NO_STORE, ...(extraHeaders ?? {}) } });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const segments = Array.isArray(path) ? path : [];
  const sp = request.nextUrl.searchParams;

  try {
    if (segments.length === 1 && segments[0] === 'jobs') {
      const result = await searchPublicJobs({
        q: sp.get('q') || undefined,
        category: sp.get('category') || undefined,
        city: sp.get('city') || undefined,
        countryCode: sp.get('countryCode') || undefined,
        contractType: sp.get('contractType') || undefined,
        workMode: sp.get('workMode') || undefined,
        seniority: sp.get('seniority') || undefined,
        company: sp.get('company') || undefined,
        salaryMin: sp.get('salaryMin') ? Number(sp.get('salaryMin')) : undefined,
        currency: sp.get('currency') || undefined,
        remote: sp.get('remote') === '1' || sp.get('remote') === 'true',
        postedWithin: sp.get('postedWithin') ? Number(sp.get('postedWithin')) : undefined,
        sort: (sp.get('sort') as 'recent' | 'salary' | 'relevance') || 'recent',
        cursor: sp.get('cursor') || undefined,
        limit: sp.get('limit') ? Number(sp.get('limit')) : undefined,
      });
      return jsonResponse(result, 200, PUBLIC_CACHE);
    }

    if (segments.length === 2 && segments[0] === 'jobs' && segments[1] === 'categories') {
      return jsonResponse(await listPublicCategories(), 200, LONG_CACHE);
    }

    if (segments.length === 2 && segments[0] === 'jobs' && segments[1] === 'salary-index') {
      return jsonResponse(
        await getObservedSalaryIndex({
          countryCode: sp.get('countryCode') || undefined,
          category: sp.get('category') || undefined,
        }),
        200,
        LONG_CACHE,
      );
    }

    if (segments.length === 2 && segments[0] === 'media') {
      const media = await getEmploiMediaById(decodeURIComponent(segments[1]));
      if (!media) return jsonResponse({ message: 'Média introuvable.' }, 404);
      const forceDownload = sp.get('download') === '1' || !media.mimeType.startsWith('image/');
      const safeName = media.fileName.replace(/["\\]/g, '_');
      return new NextResponse(new Uint8Array(media.bytes), {
        status: 200,
        headers: {
          'Content-Type': media.mimeType,
          'Content-Length': String(media.bytes.byteLength),
          'Content-Disposition': `${forceDownload ? 'attachment' : 'inline'}; filename="${safeName}"`,
          'Cache-Control': 'public, max-age=604800, immutable',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (segments.length === 2 && segments[0] === 'jobs' && segments[1] === 'feed.rss') {
      const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://wab-infos.com').replace(/\/+$/, '');
      const limit = sp.get('limit') ? Number(sp.get('limit')) : 50;
      const xml = await buildPublicJobsRss(siteUrl, limit);
      return new NextResponse(xml, {
        headers: {
          'Content-Type': 'application/rss+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=900, stale-while-revalidate=3600',
        },
      });
    }

    if (segments.length === 2 && segments[0] === 'jobs') {
      const job = await getPublicJobBySlug(decodeURIComponent(segments[1]));
      if (!job) return jsonResponse({ message: 'Offre introuvable.' }, 404);
      return jsonResponse(job, 200, PUBLIC_CACHE);
    }

    if (segments.length === 3 && segments[0] === 'jobs' && segments[2] === 'similar') {
      return jsonResponse(await getSimilarPublicJobs(decodeURIComponent(segments[1])), 200, PUBLIC_CACHE);
    }

    if (
      segments.length === 3 &&
      segments[0] === 'job-applications' &&
      segments[1] === 'track'
    ) {
      const tracked = await trackPublicApplication(decodeURIComponent(segments[2]));
      if (!tracked) return jsonResponse({ message: 'Lien de suivi invalide ou expiré.' }, 404);
      return jsonResponse(tracked);
    }

    if (
      segments.length === 3 &&
      segments[0] === 'job-alerts' &&
      segments[1] === 'unsubscribe'
    ) {
      return jsonResponse(await unsubscribeJobAlert(decodeURIComponent(segments[2])));
    }

    if (segments.length === 2 && segments[0] === 'jobs-seo' && segments[1] === 'sitemap') {
      return jsonResponse(await getPublicSitemapIndex(), 200, LONG_CACHE);
    }

    if (
      segments.length === 4 &&
      segments[0] === 'jobs-seo' &&
      segments[1] === 'sitemap'
    ) {
      const page = Number.parseInt(segments[3], 10) || 1;
      return jsonResponse(await getPublicSitemapSection(segments[2], page), 200, LONG_CACHE);
    }

    if (
      segments.length === 3 &&
      segments[0] === 'jobs-seo' &&
      segments[1] === 'availability'
    ) {
      return jsonResponse(await getPublicJobAvailability(decodeURIComponent(segments[2])), 200, PUBLIC_CACHE);
    }

    if (
      segments.length === 3 &&
      segments[0] === 'jobs-seo' &&
      segments[1] === 'companies'
    ) {
      const company = await getPublicCompanyPage(decodeURIComponent(segments[2]));
      if (!company) return jsonResponse({ message: 'Entreprise introuvable.' }, 404);
      return jsonResponse(company, 200, PUBLIC_CACHE);
    }

    if (
      segments.length === 4 &&
      segments[0] === 'jobs-seo' &&
      segments[1] === 'places'
    ) {
      const place = await getPublicPlacePage(
        decodeURIComponent(segments[2]),
        decodeURIComponent(segments[3]),
      );
      if (!place) return jsonResponse({ message: 'Catégorie introuvable.' }, 404);
      return jsonResponse(place, 200, PUBLIC_CACHE);
    }

    return jsonResponse({ message: 'Endpoint emploi introuvable.' }, 404);
  } catch (error) {
    console.error('[rh-emploi-public] GET error:', error instanceof Error ? error.message : error);
    return jsonResponse({ message: 'Service emploi momentanément indisponible.' }, 503);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const segments = Array.isArray(path) ? path : [];
  const hdrs = await headers();
  const address = clientAddressFromHeaders(hdrs);

  try {
    if (segments.length === 3 && segments[0] === 'jobs' && segments[2] === 'view') {
      const ua = hdrs.get('user-agent') || '';
      return jsonResponse(
        await recordPublicJobView(decodeURIComponent(segments[1]), `${address}|${ua}`),
      );
    }

    if (segments.length === 3 && segments[0] === 'jobs' && segments[2] === 'report') {
      const limit = checkRateLimit(`emploi-report:${address}`, 10, 300_000);
      if (!limit.allowed) {
        return jsonResponse(
          { message: 'Trop de signalements. Réessayez plus tard.' },
          429,
          rateLimitHeaders(limit),
        );
      }
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      return jsonResponse(
        await createPublicJobReport(decodeURIComponent(segments[1]), {
          reason: typeof body.reason === 'string' ? body.reason : undefined,
          details: typeof body.details === 'string' ? body.details : undefined,
          reporterEmail: typeof body.reporterEmail === 'string' ? body.reporterEmail : undefined,
        }),
      );
    }

    if (segments.length === 3 && segments[0] === 'jobs' && segments[2] === 'apply') {
      const limit = checkRateLimit(`emploi-apply:${address}`, 10, 300_000);
      if (!limit.allowed) {
        return jsonResponse(
          { message: 'Trop de candidatures envoyées. Patientez quelques minutes.' },
          429,
          rateLimitHeaders(limit),
        );
      }

      const contentType = request.headers.get('content-type') || '';
      let payload: Record<string, unknown> = {};
      let cvFile: { fileName: string; mimeType: string; bytes: Buffer } | null = null;

      if (contentType.toLowerCase().includes('multipart/form-data')) {
        const fd = await request.formData();
        const str = (key: string) => {
          const val = fd.get(key);
          return typeof val === 'string' ? val : undefined;
        };
        let answers: Record<string, string> | null = null;
        const answersRaw = str('answers');
        if (answersRaw) {
          try {
            answers = JSON.parse(answersRaw) as Record<string, string>;
          } catch {
            answers = null;
          }
        }
        payload = {
          consent: str('consent') === 'true',
          guestEmail: str('guestEmail') || str('email'),
          guestName: str('guestName') || str('fullName'),
          phone: str('phone'),
          city: str('city'),
          coverLetter: str('coverLetter'),
          linkedInUrl: str('linkedInUrl'),
          portfolioUrl: str('portfolioUrl'),
          answers,
        };
        const fileEntry = fd.get('file');
        if (fileEntry && typeof fileEntry !== 'string' && fileEntry.size > 0) {
          const bytes = Buffer.from(await fileEntry.arrayBuffer());
          cvFile = {
            fileName: fileEntry.name || 'cv.pdf',
            mimeType: fileEntry.type || 'application/octet-stream',
            bytes,
          };
        }
      } else {
        payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      }

      try {
        const result = await submitPublicApplication(
          decodeURIComponent(segments[1]),
          {
            consent: payload.consent === true || payload.consent === 'true',
            guestEmail: typeof payload.guestEmail === 'string' ? payload.guestEmail : undefined,
            guestName: typeof payload.guestName === 'string' ? payload.guestName : undefined,
            phone: typeof payload.phone === 'string' ? payload.phone : undefined,
            city: typeof payload.city === 'string' ? payload.city : undefined,
            coverLetter: typeof payload.coverLetter === 'string' ? payload.coverLetter : undefined,
            linkedInUrl: typeof payload.linkedInUrl === 'string' ? payload.linkedInUrl : undefined,
            portfolioUrl: typeof payload.portfolioUrl === 'string' ? payload.portfolioUrl : undefined,
            answers:
              payload.answers && typeof payload.answers === 'object'
                ? (payload.answers as Record<string, string>)
                : null,
          },
          cvFile,
        );
        return jsonResponse(result, 201);
      } catch (err) {
        return jsonResponse(
          { message: err instanceof Error ? err.message : 'Candidature invalide.' },
          400,
        );
      }
    }

    if (segments.length === 1 && segments[0] === 'job-alerts') {
      const limit = checkRateLimit(`emploi-alert:${address}`, 10, 300_000);
      if (!limit.allowed) {
        return jsonResponse(
          { message: 'Trop de demandes. Réessayez dans quelques minutes.' },
          429,
          rateLimitHeaders(limit),
        );
      }
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      try {
        const created = await createPublicJobAlert({
          email: typeof body.email === 'string' ? body.email : undefined,
          keywords: Array.isArray(body.keywords) ? (body.keywords as string[]) : undefined,
          categorySlug: typeof body.categorySlug === 'string' ? body.categorySlug : undefined,
          city: typeof body.city === 'string' ? body.city : undefined,
          frequency: typeof body.frequency === 'string' ? body.frequency : undefined,
          consent: body.consent === true || body.consent === 'true',
        });
        return jsonResponse(created, 201);
      } catch (err) {
        return jsonResponse(
          { message: err instanceof Error ? err.message : 'Alerte invalide.' },
          400,
        );
      }
    }

    if (
      segments.length === 2 &&
      segments[0] === 'jobs-ai' &&
      segments[1] === 'salary-estimate'
    ) {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      return jsonResponse(
        await estimatePublicSalary({
          categorySlug: typeof body.categorySlug === 'string' ? body.categorySlug : undefined,
          city: typeof body.city === 'string' ? body.city : undefined,
          period: typeof body.period === 'string' ? body.period : undefined,
          seniority: typeof body.seniority === 'string' ? body.seniority : undefined,
        }),
      );
    }

    return jsonResponse({ message: 'Endpoint emploi introuvable.' }, 404);
  } catch (error) {
    console.error('[rh-emploi-public] POST error:', error instanceof Error ? error.message : error);
    return jsonResponse({ message: 'Service emploi momentanément indisponible.' }, 503);
  }
}
