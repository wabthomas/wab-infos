import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createPublicComment } from '@/lib/strapi-server';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  isAllowedPublicOrigin,
  rateLimitHeaders,
} from '@/lib/security/rate-limit';

const DOC_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

export async function POST(request: Request) {
  try {
    if (!isAllowedPublicOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const address = clientAddressFromHeaders(await headers());
    const limit = checkRateLimit(`comments:${address}`, 5, 5 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Trop de commentaires envoyés. Patientez quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(limit) }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      content?: string;
      authorName?: string;
      authorEmail?: string;
      articleDocumentId?: string;
    } | null;

    const content = typeof body?.content === 'string' ? body.content.trim() : '';
    const authorName = typeof body?.authorName === 'string' ? body.authorName.trim() : '';
    const email = typeof body?.authorEmail === 'string' ? body.authorEmail.trim() : '';
    const articleDocumentId =
      typeof body?.articleDocumentId === 'string' ? body.articleDocumentId.trim() : '';

    if (!content || !authorName || !email) {
      return NextResponse.json({ error: 'Tous les champs sont requis' }, { status: 400 });
    }
    if (content.length > 2000 || authorName.length > 80 || email.length > 160) {
      return NextResponse.json({ error: 'Texte ou identifiant trop long' }, { status: 400 });
    }
    if (!articleDocumentId || !DOC_ID_PATTERN.test(articleDocumentId)) {
      return NextResponse.json({ error: 'Article invalide' }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'E-mail invalide' }, { status: 400 });
    }

    await createPublicComment({
      content,
      authorName,
      authorEmail: email,
      articleDocumentId,
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Envoi impossible';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
