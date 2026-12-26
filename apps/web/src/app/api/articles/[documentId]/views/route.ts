import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { incrementArticleViews } from '@/lib/strapi';
import { forwardTrafficHit } from '@/app/api/traffic/route';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/security/rate-limit';

const DOC_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

interface RouteContext {
  params: Promise<{ documentId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const { documentId } = await context.params;

  if (!documentId || !DOC_ID_PATTERN.test(documentId)) {
    return NextResponse.json({ error: 'documentId invalide' }, { status: 400 });
  }

  const headerList = await headers();
  const address = clientAddressFromHeaders(headerList);
  const globalLimit = checkRateLimit(`views:ip:${address}`, 180, 60_000);
  if (!globalLimit.allowed) {
    return NextResponse.json(
      { error: 'Trop de requêtes' },
      { status: 429, headers: rateLimitHeaders(globalLimit) }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    slug?: string;
    category?: string;
    path?: string;
    title?: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    query?: string;
  };

  const articleLimit = checkRateLimit(`views:doc:${address}:${documentId}`, 6, 60_000);
  if (!articleLimit.allowed) {
    return NextResponse.json({ ok: true, throttled: true });
  }

  try {
    const result = await incrementArticleViews(documentId);
    const path =
      typeof body.path === 'string' && body.path.startsWith('/')
        ? body.path
        : body.category && body.slug
          ? `/${body.category}/${body.slug}`
          : `/article/${documentId}`;

    void forwardTrafficHit({
      headerList,
      path,
      title: typeof body.title === 'string' ? body.title : body.slug,
      surface: 'article',
      referrer: typeof body.referrer === 'string' ? body.referrer : undefined,
      utmSource: typeof body.utmSource === 'string' ? body.utmSource : undefined,
      utmMedium: typeof body.utmMedium === 'string' ? body.utmMedium : undefined,
      query: typeof body.query === 'string' ? body.query : undefined,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('[views]', documentId, error);
    return NextResponse.json({ error: 'Compteur indisponible' }, { status: 500 });
  }
}
