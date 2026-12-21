import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const routePath = path.join(process.cwd(), 'apps/web/src/app/api/comments/route.ts');
const src = fs.readFileSync(routePath, 'utf8');

test('comments API rejects scanner test emails, short names, and SQLi/XSS exploit signatures', () => {
  assert.match(src, /'email\.tst'/);
  assert.match(src, /authorName\.length < 2/);
  assert.match(src, /pg_sleep/);
  assert.match(src, /dbms_pipe/);
  assert.match(src, /from\\s\+dual/);
  assert.match(src, /hasExploitPayload/);
});

test('comments API applies tightened IP and per-article rate limits', () => {
  assert.match(src, /comments:ip:\$\{address\}`\s*,\s*5\s*,\s*30 \* 60 \* 1000/);
  assert.match(src, /comments:article:\$\{address\}:\$\{articleDocumentId\}`\s*,\s*2\s*,\s*60 \* 60 \* 1000/);
});
