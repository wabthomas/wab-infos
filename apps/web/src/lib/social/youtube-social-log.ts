import { strapiAdminFetch } from '@/lib/push/strapi-admin';

interface YoutubeLogRow {
  documentId?: string;
  youtubeId: string;
}

export type SocialPlatform = 'facebook' | 'x' | 'whatsapp';

function logKey(platform: SocialPlatform, youtubeId: string): string {
  const prefix = platform === 'facebook' ? 'fb' : platform === 'x' ? 'x' : 'wa';
  return `${prefix}:${youtubeId}`;
}

/** Réserve atomiquement une clé de log social dans Strapi (anti-doublon). */
export async function claimSocialLogKey(key: string, title: string): Promise<string | null> {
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
    console.error('[social/log] claim failed', key, error);
    return null;
  }
}

/** Réserve la publication sociale d’une vidéo YouTube (déduplication fb: / x: / wa:). */
export async function claimYoutubeSocialSend(
  platform: SocialPlatform,
  youtubeId: string,
  title: string
): Promise<string | null> {
  return claimSocialLogKey(logKey(platform, youtubeId), title);
}

/** Réserve la publication Chaîne WhatsApp d’un article (déduplication wa-art:). */
export async function claimArticleWhatsAppSend(
  documentId: string,
  title: string
): Promise<string | null> {
  return claimSocialLogKey(`wa-art:${documentId}`, title);
}

export async function releaseYoutubeSocialClaim(documentId: string): Promise<void> {
  if (!documentId || documentId === 'claimed') return;
  try {
    await strapiAdminFetch(`/youtube-push-logs/${documentId}`, undefined, { method: 'DELETE' });
  } catch (error) {
    console.error('[social/youtube] release failed', documentId, error);
  }
}
