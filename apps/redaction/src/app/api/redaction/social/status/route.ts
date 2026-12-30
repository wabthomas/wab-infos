import { NextResponse } from 'next/server';
import { ensureStrapiLoopback } from '@/lib/redaction/cms-loopback';
import { getStrapiUrl } from '@/lib/redaction/config';
import { requireEditorialUser } from '@/lib/redaction/editorial-access';
import { fetchSiteInternal } from '@/lib/redaction/site-internal-fetch';
import {
  RedactionAuthError,
  isRedactionSuperAdmin,
} from '@/lib/redaction/strapi-editor';

export const dynamic = 'force-dynamic';

interface YoutubeRssVideo {
  videoId: string;
  title: string;
  publishedAt: string;
  thumbnailUrl: string;
  youtubeUrl: string;
  facebookPostedAt: string | null;
  whatsappPostedAt: string | null;
}

function decodeXml(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"');
}

function parseYoutubeFeed(xml: string, limit = 8): Omit<YoutubeRssVideo, 'facebookPostedAt' | 'whatsappPostedAt'>[] {
  const entries = xml.split('<entry>').slice(1);
  const videos: Omit<YoutubeRssVideo, 'facebookPostedAt' | 'whatsappPostedAt'>[] = [];

  for (const entry of entries.slice(0, limit)) {
    const videoId = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim();
    const rawTitle = entry.match(/<title>([^<]+)<\/title>/)?.[1];
    const publishedAt = entry.match(/<published>([^<]+)<\/published>/)?.[1]?.trim();
    if (!videoId || !rawTitle || !publishedAt) continue;

    videos.push({
      videoId,
      title: decodeXml(rawTitle).trim(),
      publishedAt,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
    });
  }

  return videos;
}

export async function GET() {
  try {
    const user = await requireEditorialUser();
    if (!user) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }
    if (!isRedactionSuperAdmin(user)) {
      return NextResponse.json(
        { error: 'Action réservée au super administrateur.' },
        { status: 403 }
      );
    }

    ensureStrapiLoopback();
    const strapiUrl = getStrapiUrl();
    const strapiToken = process.env.STRAPI_API_TOKEN?.trim() || '';
    const socialSecret =
      process.env.SOCIAL_SECRET?.trim() || process.env.REVALIDATION_SECRET?.trim() || '';
    const revalidationSecret = process.env.REVALIDATION_SECRET?.trim() || '';
    const channelId =
      process.env.NEXT_PUBLIC_YOUTUBE_CHANNEL_ID?.trim() || 'UCjAepna3JBGPfzUBJRoKbCw';

    const healthPromise = socialSecret
      ? fetchSiteInternal('/api/social/health', {
          headers: {
            'x-social-secret': socialSecret,
            ...(revalidationSecret ? { 'x-revalidation-secret': revalidationSecret } : {}),
          },
          timeoutMs: 12_000,
        })
          .then(async (res) => {
            const text = await res.text();
            try {
              return res.ok ? JSON.parse(text) : { ok: false, error: `HTTP ${res.status}` };
            } catch {
              return { ok: false, error: `HTTP ${res.status}` };
            }
          })
          .catch((err) => ({
            ok: false,
            error: err instanceof Error ? err.message : 'health_unreachable',
          }))
      : Promise.resolve({ ok: false, error: 'REVALIDATION_SECRET manquant dans apps/redaction' });

    const rssPromise = fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
      { cache: 'no-store', signal: AbortSignal.timeout(10_000) }
    )
      .then(async (res) => (res.ok ? parseYoutubeFeed(await res.text(), 8) : []))
      .catch(() => []);

    const logsPromise = strapiToken
      ? fetch(
          `${strapiUrl}/api/youtube-push-logs?sort=sentAt:desc&pagination[pageSize]=100`,
          {
            headers: { Authorization: `Bearer ${strapiToken}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(10_000),
          }
        )
          .then(async (res) => {
            if (!res.ok) return [];
            const data = (await res.json()) as {
              data?: { youtubeId?: string; sentAt?: string }[];
            };
            return data.data ?? [];
          })
          .catch(() => [])
      : Promise.resolve([]);

    const articlesPromise = strapiToken
      ? fetch(
          `${strapiUrl}/api/articles?status=published&sort=publishedAt:desc&pagination[pageSize]=8&fields[0]=documentId&fields[1]=title&fields[2]=slug&fields[3]=publishedAt&fields[4]=facebookPostedAt&fields[5]=xPostedAt`,
          {
            headers: { Authorization: `Bearer ${strapiToken}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(10_000),
          }
        )
          .then(async (res) => {
            if (!res.ok) return [];
            const data = (await res.json()) as {
              data?: {
                documentId: string;
                title: string;
                slug: string;
                publishedAt?: string | null;
                facebookPostedAt?: string | null;
                xPostedAt?: string | null;
              }[];
            };
            return data.data ?? [];
          })
          .catch(() => [])
      : Promise.resolve([]);

    const [health, rssVideos, logs, rawArticles] = await Promise.all([
      healthPromise,
      rssPromise,
      logsPromise,
      articlesPromise,
    ]);

    const fbVideoMap = new Map<string, string>();
    const waVideoMap = new Map<string, string>();
    const waArticleMap = new Map<string, string>();

    for (const row of logs) {
      const key = row.youtubeId || '';
      const sentAt = row.sentAt || '';
      if (!key || !sentAt) continue;
      if (key.startsWith('fb:')) {
        fbVideoMap.set(key.slice(3), sentAt);
      } else if (key.startsWith('wa:')) {
        waVideoMap.set(key.slice(3), sentAt);
      } else if (key.startsWith('wa-art:')) {
        waArticleMap.set(key.slice(7), sentAt);
      }
    }

    const videos: YoutubeRssVideo[] = rssVideos.map((video) => ({
      ...video,
      facebookPostedAt: fbVideoMap.get(video.videoId) ?? null,
      whatsappPostedAt: waVideoMap.get(video.videoId) ?? null,
    }));

    const articles = rawArticles.map((article) => ({
      documentId: article.documentId,
      title: article.title,
      slug: article.slug,
      publishedAt: article.publishedAt ?? null,
      facebookPostedAt: article.facebookPostedAt ?? null,
      xPostedAt: article.xPostedAt ?? null,
      whatsappPostedAt: waArticleMap.get(article.documentId) ?? null,
    }));

    return NextResponse.json({ health, videos, articles });
  } catch (err) {
    if (err instanceof RedactionAuthError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    const message = err instanceof Error ? err.message : 'Erreur serveur';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
