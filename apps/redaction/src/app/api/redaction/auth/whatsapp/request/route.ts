import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { validOrigin } from '@/lib/redaction/rh/api';
import { requestWhatsAppLoginCode, resolveLoginPhoneDigits } from '@/lib/redaction/rh/whatsapp-login';
import { checkPersistentAuthRateLimit } from '@/lib/redaction/security/auth-throttle';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/redaction/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_ADDR = 25;
const MAX_REQUESTS_PER_PHONE = 6;

export async function POST(request: Request) {
  try {
    if (!validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée.' }, { status: 403 });
    }
    const headerList = await headers();
    const address = clientAddressFromHeaders(headerList);
    const addrLimit = checkRateLimit(`login-wa:addr:${address}`, MAX_REQUESTS_PER_ADDR, WINDOW_MS);
    if (!addrLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de demandes depuis ce réseau. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(addrLimit) },
      );
    }
    const persistentAddr = await checkPersistentAuthRateLimit(`login-wa:addr:${address}`, MAX_REQUESTS_PER_ADDR, WINDOW_MS);
    if (persistentAddr && !persistentAddr.allowed) {
      return NextResponse.json(
        { error: 'Trop de demandes depuis ce réseau. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(persistentAddr) },
      );
    }

    const body = (await request.json().catch(() => null)) as { phone?: unknown } | null;
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const digits = resolveLoginPhoneDigits(rawPhone);
    if (!digits) {
      return NextResponse.json(
        { error: 'Saisissez un numéro WhatsApp valide (ex. +243991234567 ou 0991234567).' },
        { status: 400 },
      );
    }

    const phoneLimit = checkRateLimit(`login-wa:phone:${digits}`, MAX_REQUESTS_PER_PHONE, WINDOW_MS);
    if (!phoneLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de codes demandés pour ce numéro. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(phoneLimit) },
      );
    }
    const persistentPhone = await checkPersistentAuthRateLimit(`login-wa:phone:${digits}`, MAX_REQUESTS_PER_PHONE, WINDOW_MS);
    if (persistentPhone && !persistentPhone.allowed) {
      return NextResponse.json(
        { error: 'Trop de codes demandés pour ce numéro. Réessayez dans quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(persistentPhone) },
      );
    }

    const result = await requestWhatsAppLoginCode(rawPhone);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      ok: true,
      maskedPhone: result.maskedPhone,
      expiresInSeconds: result.expiresInSeconds,
    });
  } catch {
    return NextResponse.json({ error: 'Service indisponible.' }, { status: 503 });
  }
}
