import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { incrementArticleViews } from '@/lib/strapi';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/security/rate-limit';

const DOC_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

interface RouteContext {
  params: Promise<{ documentId: string }>;
}

export async function POST(_request: Request, context: RouteContext) {
  const { documentId } = await context.params;

  if (!documentId || !DOC_ID_PATTERN.test(documentId)) {
    return NextResponse.json({ error: 'documentId invalide' }, { status: 400 });
  }

  const address = clientAddressFromHeaders(await headers());
  const globalLimit = checkRateLimit(`views:ip:${address}`, 45, 60_000);
  if (!globalLimit.allowed) {
    return NextResponse.json(
      { error: 'Trop de requêtes' },
      { status: 429, headers: rateLimitHeaders(globalLimit) }
    );
  }

  const articleLimit = checkRateLimit(`views:doc:${address}:${documentId}`, 2, 60_000);
  if (!articleLimit.allowed) {
    return NextResponse.json({ ok: true, throttled: true });
  }

  try {
    const result = await incrementArticleViews(documentId);
    return NextResponse.json(result);
  } catch (error) {
    console.error('[views]', documentId, error);
    return NextResponse.json({ error: 'Compteur indisponible' }, { status: 500 });
  }
}
