import { NextRequest, NextResponse } from 'next/server';
import { hasValidInternalSecret } from '@/lib/security/rate-limit';
import { socialConfig } from '@/lib/social/config';
import { verifyFacebookCredentials } from '@/lib/social/facebook';
import { verifyWhatsAppCredentials } from '@/lib/social/whatsapp';
import { verifyXCredentials } from '@/lib/social/x';
import { isYoutubeClipperAvailable } from '@/lib/social/youtube-clipper';

export async function GET(request: NextRequest) {
  const socialSecret = request.headers.get('x-social-secret');
  const revalidationSecret = request.headers.get('x-revalidation-secret');
  const authorized =
    hasValidInternalSecret(socialSecret, socialConfig.secret) ||
    hasValidInternalSecret(revalidationSecret, process.env.REVALIDATION_SECRET);

  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [facebook, x, whatsapp, clipperAvailable] = await Promise.all([
    verifyFacebookCredentials(),
    verifyXCredentials(),
    verifyWhatsAppCredentials(),
    isYoutubeClipperAvailable(),
  ]);

  return NextResponse.json(
    {
      ok: facebook.ok || x.ok || whatsapp.ok,
      enabled: socialConfig.enabled,
      sendOnPublish: socialConfig.sendOnPublish,
      sendOnYoutube: socialConfig.sendOnYoutube,
      siteUrl: socialConfig.siteUrl,
      youtubeClip: {
        enabled: socialConfig.youtubeClip.enabled,
        available: clipperAvailable,
        startSec: socialConfig.youtubeClip.startSec,
        durationSec: socialConfig.youtubeClip.durationSec,
      },
      facebook,
      x,
      whatsapp,
      checkedAt: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
