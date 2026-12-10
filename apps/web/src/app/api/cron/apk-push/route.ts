import { NextResponse } from 'next/server';
import { announceRedactionApkUpdateIfNeeded } from '@/lib/push/apk-update-notify';

/** Déclenchement manuel (ou rejeu) de l'annonce « nouvelle APK Rédaction ». */
export async function POST(request: Request) {
  const secret = request.headers.get('x-revalidation-secret');
  if (secret !== process.env.REVALIDATION_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const result = await announceRedactionApkUpdateIfNeeded();
    return NextResponse.json({ ok: true, apkPush: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'apk_push_failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
