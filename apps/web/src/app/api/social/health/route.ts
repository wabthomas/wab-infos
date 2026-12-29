import { NextRequest, NextResponse } from 'next/server';
import { hasValidInternalSecret } from '@/lib/security/rate-limit';
import { socialConfig } from '@/lib/social/config';
import { verifyFacebookCredentials } from '@/lib/social/facebook';
import { verifyXCredentials } from '@/lib/social/x';

export async function GET(request: NextRequest) {
  const socialSecret = request.headers.get('x-social-secret');
  const revalidationSecret = request.headers.get('x-revalidation-secret');
  const authorized =
    hasValidInternalSecret(socialSecret, socialConfig.secret) ||
    hasValidInternalSecret(revalidationSecret, process.env.REVALIDATION_SECRET);

  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [facebook, x] = await Promise.all([
    verifyFacebookCredentials(),
    verifyXCredentials(),
  ]);

  return NextResponse.json(
    {
      ok: facebook.ok || x.ok,
      enabled: socialConfig.enabled,
      sendOnPublish: socialConfig.sendOnPublish,
      sendOnYoutube: socialConfig.sendOnYoutube,
      siteUrl: socialConfig.siteUrl,
      facebook,
      x,
      checkedAt: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
