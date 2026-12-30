import { getVideoPagePath, siteConfig } from '@/config/site';
import { isRecentPublication } from '@/lib/article-publish';
import {
  buildWhatsAppYoutubeMessage,
  buildYoutubeClipFacebookComment,
  buildYoutubeClipFacebookDescription,
  buildYoutubeFacebookMessage,
  buildYoutubeXMessage,
} from '@/lib/social/build-post';
import {
  isFacebookConfigured,
  isWhatsAppConfigured,
  isXConfigured,
  socialConfig,
} from '@/lib/social/config';
import {
  commentOnFacebookObject,
  postToFacebook,
  postVideoToFacebook,
  waitForFacebookVideoReady,
  type FacebookCommentResult,
} from '@/lib/social/facebook';
import { postToWhatsAppChannel } from '@/lib/social/whatsapp';
import { postToX } from '@/lib/social/x';
import {
  createYoutubeVerticalClip,
  isYoutubeClipperAvailable,
} from '@/lib/social/youtube-clipper';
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
  facebook?: {
    ok: boolean;
    mode?: 'video_clip' | 'link';
    videoId?: string;
    postId?: string;
    commentId?: string;
    clipFallbackReason?: string;
    error?: string;
    skipped?: boolean;
    reason?: string;
  };
  x?: { ok: boolean; tweetId?: string; error?: string; skipped?: boolean; reason?: string };
  whatsapp?: {
    ok: boolean;
    messageId?: string;
    mode?: 'image' | 'text';
    error?: string;
    skipped?: boolean;
    reason?: string;
  };
}

export interface PublishYoutubeVideosSocialResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  processed?: YoutubeVideoSocialEntry[];
}

let inFlightYoutubeSocial = false;

export async function publishNewYoutubeVideoSocials(options?: {
  targetVideoId?: string;
  force?: boolean;
}): Promise<PublishYoutubeVideosSocialResult> {
  if (inFlightYoutubeSocial) {
    return { ok: true, skipped: true, reason: 'already_in_flight' };
  }

  inFlightYoutubeSocial = true;
  try {
    return await publishNewYoutubeVideoSocialsInner(options);
  } finally {
    inFlightYoutubeSocial = false;
  }
}

async function publishNewYoutubeVideoSocialsInner(options?: {
  targetVideoId?: string;
  force?: boolean;
}): Promise<PublishYoutubeVideosSocialResult> {
  const force = options?.force === true;
  if (!force && (!socialConfig.enabled || !socialConfig.sendOnPublish || !socialConfig.sendOnYoutube)) {
    return { ok: true, skipped: true, reason: 'social_disabled' };
  }

  if (!isFacebookConfigured() && !isXConfigured() && !isWhatsAppConfigured()) {
    return { ok: false, skipped: true, reason: 'social_not_configured' };
  }

  const channelId = siteConfig.youtubeChannelId;
  if (!channelId) {
    return { ok: true, skipped: true, reason: 'no_youtube_channel' };
  }

  const targetId = options?.targetVideoId?.trim();
  const recent = await getChannelRecentVideosFresh(channelId, targetId ? 15 : 6);
  const processed: YoutubeVideoSocialEntry[] = [];
  const clipperReady = isFacebookConfigured() ? await isYoutubeClipperAvailable() : false;
  let encodedInRun = 0;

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

    // En mode cron automatique, traiter au max 1 vidéo à la fois pour préserver le CPU serveur.
    if (!targetId && encodedInRun >= 1) {
      break;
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
        encodedInRun += 1;
        let clipFallbackReason: string | undefined;

        if (clipperReady && socialConfig.youtubeClip.enabled) {
          const clip = await createYoutubeVerticalClip(video.videoId);
          if (clip.ok) {
            try {
              const upload = await postVideoToFacebook({
                filePath: clip.filePath,
                title: displayTitle,
                description: buildYoutubeClipFacebookDescription(
                  displayTitle,
                  videoUrl,
                  video.description
                ),
              });
              if (upload.ok) {
                const commentMessage = buildYoutubeClipFacebookComment(videoUrl);
                let comment: FacebookCommentResult = { ok: false };
                if (upload.videoId) {
                  await waitForFacebookVideoReady(upload.videoId, 90_000);
                  comment = await commentOnFacebookObject(upload.videoId, commentMessage);
                  if (!comment.ok) {
                    await new Promise((resolve) => setTimeout(resolve, 5_000));
                    comment = await commentOnFacebookObject(
                      upload.postId || upload.videoId,
                      commentMessage
                    );
                  }
                } else if (upload.postId) {
                  comment = await commentOnFacebookObject(upload.postId, commentMessage);
                }
                entry.facebook = {
                  ok: true,
                  mode: 'video_clip',
                  videoId: upload.videoId,
                  postId: upload.postId,
                  ...(comment.commentId ? { commentId: comment.commentId } : {}),
                };
              } else {
                clipFallbackReason = upload.error || 'facebook_video_upload_failed';
              }
            } finally {
              await clip.cleanup();
            }
          } else {
            clipFallbackReason = clip.error;
          }
        }

        if (!entry.facebook) {
          const fbMessage = buildYoutubeFacebookMessage(displayTitle, video.description);
          const fb = await postToFacebook(fbMessage, videoUrl);
          if (fb.ok) {
            entry.facebook = {
              ok: true,
              mode: 'link',
              postId: fb.postId,
              ...(clipFallbackReason ? { clipFallbackReason } : {}),
            };
          } else {
            if (claimId) await releaseYoutubeSocialClaim(claimId);
            entry.facebook = {
              ok: false,
              error: clipFallbackReason ? `${clipFallbackReason}; ${fb.error}` : fb.error,
            };
          }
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

    if (isWhatsAppConfigured()) {
      const claimId = force
        ? null
        : await claimYoutubeSocialSend('whatsapp', video.videoId, displayTitle);
      if (!force && !claimId) {
        entry.whatsapp = { ok: true, skipped: true, reason: 'already_posted' };
      } else {
        const waCaption = buildWhatsAppYoutubeMessage(
          displayTitle,
          videoUrl,
          video.description
        );
        const wa = await postToWhatsAppChannel({
          caption: waCaption,
          imageUrl: `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
        });
        if (wa.ok) {
          entry.whatsapp = { ok: true, messageId: wa.messageId, mode: wa.mode };
        } else {
          if (claimId) await releaseYoutubeSocialClaim(claimId);
          entry.whatsapp = { ok: false, error: wa.error };
        }
      }
    } else {
      entry.whatsapp = { ok: true, skipped: true, reason: 'whatsapp_not_configured' };
    }

    processed.push(entry);
  }

  const anyFailed = processed.some(
    (row) =>
      (row.facebook && !row.facebook.ok) ||
      (row.x && !row.x.ok) ||
      (row.whatsapp && !row.whatsapp.ok)
  );
  return { ok: !anyFailed, processed };
}
