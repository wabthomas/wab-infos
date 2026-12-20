import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('CMS article lifecycles use loopback-capable fetchSiteInternal for all 4 publish hooks', () => {
  const helper = read('apps/cms/src/lib/site-internal-fetch.ts');
  assert.match(helper, /SITE_INTERNAL_URL/);
  assert.match(helper, /127\.0\.0\.1/);

  const lifecycles = read('apps/cms/src/api/article/content-types/article/lifecycles.ts');
  assert.match(lifecycles, /fetchSiteInternal\('\/api\/revalidate'/);
  assert.match(lifecycles, /fetchSiteInternal\('\/api\/newsletter\/send-article'/);
  assert.match(lifecycles, /fetchSiteInternal\('\/api\/social\/publish-article'/);
  assert.match(lifecycles, /fetchSiteInternal\('\/api\/push\/publish-article'/);
  assert.match(lifecycles, /'x-revalidation-secret':\s*process\.env\.REVALIDATION_SECRET/);
});

test('Web push and social routes accept REVALIDATION_SECRET fallback and enable Strapi loopback', () => {
  const pushRoute = read('apps/web/src/app/api/push/publish-article/route.ts');
  assert.match(pushRoute, /hasValidInternalSecret\(pushSecret, pushConfig\.secret\)/);
  assert.match(pushRoute, /hasValidInternalSecret\(revalidationSecret, process\.env\.REVALIDATION_SECRET\)/);

  const socialRoute = read('apps/web/src/app/api/social/publish-article/route.ts');
  assert.match(socialRoute, /hasValidInternalSecret\(socialSecret, socialConfig\.secret\)/);
  assert.match(socialRoute, /hasValidInternalSecret\(revalidationSecret, process\.env\.REVALIDATION_SECRET\)/);

  assert.match(read('apps/web/src/lib/push/strapi-admin.ts'), /ensureStrapiLoopback\(\)/);
  assert.match(read('apps/web/src/lib/social/article-data.ts'), /ensureStrapiLoopback\(\)/);
});

test('Redaction editor and AI publish paths await triggerArticlePublishSideEffects', () => {
  const trigger = read('apps/redaction/src/lib/redaction/trigger-reader-push.ts');
  assert.match(trigger, /triggerSocialPublishOnPublish/);
  assert.match(trigger, /triggerArticlePublishSideEffects/);
  assert.match(trigger, /\/api\/social\/publish-article/);
  assert.match(trigger, /\/api\/push\/publish-article/);

  for (const rel of [
    'apps/redaction/src/app/api/redaction/articles/route.ts',
    'apps/redaction/src/app/api/redaction/articles/[id]/route.ts',
    'apps/redaction/src/app/api/redaction/articles/[id]/publication/route.ts',
    'apps/redaction/src/lib/ai/reformulate-import.ts',
  ]) {
    const src = read(rel);
    assert.match(src, /await triggerArticlePublishSideEffects\(/, `${rel} must await triggerArticlePublishSideEffects`);
  }
});
