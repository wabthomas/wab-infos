import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { socialConfig } from '@/lib/social/config';

export interface FacebookPostResult {
  ok: boolean;
  postId?: string;
  error?: string;
}

export interface FacebookVideoUploadResult {
  ok: boolean;
  videoId?: string;
  postId?: string;
  error?: string;
}

export interface FacebookCommentResult {
  ok: boolean;
  commentId?: string;
  error?: string;
}

export interface FacebookCredentialsCheck {
  ok: boolean;
  configured: boolean;
  pageId?: string;
  pageName?: string;
  error?: string;
}

interface FacebookGraphError {
  message?: string;
  code?: number;
  error_subcode?: number;
}

function formatFacebookError(error: FacebookGraphError | undefined, status: number): string {
  if (!error?.message) return `facebook_http_${status}`;
  const codes = [error.code, error.error_subcode].filter((v) => v !== undefined);
  return codes.length ? `${error.message} (code ${codes.join('/')})` : error.message;
}

/** Publie un lien sur la page Facebook (aperçu via og:* du site, pas de params picture/name). */
export async function postToFacebook(message: string, link: string): Promise<FacebookPostResult> {
  const { pageId, accessToken } = socialConfig.facebook;
  if (!pageId || !accessToken) {
    return { ok: false, error: 'facebook_not_configured' };
  }

  const body = new URLSearchParams({
    message,
    link,
    access_token: accessToken,
  });

  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${pageId}/feed`, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(12_000),
    });

    const data = (await res.json()) as { id?: string; error?: FacebookGraphError };

    if (!res.ok) {
      return { ok: false, error: formatFacebookError(data.error, res.status) };
    }

    return { ok: true, postId: data.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'facebook_request_failed',
    };
  }
}

/** Vérifie la validité du token de page Facebook (sans publier). */
export async function verifyFacebookCredentials(): Promise<FacebookCredentialsCheck> {
  const { pageId, accessToken } = socialConfig.facebook;
  if (!pageId || !accessToken) {
    return { ok: false, configured: false, error: 'facebook_not_configured' };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=id,name&access_token=${encodeURIComponent(accessToken)}`,
      { cache: 'no-store', signal: AbortSignal.timeout(8_000) }
    );
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      name?: string;
      error?: FacebookGraphError;
    };
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        pageId,
        error: formatFacebookError(data.error, res.status),
      };
    }
    return {
      ok: true,
      configured: true,
      pageId: data.id ?? pageId,
      pageName: data.name,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      pageId,
      error: err instanceof Error ? err.message : 'facebook_request_failed',
    };
  }
}

/** Publie une vidéo MP4 native (Reels/Vidéos) sur la page Facebook via Graph Video API. */
export async function postVideoToFacebook(options: {
  filePath: string;
  title: string;
  description: string;
}): Promise<FacebookVideoUploadResult> {
  const { pageId, accessToken } = socialConfig.facebook;
  if (!pageId || !accessToken) {
    return { ok: false, error: 'facebook_not_configured' };
  }

  try {
    const buffer = await readFile(options.filePath);
    const form = new FormData();
    form.set(
      'source',
      new Blob([buffer], { type: 'video/mp4' }),
      path.basename(options.filePath) || 'clip.mp4'
    );
    form.set('title', options.title.trim().slice(0, 255));
    form.set('description', options.description.trim());
    form.set('access_token', accessToken);

    const res = await fetch(`https://graph-video.facebook.com/v21.0/${pageId}/videos`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(180_000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      post_id?: string;
      error?: FacebookGraphError;
    };

    if (!res.ok || !data.id) {
      return { ok: false, error: formatFacebookError(data.error, res.status) };
    }

    return {
      ok: true,
      videoId: data.id,
      postId: data.post_id,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'facebook_video_upload_failed',
    };
  }
}

/** Ajoute un commentaire sur une publication ou vidéo Facebook (ex. lien vers l’intégralité). */
export async function commentOnFacebookObject(
  objectId: string,
  message: string
): Promise<FacebookCommentResult> {
  const { accessToken } = socialConfig.facebook;
  if (!accessToken || !objectId.trim()) {
    return { ok: false, error: 'facebook_not_configured' };
  }

  try {
    const body = new URLSearchParams({
      message: message.trim(),
      access_token: accessToken,
    });
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(objectId.trim())}/comments`,
      {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(12_000),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      error?: FacebookGraphError;
    };
    if (!res.ok) {
      return { ok: false, error: formatFacebookError(data.error, res.status) };
    }
    return { ok: true, commentId: data.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'facebook_comment_failed',
    };
  }
}

/** Attend que Meta termine le traitement du Reel/vidéo avant de poster le 1er commentaire. */
export async function waitForFacebookVideoReady(
  videoId: string,
  maxWaitMs = 90_000
): Promise<boolean> {
  const { accessToken } = socialConfig.facebook;
  if (!accessToken || !videoId.trim()) return false;

  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(videoId.trim())}?fields=status&access_token=${encodeURIComponent(accessToken)}`,
        { cache: 'no-store', signal: AbortSignal.timeout(8_000) }
      );
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          status?: {
            video_status?: string;
            publishing_phase?: { status?: string };
          };
        };
        if (
          data.status?.video_status === 'ready' ||
          data.status?.publishing_phase?.status === 'complete'
        ) {
          return true;
        }
        if (data.status?.video_status === 'error') {
          return false;
        }
      }
    } catch {
      // retry until deadline
    }

    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await new Promise((resolve) => setTimeout(resolve, Math.min(5_000, remaining)));
  }

  return false;
}
