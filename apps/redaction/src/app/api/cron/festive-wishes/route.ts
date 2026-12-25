import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { sendFestiveWishPushIfNeeded } from '@/lib/redaction/rh/festive-push';
import { hasValidInternalSecret } from '@/lib/redaction/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

function authorized(request: Request): boolean {
  const internalSecret = request.headers.get('x-revalidation-secret');
  if (hasValidInternalSecret(internalSecret, process.env.REVALIDATION_SECRET)) {
    return true;
  }
  const cronSecret = process.env.REDACTION_RH_REMINDERS_CRON_SECRET;
  const bearer = request.headers.get('authorization')?.replace(/^Bearer /, '') || '';
  if (!cronSecret || cronSecret.length < 32 || !bearer) return false;
  const expected = Buffer.from(cronSecret);
  const received = Buffer.from(bearer);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

async function runFestivePush(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 });
  }
  const result = await sendFestiveWishPushIfNeeded();
  return NextResponse.json({ ok: true, ...result });
}

export async function GET(request: Request) {
  return runFestivePush(request);
}

export async function POST(request: Request) {
  return runFestivePush(request);
}
