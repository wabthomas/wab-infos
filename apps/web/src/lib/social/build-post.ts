/** Sur X, toute URL est comptée comme 23 caractères (raccourcisseur t.co). */
const X_TCO_URL_LENGTH = 23;

function truncateAtWordBoundary(text: string, maxLength: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length <= maxLength) return clean;
  const slice = clean.slice(0, maxLength + 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLength * 0.5) ? slice.slice(0, lastSpace) : clean.slice(0, maxLength);
  return cut.replace(/[\s:;,\-–—/]+$/g, '').trim();
}

function cleanYoutubeDescriptionForSocial(description?: string): string {
  if (!description?.trim()) return '';
  const boilerplateMarkers = [
    /wab-infos tv\s*\(@wabinfostv\)\s*est votre m[ée]dia/i,
    /s['’]abonner\s*:\s*https?:\/\//i,
    /notre devise\s*:/i,
    /contact\s*&\s*partenariat/i,
    /restez connect[ée]s avec nous/i,
    /rejoignez la grande communaut[ée]/i,
  ];
  const lines = description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !line.startsWith('#') && !/^https?:\/\//i.test(line))
    .filter((line) => !boilerplateMarkers.some((pattern) => pattern.test(line)));

  const merged = lines.join(' ').replace(/\s+/g, ' ').trim();
  return merged.length >= 30 ? truncateAtWordBoundary(merged, 320) : '';
}

/** Corps du post Facebook — sans URL (le lien est passé séparément pour l’aperçu). */
export function buildFacebookMessage(title: string, excerpt: string): string {
  const excerptShort = truncateAtWordBoundary(excerpt, 400);
  const parts = [title.trim()];
  if (excerptShort) parts.push(excerptShort);
  return parts.join('\n\n');
}

/** Tweet ≤ 280 caractères : titre + URL (aperçu Open Graph sur X). */
export function buildXMessage(title: string, articleUrl: string, maxLength = 280): string {
  const titleTrimmed = title.trim();
  const reserved = 2 + Math.max(X_TCO_URL_LENGTH, Math.min(articleUrl.length, X_TCO_URL_LENGTH));

  if (titleTrimmed.length + reserved <= maxLength) {
    return `${titleTrimmed}\n\n${articleUrl}`;
  }

  const available = Math.max(20, maxLength - reserved - 1);
  const shortTitle = truncateAtWordBoundary(titleTrimmed, available);
  return `${shortTitle}…\n\n${articleUrl}`;
}

/** Post Facebook pour une nouvelle vidéo YouTube Wab-infos TV. */
export function buildYoutubeFacebookMessage(title: string, description?: string): string {
  const heading = `📺 Wab-infos TV — ${title.trim()}`;
  const cleanDesc = cleanYoutubeDescriptionForSocial(description);
  return cleanDesc ? `${heading}\n\n${cleanDesc}` : heading;
}

/** Légende Facebook pour un extrait vidéo natif (Reels/Vidéos) avec renvoi vers l’intégralité. */
export function buildYoutubeClipFacebookDescription(
  title: string,
  videoUrl: string,
  description?: string
): string {
  const heading = `📺 Wab-infos TV — ${title.trim()}`;
  const cleanDesc = cleanYoutubeDescriptionForSocial(description);
  const cta = `👉 Regardez la vidéo en intégralité sur Wab-infos TV : ${videoUrl}`;
  return cleanDesc ? `${heading}\n\n${cleanDesc}\n\n${cta}` : `${heading}\n\n${cta}`;
}

/** Premier commentaire Facebook automatique avec lien vers la vidéo complète. */
export function buildYoutubeClipFacebookComment(videoUrl: string): string {
  return `👉 Regardez la vidéo en intégralité ici : ${videoUrl}`;
}

/** Tweet ≤ 280 caractères pour une nouvelle vidéo YouTube Wab-infos TV. */
export function buildYoutubeXMessage(
  title: string,
  videoUrl: string,
  maxLength = 280
): string {
  const prefix = '📺 Wab-infos TV — ';
  const body = `${prefix}${title.trim()}`;
  return buildXMessage(body, videoUrl, maxLength);
}

/** Légende WhatsApp Chaîne pour un article (titre en gras + chapeau + lien). */
export function buildWhatsAppArticleMessage(
  title: string,
  excerpt: string,
  articleUrl: string
): string {
  const excerptShort = truncateAtWordBoundary(excerpt, 320);
  const parts = [`*${title.trim()}*`];
  if (excerptShort) parts.push(excerptShort);
  parts.push(`👉 Lire la suite : ${articleUrl}`);
  return parts.join('\n\n');
}

/** Légende WhatsApp Chaîne pour une nouvelle vidéo YouTube Wab-infos TV. */
export function buildWhatsAppYoutubeMessage(
  title: string,
  videoUrl: string,
  description?: string
): string {
  const heading = `📺 *Wab-infos TV — ${title.trim()}*`;
  const cleanDesc = truncateAtWordBoundary(cleanYoutubeDescriptionForSocial(description), 260);
  const cta = `👉 Regarder la vidéo : ${videoUrl}`;
  return cleanDesc ? `${heading}\n\n${cleanDesc}\n\n${cta}` : `${heading}\n\n${cta}`;
}
