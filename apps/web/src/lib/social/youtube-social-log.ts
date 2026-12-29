import { strapiAdminFetch } from '@/lib/push/strapi-admin';

interface YoutubeLogRow {
  documentId?: string;
  youtubeId: string;
}

export type SocialPlatform = 'facebook' | 'x';

function logKey(platform: SocialPlatform, youtubeId: string): string {
  return `${platform === 'facebook' ? 'fb' : 'x'}:${youtubeId}`;
}

/** Réserve la publication sociale d’une vidéo YouTube (déduplication fb: / x:). */
export async function claimYoutubeSocialSend(
  platform: SocialPlatform,
  youtubeId: string,
  title: string
): Promise<string | null> {
  const key = logKey(platform, youtubeId);

  try {
    const existing = await strapiAdminFetch<{ data: YoutubeLogRow[] }>('/youtube-push-logs', {
      filters: { youtubeId: { $eq: key } },
      pagination: { pageSize: 1 },
    });
    if (existing.data[0]) return null;

    const created = await strapiAdminFetch<{ data: YoutubeLogRow }>('/youtube-push-logs', undefined, {
      method: 'POST',
      body: JSON.stringify({
        data: {
          youtubeId: key,
          title: title.slice(0, 300),
          sentAt: new Date().toISOString(),
        },
      }),
    });

    return created.data?.documentId || 'claimed';
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('400') || /unique/i.test(message)) return null;
    console.error(`[social/youtube:${platform}] claim failed`, youtubeId, error);
    return null;
  }
}

export async function releaseYoutubeSocialClaim(documentId: string): Promise<void> {
  if (!documentId || documentId === 'claimed') return;
  try {
    await strapiAdminFetch(`/youtube-push-logs/${documentId}`, undefined, { method: 'DELETE' });
  } catch (error) {
    console.error('[social/youtube] release failed', documentId, error);
  }
}
