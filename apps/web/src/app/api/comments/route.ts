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

const BLOCKED_EMAIL_DOMAINS = new Set([
  'email.tst',
  'test.tst',
  'example.com',
  'example.org',
  'example.net',
  'invalid',
]);

const EXPLOIT_PAYLOAD_PATTERNS: RegExp[] = [
  /\bpg_sleep\s*\(/i,
  /dbms_pipe\./i,
  /\bwaitfor\s+delay\b/i,
  /\bfrom\s+dual\b/i,
  /\(\s*select\s*\(\s*0\s*\)\s*from\b/i,
  /\(\s*select\s+\d+\s*\*\s*\d+/i,
  /\b(?:or|and)\s+\d+\s*=\s*\(\s*select\b/i,
  /\bsleep\s*\(\s*\d+\s*\)/i,
  /<\s*(?:script|iframe|svg|object|embed)\b/i,
  /\bon(?:error|load|click|mouseover|focus)\s*=/i,
  /javascript\s*:/i,
];

function isBlockedEmailDomain(email: string): boolean {
  const at = email.lastIndexOf('@');
  if (at < 0) return true;
  const domain = email.slice(at + 1).toLowerCase();
  return BLOCKED_EMAIL_DOMAINS.has(domain) || domain.endsWith('.tst') || domain.endsWith('.invalid');
}

function hasExploitPayload(value: string): boolean {
  return EXPLOIT_PAYLOAD_PATTERNS.some((pattern) => pattern.test(value));
}

export async function POST(request: Request) {
  try {
    if (!isAllowedPublicOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const address = clientAddressFromHeaders(await headers());
    const ipLimit = checkRateLimit(`comments:ip:${address}`, 5, 30 * 60 * 1000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de commentaires envoyés. Patientez quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(ipLimit) }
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
    const email = typeof body?.authorEmail === 'string' ? body.authorEmail.trim().toLowerCase() : '';
    const articleDocumentId =
      typeof body?.articleDocumentId === 'string' ? body.articleDocumentId.trim() : '';

    if (!content || !authorName || !email) {
      return NextResponse.json({ error: 'Tous les champs sont requis' }, { status: 400 });
    }
    if (authorName.length < 2 || content.length < 2) {
      return NextResponse.json({ error: 'Nom ou commentaire trop court' }, { status: 400 });
    }
    if (content.length > 2000 || authorName.length > 80 || email.length > 160) {
      return NextResponse.json({ error: 'Texte ou identifiant trop long' }, { status: 400 });
    }
    if (!articleDocumentId || !DOC_ID_PATTERN.test(articleDocumentId)) {
      return NextResponse.json({ error: 'Article invalide' }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || isBlockedEmailDomain(email)) {
      return NextResponse.json({ error: 'Adresse e-mail invalide' }, { status: 400 });
    }
    if (hasExploitPayload(content) || hasExploitPayload(authorName)) {
      return NextResponse.json({ error: 'Contenu non autorisé' }, { status: 400 });
    }

    const articleLimit = checkRateLimit(
      `comments:article:${address}:${articleDocumentId}`,
      2,
      60 * 60 * 1000
    );
    if (!articleLimit.allowed) {
      return NextResponse.json(
        { error: 'Limite de commentaires atteinte pour cet article.' },
        { status: 429, headers: rateLimitHeaders(articleLimit) }
      );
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
