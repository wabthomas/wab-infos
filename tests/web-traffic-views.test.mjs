import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  classifyTrafficSource,
  countryLabelFromIso,
  isAutomatedBot,
  kinshasaDayKey,
} from '../apps/cms/src/api/article/services/traffic-tracker.ts';

test('Classification précise des sources de trafic (Google, Facebook, WhatsApp, Android APK, Direct)', () => {
  assert.equal(classifyTrafficSource({ referrer: 'https://www.google.com/search?q=wab' }), 'Google Search');
  assert.equal(classifyTrafficSource({ referrer: 'https://news.google.com/articles/abc' }), 'Google News');
  assert.equal(classifyTrafficSource({ referrer: 'https://l.facebook.com/' }), 'Facebook');
  assert.equal(classifyTrafficSource({ query: '?fbclid=IwAR123', referrer: '' }), 'Facebook');
  assert.equal(classifyTrafficSource({ referrer: 'https://l.whatsapp.com/' }), 'WhatsApp');
  assert.equal(classifyTrafficSource({ utmSource: 'whatsapp' }), 'WhatsApp');
  assert.equal(classifyTrafficSource({ referrer: 'https://t.co/xyz' }), 'X / Twitter');
  assert.equal(classifyTrafficSource({ userAgent: 'Mozilla/5.0 WabInfosNative/1.3' }), 'App Android (WAB)');
  assert.equal(classifyTrafficSource({ utmMedium: 'email', utmSource: 'newsletter' }), 'Newsletter / E-mail');
  assert.equal(classifyTrafficSource({ referrer: 'https://wab-infos.com/actualite' }), 'Direct');
  assert.equal(classifyTrafficSource({ referrer: '' }), 'Direct');
  assert.equal(classifyTrafficSource({ referrer: 'https://radiookapi.net/actualite' }), 'radiookapi.net');
});

test('Conversion pays ISO, détection bots et date Kinshasa (UTC+1)', () => {
  assert.equal(countryLabelFromIso('CD'), 'RD Congo');
  assert.equal(countryLabelFromIso('fr'), 'France');
  assert.equal(countryLabelFromIso('XX'), 'Non déterminé');
  assert.equal(isAutomatedBot('Googlebot/2.1 (+http://www.google.com/bot.html)'), true);
  assert.equal(isAutomatedBot('Mozilla/5.0 (Linux; Android 14) Chrome/126.0'), false);
  // 23:30 UTC == 00:30 lendemain à Kinshasa (UTC+1)
  assert.equal(kinshasaDayKey(new Date('2026-12-25T23:30:00.000Z')), '2026-12-26');
});

test('Comptage vues : tracker unique découplé de showViewCounts, keepalive, sans GEO_ESTIMATE', async () => {
  const [articlePage, counter, tracker, analytics] = await Promise.all([
    readFile(new URL('../apps/web/src/app/[category]/[slug]/page.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../apps/web/src/components/articles/article-view-counter.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../apps/web/src/lib/track-client.ts', import.meta.url), 'utf8'),
    readFile(new URL('../apps/redaction/src/lib/redaction/admin-analytics.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(articlePage, /<ArticleViewTracker/);
  assert.doesNotMatch(counter, /fetch\(/);
  assert.match(counter, /subscribeArticleViewCount/);
  assert.match(tracker, /inFlightByDoc/);
  assert.match(tracker, /keepalive: true/);
  assert.match(tracker, /sendBeacon/);
  assert.doesNotMatch(analytics, /GEO_ESTIMATE/);
  assert.match(analytics, /fetchStrapiTrafficSummary/);
});
