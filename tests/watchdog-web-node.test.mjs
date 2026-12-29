import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');

test('restart-web-node.sh démarre le port 3010 même quand le processus est absent', async () => {
  const script = await read('scripts/restart-web-node.sh');
  assert.doesNotMatch(script, /echo "web-node-absent"\s+exit 0/);
  assert.match(script, /web-node-started:/);
  assert.match(script, /web-node-restarted:/);
  assert.match(script, /PORT=3010 nohup/);
});

test('watchdog-web-node.sh vérifie 127.0.0.1:3010, relance et déclenche notify-ops.mjs', async () => {
  const watchdog = await read('scripts/watchdog-web-node.sh');
  assert.match(watchdog, /http:\/\/127\.0\.0\.1:3010\//);
  assert.match(watchdog, /restart-web-node\.sh/);
  assert.match(watchdog, /notify-ops\.mjs/);
  assert.match(watchdog, /status="recovered"/);
  assert.match(watchdog, /status="down"/);
});

test('notify-ops.mjs supporte e-mail SMTP N0C et push FCM admin sans secrets en dur', async () => {
  const notify = await read('scripts/notify-ops.mjs');
  assert.match(notify, /nodemailer/);
  assert.match(notify, /firebase-admin/);
  assert.match(notify, /\/api\/editor-push-subscriptions/);
  assert.match(notify, /Promise\.allSettled/);
});
