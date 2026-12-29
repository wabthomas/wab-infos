import { getVideoPagePath } from '@/config/site';
import { siteConfig } from '@/config/site';
import { isRecentPublication } from '@/lib/article-publish';
import { buildYoutubeFacebookMessage, buildYoutubeXMessage } from '@/lib/social/build-post';
import { isFacebookConfigured, isXConfigured, socialConfig } from '@/lib/social/config';
import { postToFacebook } from '@/lib/social/facebook';
import { postToX } from '@/lib/social/x';
import {
  claimYoutubeSocialSend,
  releaseYoutubeSocialClaim,
} from '@/lib/social/youtube-social-log';
import { formatDisplayTitle, getChannelRecentVideosFresh } from '@/lib/youtube-channel';

export interface YoutubeVideoSocialEntry {
  youtubeId: string;
  title: string;
  skipped?: boolean;
  reason?: string;
  facebook?: { ok: boolean; postId?: string; error?: string; skipped?: boolean; reason?: string };
  x?: { ok: boolean; tweetId?: string; error?: string; skipped?: boolean; reason?: string };
}

export interface PublishYoutubeVideosSocialResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  processed?: YoutubeVideoSocialEntry[];
}

export async function publishNewYoutubeVideoSocials(options?: {
  targetVideoId?: string;
  force?: boolean;
}): Promise<PublishYoutubeVideosSocialResult> {
  const force = options?.force === true;
  if (!force && (!socialConfig.enabled || !socialConfig.sendOnPublish || !socialConfig.sendOnYoutube)) {
    return { ok: true, skipped: true, reason: 'social_disabled' };
  }

  if (!isFacebookConfigured() && !isXConfigured()) {
    return { ok: false, skipped: true, reason: 'social_not_configured' };
  }

  const channelId = siteConfig.youtubeChannelId;
  if (!channelId) {
    return { ok: true, skipped: true, reason: 'no_youtube_channel' };
  }

  const targetId = options?.targetVideoId?.trim();
  const recent = await getChannelRecentVideosFresh(channelId, targetId ? 15 : 6);
  const processed: YoutubeVideoSocialEntry[] = [];

  for (const video of recent) {
    if (targetId && video.videoId !== targetId) continue;
    const displayTitle = formatDisplayTitle(video.title);

    if (!force && !targetId && !isRecentPublication(video.publishedAt)) {
      processed.push({
        youtubeId: video.videoId,
        title: displayTitle,
        skipped: true,
        reason: 'too_old',
      });
      continue;
    }

    const videoUrl = `${socialConfig.siteUrl}${getVideoPagePath(video.videoId)}`;
    const entry: YoutubeVideoSocialEntry = {
      youtubeId: video.videoId,
      title: displayTitle,
    };

    if (isFacebookConfigured()) {
      const claimId = force ? null : await claimYoutubeSocialSend('facebook', video.videoId, displayTitle);
      if (!force && !claimId) {
        entry.facebook = { ok: true, skipped: true, reason: 'already_posted' };
      } else {
        const fbMessage = buildYoutubeFacebookMessage(displayTitle, video.description);
        const fb = await postToFacebook(fbMessage, videoUrl);
        if (fb.ok) {
          entry.facebook = { ok: true, postId: fb.postId };
        } else {
          if (claimId) await releaseYoutubeSocialClaim(claimId);
          entry.facebook = { ok: false, error: fb.error };
        }
      }
    } else {
      entry.facebook = { ok: true, skipped: true, reason: 'facebook_not_configured' };
    }

    if (isXConfigured()) {
      const claimId = force ? null : await claimYoutubeSocialSend('x', video.videoId, displayTitle);
      if (!force && !claimId) {
        entry.x = { ok: true, skipped: true, reason: 'already_posted' };
      } else {
        const tweet = buildYoutubeXMessage(displayTitle, videoUrl);
        const x = await postToX(tweet);
        if (x.ok) {
          entry.x = { ok: true, tweetId: x.tweetId };
        } else {
          if (claimId) await releaseYoutubeSocialClaim(claimId);
          entry.x = { ok: false, error: x.error };
        }
      }
    } else {
      entry.x = { ok: true, skipped: true, reason: 'x_not_configured' };
    }

    processed.push(entry);
  }

  const anyFailed = processed.some(
    (row) => (row.facebook && !row.facebook.ok) || (row.x && !row.x.ok)
  );
  return { ok: !anyFailed, processed };
}
