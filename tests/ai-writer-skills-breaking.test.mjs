import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('editor-chat.ts includes all 6 Wab Ai editorial skills playbooks', () => {
  const src = read('apps/redaction/src/lib/ai/editor-chat.ts');
  assert.match(src, /SKILLS_PLAYBOOKS_BLOCK/);
  assert.match(src, /\$\{SKILLS_PLAYBOOKS_BLOCK\}/);
  assert.match(src, /SKILL BREAKING NEWS \/ ALERTE INFO/);
  assert.match(src, /SKILL REFORMULATION & HUMANISATION ANTI-IA/);
  assert.match(src, /SKILL AUDIT & BOOST SEO 95\+ \/ GOOGLE DISCOVER/);
  assert.match(src, /SKILL FACT-CHECK & RECOUPEMENT \(WEB \+ X\)/);
  assert.match(src, /SKILL PACK RÉSEAUX SOCIAUX \(FACEBOOK \/ X \/ WHATSAPP\)/);
  assert.match(src, /SKILL 5 TITRES & ANGLES GOOGLE DISCOVER/);
});

test('ai-editor-chat.tsx exposes quick-skill chips wired to send()', () => {
  const src = read('apps/redaction/src/components/redaction/ai-editor-chat.tsx');
  assert.match(src, /QUICK_SKILLS\s*=/);
  for (const label of [
    'Breaking News',
    'Humaniser',
    'SEO 95+',
    'Fact-check',
    'Pack Social',
    '5 Titres',
  ]) {
    assert.ok(src.includes(label), `Missing quick skill chip: ${label}`);
  }
  assert.match(src, /async function send\(overrideText\?: string\)/);
  assert.match(src, /onClick=\{\(\) => void send\(skill\.prompt\)\}/);
});

test('strapi-ai.ts prioritizes breaking drafts and excludes already-published Strapi v5 documents', () => {
  const src = read('apps/redaction/src/lib/ai/strapi-ai.ts');
  assert.match(src, /isBreaking\?: boolean;/);
  assert.match(src, /'isBreaking'/);
  assert.match(src, /function filterUnpublishedDrafts/);
  assert.match(src, /status: 'published'/);
  assert.match(src, /function isProcessableDraft/);
  assert.match(src, /export async function listDraftsForAi/);
  assert.match(src, /\$or:\s*\[\{\s*isBreaking:\s*\{\s*\$eq:\s*true\s*\}\s*\},\s*\{\s*isImported:\s*\{\s*\$eq:\s*true\s*\}\s*\}\]/);
  assert.match(src, /\['isBreaking:desc', 'updatedAt:desc'\]/);
  assert.match(src, /return listDraftsForAi\(limit, \{ breakingOnly: false \}\)/);
});

test('reformulate-import.ts accepts non-imported breaking drafts and preserves isImported/isBreaking', () => {
  const src = read('apps/redaction/src/lib/ai/reformulate-import.ts');
  assert.match(src, /options\?: \{ force\?: boolean; treatAsBreaking\?: boolean \}/);
  assert.match(
    src,
    /!article\.isImported && !article\.isBreaking && !options\?\.force && !options\?\.treatAsBreaking/
  );
  assert.match(src, /MODE BREAKING NEWS \/ ALERTE INFO ACTIVÉ/);
  assert.match(src, /isImported: Boolean\(article\.isImported\)/);
  assert.match(src, /isBreaking: finalIsBreaking/);
  assert.match(src, /const minWordCount = finalIsBreaking \? 120 : 180/);
});

test('process-imports library, API route, and AiDeskPanel support breakingOnly & autoDetectBreaking', () => {
  const libSrc = read('apps/redaction/src/lib/ai/process-imports.ts');
  const routeSrc = read('apps/redaction/src/app/api/redaction/ai/process-imports/route.ts');
  const panelSrc = read('apps/redaction/src/components/redaction/ai-desk-panel.tsx');

  assert.match(libSrc, /listDraftsForAi/);
  assert.match(libSrc, /breakingOnly\?: boolean; autoDetectBreaking\?: boolean/);
  assert.match(libSrc, /treatAsBreaking:\s*Boolean\(draft\.isBreaking \|\| options\?\.breakingOnly\)/);

  assert.match(routeSrc, /breakingOnly\?: boolean/);
  assert.match(routeSrc, /autoDetectBreaking\?: boolean/);
  assert.match(routeSrc, /purgeOnly\?: boolean/);
  assert.match(
    routeSrc,
    /processImportedDraftsWithAi\(limit, \{\s*breakingOnly,\s*autoDetectBreaking,\s*purgeOnly,?\s*\}\)/
  );

  assert.match(panelSrc, /Reformuler & publier Breaking News/);
  assert.match(panelSrc, /Purger anciens brouillons/);
  assert.match(panelSrc, /breakingOnly:\s*true,\s*limit:\s*1,\s*autoDetectBreaking:\s*true/);
});

test('stale drafts are filtered out, blocked from reformulation/auto-publish, and purged automatically', () => {
  const strapiAiSrc = read('apps/redaction/src/lib/ai/strapi-ai.ts');
  const reformulateSrc = read('apps/redaction/src/lib/ai/reformulate-import.ts');
  const processSrc = read('apps/redaction/src/lib/ai/process-imports.ts');
  const ingestSrc = read('apps/web/src/lib/news-ingest/run.ts');

  assert.match(strapiAiSrc, /export function getAiDraftMaxAgeHours/);
  assert.match(strapiAiSrc, /export function isFreshDraft/);
  assert.match(strapiAiSrc, /createdAt:\s*\{\s*\$gte:\s*cutoffIso\s*\}/);
  assert.match(strapiAiSrc, /export async function purgeStaleDraftsForAi/);
  assert.match(strapiAiSrc, /!publishedIds\.has\(row\.documentId\)/);

  assert.match(reformulateSrc, /!options\?\.force && !isFreshDraft\(article, maxAgeHours\)/);
  assert.match(reformulateSrc, /Brouillon trop ancien/);

  assert.match(processSrc, /purgeStaleDraftsForAi/);
  assert.match(processSrc, /purgeOnly/);

  assert.match(ingestSrc, /NEWS_INGEST_MAX_AGE_HOURS/);
  assert.match(ingestSrc, /isTooOld\(item\.publishedAt, maxAgeHours\)/);
});
