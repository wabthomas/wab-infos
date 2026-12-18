import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { saveReaderPushSubscription } from '@/lib/push/subscriptions';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/security/rate-limit';

export async function POST(request: Request) {
  try {
    const address = clientAddressFromHeaders(await headers());
    const limit = checkRateLimit(`push-sub:${address}`, 12, 5 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Trop de requêtes d’abonnement' },
        { status: 429, headers: rateLimitHeaders(limit) }
      );
    }

    const body = (await request.json().catch(() => null)) as { fcmToken?: string; platform?: string } | null;
    const fcmToken = typeof body?.fcmToken === 'string' ? body.fcmToken.trim() : '';

    if (!fcmToken || fcmToken.length < 20 || fcmToken.length > 512 || /\s/.test(fcmToken)) {
      return NextResponse.json({ error: 'Token FCM invalide' }, { status: 400 });
    }

    const baseUa = (request.headers.get('user-agent') ?? '').slice(0, 240);
    const platformTag =
      body?.platform === 'android' ? 'Capacitor-Android' : body?.platform === 'ios' ? 'Capacitor-iOS' : '';
    const userAgent = [baseUa, platformTag].filter(Boolean).join(' | ') || undefined;
    await saveReaderPushSubscription(fcmToken, userAgent);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[push/subscribe]', error);
    const message = error instanceof Error ? error.message : 'Abonnement impossible';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
