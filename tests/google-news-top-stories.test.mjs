import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');

test('sitemaps Google News et index : force-dynamic + images OG absolues + titres complets', async () => {
  const [newsRoute, indexRoute] = await Promise.all([
    read('apps/web/src/app/sitemap-news.xml/route.ts'),
    read('apps/web/src/app/sitemap.xml/route.ts'),
  ]);

  assert.match(newsRoute, /export const dynamic = 'force-dynamic';/);
  assert.doesNotMatch(newsRoute, /phase-production-build/);
  assert.match(newsRoute, /resolveArticleOgImage\(article\)\.url/);
  assert.match(newsRoute, /const newsTitle = \(article\.title \|\| article\.seoTitle \|\| ''\)\.trim\(\)/);
  assert.match(newsRoute, /<image:image>/);
  assert.match(newsRoute, /max-age=60, s-maxage=60/);

  assert.match(indexRoute, /export const dynamic = 'force-dynamic';/);
});

test('WebSub (PubSubHubbub) : hub déclaré dans feed.xml et notifié à la publication et indexation', async () => {
  const [websub, feedRoute, publishIndexing, indexnowRoute] = await Promise.all([
    read('apps/web/src/lib/seo/websub.ts'),
    read('apps/web/src/app/feed.xml/route.ts'),
    read('apps/web/src/lib/seo/publish-indexing.ts'),
    read('apps/web/src/app/api/seo/indexnow/route.ts'),
  ]);

  assert.match(websub, /https:\/\/pubsubhubbub\.appspot\.com\//);
  assert.match(websub, /hub\.mode/);
  assert.match(websub, /hub\.url/);
  assert.match(feedRoute, /export const dynamic = 'force-dynamic';/);
  assert.match(feedRoute, /<atom:link rel="hub" href="https:\/\/pubsubhubbub\.appspot\.com\/"\/>/);
  assert.match(publishIndexing, /notifyWebSubHubs/);
  assert.match(indexnowRoute, /notifyWebSubHubs/);
});

test('images OG/JSON-LD haute résolution : média original avant format large (1000 px)', async () => {
  const ogImageUrl = await read('apps/web/src/lib/og-image-url.ts');
  const originalPos = ogImageUrl.indexOf('{ url: media.url, rank: baseRank }');
  const largePos = ogImageUrl.indexOf('{ url: media.formats?.large?.url, rank: baseRank + 1');
  assert.ok(originalPos !== -1 && largePos !== -1 && originalPos < largePos);
});

test('JSON-LD E-E-A-T & anti-troncature mid-word sur seo.ts et site.ts', async () => {
  const [seo, site] = await Promise.all([
    read('apps/web/src/lib/seo.ts'),
    read('apps/web/src/config/site.ts'),
  ]);

  assert.match(site, /https:\/\/x\.com\/wabinfos/);
  assert.match(site, /https:\/\/tiktok\.com\/@wabinfostv/);
  assert.match(site, /whatsapp\.com\/channel/);

  assert.match(seo, /publishingPrinciples:/);
  assert.match(seo, /correctionsPolicy:/);
  assert.match(seo, /actionableFeedbackPolicy:/);
  assert.match(seo, /masthead:/);
  assert.match(seo, /isMidWordTruncatedPrefix/);
  assert.match(seo, /resolveCleanArticleTitle/);
  assert.match(seo, /resolveCleanArticleDescription/);
  assert.match(seo, /isHouseDesk/);
  assert.match(seo, /'@type': 'NewsMediaOrganization'/);
});

test('rédacteur IA : aucune troncature brute .slice(0, 70) / .slice(0, 160) sur seoTitle et seoDescription', async () => {
  const [editorial, reformulate, research, chat] = await Promise.all([
    read('apps/redaction/src/lib/ai/editorial.ts'),
    read('apps/redaction/src/lib/ai/reformulate-import.ts'),
    read('apps/redaction/src/lib/ai/research-draft.ts'),
    read('apps/redaction/src/lib/ai/editor-chat.ts'),
  ]);

  assert.match(editorial, /export function truncateAtWordBoundary/);
  assert.match(reformulate, /truncateAtWordBoundary\(draft\.seoTitle, 70\)/);
  assert.match(reformulate, /truncateAtWordBoundary\(draft\.seoDescription, 160\)/);
  assert.doesNotMatch(reformulate, /draft\.seoTitle\.trim\(\)\.slice\(0, 70\)/);
  assert.doesNotMatch(reformulate, /draft\.seoDescription\.trim\(\)\.slice\(0, 160\)/);

  assert.match(research, /truncateAtWordBoundary\(draft\.seoTitle, 70\)/);
  assert.match(research, /truncateAtWordBoundary\(draft\.seoDescription, 160\)/);
  assert.doesNotMatch(research, /draft\.seoTitle\.trim\(\)\.slice\(0, 70\)/);

  assert.match(chat, /truncateAtWordBoundary\(row\.seoTitle, 70\)/);
  assert.match(chat, /truncateAtWordBoundary\(row\.seoDescription, 160\)/);
  assert.doesNotMatch(chat, /row\.seoTitle\.trim\(\)\.slice\(0, 70\)/);

  // Vérification comportementale exacte de l’algorithme anti-troncature
  const fnMatch = editorial.match(/export function truncateAtWordBoundary[\s\S]*?\n\}/);
  assert.ok(fnMatch);
  const fnBody = fnMatch[0].replace('export function truncateAtWordBoundary(text: string, maxLength: number): string', 'function truncateAtWordBoundary(text, maxLength)');
  const truncate = new Function(`${fnBody}; return truncateAtWordBoundary;`)();
  assert.equal(
    truncate('MONUSCO Djugu : plus de 3 200 civils protégés dans le territoire d’Ituri', 70),
    'MONUSCO Djugu : plus de 3 200 civils protégés dans le territoire',
  );
  assert.equal(truncate('RDC : titre court complet', 70), 'RDC : titre court complet');
});

test('sitemap vidéos : pagination YouTube playlistItems (100 vidéos récentes) + force-dynamic', async () => {
  const [yt, videoRoute, sitemapData] = await Promise.all([
    read('apps/web/src/lib/youtube-channel.ts'),
    read('apps/web/src/app/sitemap-videos.xml/route.ts'),
    read('apps/web/src/lib/sitemap-data.ts'),
  ]);

  assert.match(yt, /nextPageToken/);
  assert.match(yt, /pageToken/);
  assert.match(videoRoute, /export const dynamic = 'force-dynamic';/);
  assert.match(videoRoute, /getChannelLatestVideos\(channelId, 100/);
  assert.match(videoRoute, /\.slice\(0, 2048\)/);
  assert.match(sitemapData, /getChannelLatestVideos\(channelId, 100/);
});
