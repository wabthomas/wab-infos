import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('internal site callers use loopback-capable fetchSiteInternal helper', () => {
  const helper = read('apps/redaction/src/lib/redaction/site-internal-fetch.ts');
  assert.match(helper, /SITE_INTERNAL_URL/);
  assert.match(helper, /127\.0\.0\.1/);
  assert.match(helper, /shouldRetryOnLoopback/);

  for (const file of [
    'apps/redaction/src/lib/redaction/trigger-site-revalidation.ts',
    'apps/redaction/src/lib/redaction/trigger-reader-push.ts',
    'apps/redaction/src/app/api/redaction/seo/index/route.ts',
    'apps/redaction/src/lib/seo/site-seo-client.ts',
  ]) {
    const src = read(file);
    assert.match(src, /fetchSiteInternal/, `${file} must use fetchSiteInternal`);
  }
});

test('NewsArticle JSON-LD headline uses seoTitle/title and clamps to 110 chars', () => {
  const seo = read('apps/web/src/lib/seo.ts');
  assert.match(seo, /article\.seoTitle \|\| article\.title/);
  assert.match(seo, /rawHeadline\.length > 110/);
  assert.doesNotMatch(seo, /headline:\s*seoMeta\.breadcrumbTitle/);
});

test('breadcrumbs and structured data align across article, category, tag, and author pages', () => {
  const articlePage = read('apps/web/src/app/[category]/[slug]/page.tsx');
  assert.match(articlePage, /import\s+\{\s*Breadcrumbs\s*\}\s+from\s+'@\/components\/ui\/breadcrumbs'/);
  assert.match(articlePage, /<Breadcrumbs/);

  const categoryPage = read('apps/web/src/app/[category]/page.tsx');
  assert.match(categoryPage, /generateBreadcrumbJsonLd/);
  assert.match(categoryPage, /'@type':\s*'CollectionPage'/);
  assert.match(categoryPage, /<Breadcrumbs/);

  const tagPage = read('apps/web/src/app/tag/[slug]/page.tsx');
  assert.match(tagPage, /generateBreadcrumbJsonLd/);
  assert.match(tagPage, /<Breadcrumbs/);

  const authorPage = read('apps/web/src/app/auteur/[slug]/page.tsx');
  assert.match(authorPage, /generateBreadcrumbJsonLd/);
  assert.match(authorPage, /<Breadcrumbs/);
});

test('Google News sitemap supports image extension, ISO date, and live publication name', () => {
  const newsRoute = read('apps/web/src/app/sitemap-news.xml/route.ts');
  assert.match(newsRoute, /xmlns:image="http:\/\/www\.google\.com\/schemas\/sitemap-image\/1\.1"/);
  assert.match(newsRoute, /<image:image>/);
  assert.match(newsRoute, /getSiteSettings/);
  assert.match(newsRoute, /toIsoPublicationDate/);

  const strapi = read('apps/web/src/lib/strapi.ts');
  assert.match(strapi, /populate:\s*\{\s*category:\s*true,\s*tags:\s*true,\s*featuredImage:\s*true\s*\}/);
});

test('competition monitor supports Google News RSS fallbacks and clean French press filtering', () => {
  const comp = read('apps/web/src/lib/seo/competition.ts');
  assert.match(comp, /news\.google\.com\/rss\/search\?q=site:7sur7\.cd/);
  assert.match(comp, /news\.google\.com\/rss\/search\?q=site:opinion-info\.cd/);
  assert.match(comp, /politico-cd/);
  assert.match(comp, /cleanCompetitorHeadline/);
  assert.match(comp, /'deux'/);
  assert.match(comp, /'annoncent'/);
});

test('analytics CSP allows regional GA4 domains and desktop LCP images eager-load cleanly', () => {
  const nextConfig = read('apps/web/next.config.ts');
  assert.match(nextConfig, /https:\/\/\*\.google-analytics\.com/);
  assert.match(nextConfig, /https:\/\/\*\.analytics\.google\.com/);

  const articleHero = read('apps/web/src/components/articles/article-hero.tsx');
  assert.match(articleHero, /loading="eager"/);
  assert.match(articleHero, /fetchPriority="high"/);

  const articleCard = read('apps/web/src/components/articles/article-card.tsx');
  assert.match(articleCard, /loading=\{priority \? 'eager' : undefined\}/);
  assert.match(articleCard, /fetchPriority=\{priority \? 'high' : undefined\}/);
});
