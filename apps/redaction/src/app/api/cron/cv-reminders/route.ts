import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { sendCvReminders } from '@/lib/redaction/rh/cv-db';
import { sendFestiveWishPushIfNeeded } from '@/lib/redaction/rh/festive-push';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * Rappels automatiques des CV demandés : J-3 puis à l'échéance. Notification seulement,
 * jamais de sanction. Idempotent par demande et par étape (horodatages + contrainte d'unicité).
 * Appel quotidien planifié, même secret que les rappels RH existants.
 */
export async function GET(request: Request) {
  const secret = process.env.REDACTION_RH_REMINDERS_CRON_SECRET;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer /, '') || '';
  if (!secret || secret.length < 32) return NextResponse.json({ error: 'Rappels non configurés.' }, { status: 503 });
  const expected = Buffer.from(secret);
  const received = Buffer.from(supplied);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 });
  }
  try {
    const flags = await getRhFlags();
    if (!flags.rhEnabled || !flags.notificationsEnabled || !flags.cvEnabled) {
      return NextResponse.json({ skipped: true, reason: 'notifications_disabled' });
    }
    const [result, festive] = await Promise.all([
      sendCvReminders(),
      sendFestiveWishPushIfNeeded().catch(() => null),
    ]);
    return NextResponse.json({ ok: true, ...result, festive });
  } catch (error) {
    console.error('[rh] cv rappels', error instanceof Error ? error.name : 'erreur');
    return NextResponse.json({ error: 'Rappels CV indisponibles.' }, { status: 500 });
  }
}