import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isFirebaseAdminConfigured } from '@/lib/firebase/config';
import { notifyAllEditors } from '@/lib/redaction/web-push';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Envoi interne (cron du site) : jamais ouvert aux visiteurs. */
function hasInternalSecret(request: Request): boolean {
  const expected = process.env.REVALIDATION_SECRET?.trim();
  const provided = request.headers.get('x-revalidation-secret')?.trim();
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Annonce une nouvelle APK Rédaction à tous les rédacteurs abonnés.
 * La décision « nouvelle version ? » est prise par le cron du site (journal `apk-push-log`) ;
 * cette route se contente de diffuser le message déjà rédigé.
 *
 * Verrou anti-doublon : l'appelant fournit `versionCode`. La diffusion n'a lieu qu'une fois
 * par version pour cette instance (deux crons simultanés ne notifient pas deux fois).
 */
const announcedVersions = new Set<number>();

export async function POST(request: Request) {
  if (!hasInternalSecret(request)) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 });
  }
  let body: { title?: unknown; body?: unknown; url?: unknown; versionCode?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 });
  }
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
  const text = typeof body.body === 'string' ? body.body.trim().slice(0, 240) : '';
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '/profil';
  const url = rawUrl.startsWith('/') ? rawUrl : '/profil';
  if (!title) return NextResponse.json({ error: 'Titre requis.' }, { status: 400 });
  const versionCode = Number(body.versionCode);
  if (!Number.isSafeInteger(versionCode) || versionCode <= 0) {
    return NextResponse.json({ error: 'Version requise.' }, { status: 400 });
  }
  if (!isFirebaseAdminConfigured()) {
    // Rien n'est marqué comme annoncé : le cron réessaiera dès que Firebase sera configuré.
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: 'firebase_not_configured',
      sent: 0,
      failed: 0,
    });
  }
  if (announcedVersions.has(versionCode)) {
    return NextResponse.json({ ok: true, skipped: true, reason: 'already_sent', sent: 0, failed: 0 });
  }
  announcedVersions.add(versionCode);

  try {
    const result = await notifyAllEditors({ title, body: text, url });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    announcedVersions.delete(versionCode);
    const message = error instanceof Error ? error.message : 'Envoi impossible.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
