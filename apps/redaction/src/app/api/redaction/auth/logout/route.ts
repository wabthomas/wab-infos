import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { REDACTION_COOKIE, REDACTION_REMEMBER_COOKIE } from '@/lib/redaction/config';

export async function POST() {
  const jar = await cookies();
  for (const name of [
    REDACTION_COOKIE,
    REDACTION_REMEMBER_COOKIE,
    `__Host-${REDACTION_COOKIE}`,
    `__Host-${REDACTION_REMEMBER_COOKIE}`,
  ]) {
    jar.delete(name);
  }
  return NextResponse.json({ ok: true });
}
