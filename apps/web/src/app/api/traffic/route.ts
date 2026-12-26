import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { forwardTrafficHit } from '@/lib/traffic-server';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const headerList = await headers();
  const address = clientAddressFromHeaders(headerList);
  const limit = checkRateLimit(`traffic:ip:${address}`, 180, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ ok: false }, { status: 429, headers: rateLimitHeaders(limit) });
  }

  const body = (await request.json().catch(() => ({}))) as {
    path?: string;
    title?: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    query?: string;
  };
  const path = typeof body.path === 'string' && body.path.startsWith('/') ? body.path : '/';

  void forwardTrafficHit({
    headerList,
    path,
    title: typeof body.title === 'string' ? body.title : undefined,
    referrer: typeof body.referrer === 'string' ? body.referrer : undefined,
    utmSource: typeof body.utmSource === 'string' ? body.utmSource : undefined,
    utmMedium: typeof body.utmMedium === 'string' ? body.utmMedium : undefined,
    query: typeof body.query === 'string' ? body.query : undefined,
  });

  return NextResponse.json({ ok: true });
}
