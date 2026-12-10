import 'server-only';

export interface LinkPreview {
  url: string;
  domain: string;
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
}

const LINK = /\bhttps?:\/\/[^\s<>"']+/i;
const ALLOWED = /^https?:\/\//i;
const PRIVATE_HOST = /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|.*\.local$)/i;

/** Le premier lien du message, normalisé, ou null. */
export function firstLink(text: string): string | null {
  const match = text.match(LINK);
  if (!match) return null;
  try {
    const url = new URL(match[0].replace(/[.,;:!?)\]]+$/, ''));
    if (!ALLOWED.test(url.href)) return null;
    return url.href.slice(0, 2048);
  } catch { return null; }
}

function decode(value: string): string {
  return value
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#x27;/gi, "'")
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function meta(html: string, key: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, 'i'),
  ];
  for (const pattern of patterns) {
    const found = html.match(pattern);
    if (found?.[1]?.trim()) return decode(found[1]).slice(0, 300);
  }
  return null;
}

/**
 * Aperçu d'un lien partagé, façon WhatsApp : domaine, titre, description et
 * image Open Graph. La requête reste bornée (3 s, 512 Ko) et les adresses
 * privées ne sont jamais interrogées.
 */
export async function linkPreview(text: string): Promise<LinkPreview | null> {
  const url = firstLink(text);
  if (!url) return null;
  const parsed = new URL(url);
  const base: LinkPreview = {
    url,
    domain: parsed.hostname.replace(/^www\./i, ''),
    title: null,
    description: null,
    image: null,
    siteName: null,
  };
  if (PRIVATE_HOST.test(parsed.hostname) || !(parsed.protocol === 'http:' || parsed.protocol === 'https:')) return base;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'WAB-Infos/1.0 (+apercu de lien)', Accept: 'text/html,application/xhtml+xml' },
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return base;
    const html = (await response.text()).slice(0, 512 * 1024);
    const image = meta(html, 'og:image') ?? meta(html, 'twitter:image');
    const resolved = image && ALLOWED.test(image) ? image.slice(0, 1024) : null;
    const title = meta(html, 'og:title') ?? decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? '') ?? null;
    return {
      ...base,
      title: title && title.length > 0 ? title : null,
      description: meta(html, 'og:description') ?? meta(html, 'description'),
      image: resolved,
      siteName: meta(html, 'og:site_name'),
    };
  } catch {
    return base;
  } finally {
    clearTimeout(timer);
  }
}
