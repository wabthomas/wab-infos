import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { toggleArticleLike } from '@/lib/strapi';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  isAllowedPublicOrigin,
  rateLimitHeaders,
} from '@/lib/security/rate-limit';

const DOC_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

interface RouteContext {
  params: Promise<{ documentId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  if (!isAllowedPublicOrigin(request)) {
    return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
  }

  const { documentId } = await context.params;
  if (!documentId || !DOC_ID_PATTERN.test(documentId)) {
    return NextResponse.json({ error: 'documentId invalide' }, { status: 400 });
  }

  const address = clientAddressFromHeaders(await headers());
  const limit = checkRateLimit(`likes:${address}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Trop de requêtes' },
      { status: 429, headers: rateLimitHeaders(limit) }
    );
  }

  let liked = true;
  try {
    const body = (await request.json()) as { liked?: boolean };
    liked = body.liked !== false;
  } catch {
    // défaut : like
  }

  try {
    const result = await toggleArticleLike(documentId, liked);
    return NextResponse.json(result);
  } catch (error) {
    console.error('[likes]', documentId, error);
    return NextResponse.json({ error: 'Compteur indisponible' }, { status: 500 });
  }
}
