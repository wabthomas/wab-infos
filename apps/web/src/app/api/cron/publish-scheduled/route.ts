import { NextResponse } from 'next/server';
import { publishDueScheduledArticles } from '@/lib/strapi-server';
import { publishNewYoutubeVideoNewsletters } from '@/lib/newsletter/send-youtube-videos';
import { publishNewYoutubeVideoPushes } from '@/lib/push/publish-youtube-videos';
import { sendReaderDailyEngagementIfDue } from '@/lib/push/broadcast';
import { triggerNewsIngestIfIdle } from '@/lib/news-ingest/run';
import { triggerAiImportProcessingIfIdle } from '@/lib/ai/trigger-redaction-ai';
import { renewYoutubePubSubSubscription } from '@/lib/youtube-pubsub';
import { drainNewsletterQueue } from '@/lib/newsletter/queue';
import { announceRedactionApkUpdateIfNeeded } from '@/lib/push/apk-update-notify';
import { hasValidInternalSecret } from '@/lib/security/rate-limit';

export async function POST(request: Request) {
  const secret = request.headers.get('x-revalidation-secret');
  if (!hasValidInternalSecret(secret, process.env.REVALIDATION_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    triggerNewsIngestIfIdle();
    triggerAiImportProcessingIfIdle();

    const [articles, youtube, newsletterVideos, engagement, youtubeHub, newsletterQueue, apkPush] = await Promise.all([
      publishDueScheduledArticles(),
      publishNewYoutubeVideoPushes(),
      publishNewYoutubeVideoNewsletters(),
      sendReaderDailyEngagementIfDue(),
      renewYoutubePubSubSubscription(),
      drainNewsletterQueue(),
      // Une seule notification par nouvelle APK Rédaction (journal Strapi `apk-push-log`).
      announceRedactionApkUpdateIfNeeded(),
    ]);
    return NextResponse.json({
      ok: true,
      ...articles,
      youtube,
      newsletterVideos,
      engagement,
      youtubeHub,
      apkPush,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cron failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
