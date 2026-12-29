import { NextRequest, NextResponse } from 'next/server';
import { hasValidInternalSecret } from '@/lib/security/rate-limit';
import { socialConfig } from '@/lib/social/config';
import { publishNewYoutubeVideoSocials } from '@/lib/social/publish-youtube-videos';

export async function POST(request: NextRequest) {
  const socialSecret = request.headers.get('x-social-secret');
  const revalidationSecret = request.headers.get('x-revalidation-secret');
  const authorized =
    hasValidInternalSecret(socialSecret, socialConfig.secret) ||
    hasValidInternalSecret(revalidationSecret, process.env.REVALIDATION_SECRET);

  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      videoId?: string;
      force?: boolean;
    };
    const result = await publishNewYoutubeVideoSocials({
      targetVideoId: body.videoId?.trim() || undefined,
      force: body.force === true,
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error('[social/publish-video]', error);
    return NextResponse.json({ error: 'Publish failed' }, { status: 500 });
  }
}
