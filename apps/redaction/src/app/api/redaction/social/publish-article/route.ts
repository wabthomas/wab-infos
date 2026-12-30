import { NextResponse } from 'next/server';
import { requireEditorialUser } from '@/lib/redaction/editorial-access';
import { fetchSiteInternal } from '@/lib/redaction/site-internal-fetch';
import {
  RedactionAuthError,
  isRedactionSuperAdmin,
} from '@/lib/redaction/strapi-editor';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const user = await requireEditorialUser();
    if (!user) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }
    if (!isRedactionSuperAdmin(user)) {
      return NextResponse.json(
        { error: 'Action réservée au super administrateur.' },
        { status: 403 }
      );
    }

    const socialSecret =
      process.env.SOCIAL_SECRET?.trim() || process.env.REVALIDATION_SECRET?.trim() || '';
    const revalidationSecret = process.env.REVALIDATION_SECRET?.trim() || '';
    if (!socialSecret) {
      return NextResponse.json(
        { error: 'SOCIAL_SECRET / REVALIDATION_SECRET manquant.' },
        { status: 500 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      slug?: unknown;
      force?: unknown;
    };
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!slug) {
      return NextResponse.json(
        { error: 'Indiquez le slug de l’article à publier.' },
        { status: 400 }
      );
    }

    const upstream = await fetchSiteInternal('/api/social/publish-article', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-social-secret': socialSecret,
        ...(revalidationSecret ? { 'x-revalidation-secret': revalidationSecret } : {}),
      },
      body: JSON.stringify({
        slug,
        force: body.force === true,
      }),
      timeoutMs: 30_000,
    });

    const text = await upstream.text();
    try {
      return NextResponse.json(JSON.parse(text), { status: upstream.status });
    } catch {
      return NextResponse.json(
        { error: text.slice(0, 300) || `HTTP ${upstream.status}` },
        { status: upstream.status }
      );
    }
  } catch (err) {
    if (err instanceof RedactionAuthError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    const message = err instanceof Error ? err.message : 'Erreur serveur';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
