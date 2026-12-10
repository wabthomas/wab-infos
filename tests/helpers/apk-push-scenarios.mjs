/**
 * Scénarios de bout en bout du push « nouvelle APK Rédaction », sans Firebase ni Strapi réel.
 * Un faux serveur tient le manifeste, le single-type `apk-push-log` et la route de diffusion.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function runApkPushScenarios() {
  const calls = [];
  let manifest = { versionCode: 19, versionName: '1.0.18', releaseNotes: 'Correctifs clavier.' };
  let log = null;
  let logStatus = 200;
  let diffusion = { ok: true, sent: 3, failed: 0 };
  let diffusionStatus = 200;
  const lockedVersions = new Set();

  const server = createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      calls.push({ method: req.method, url: req.url, body });
      const json = (status, payload) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (req.url === '/api/redaction/apk-version') return json(200, manifest);
      if (req.url === '/api/apk-push-log') {
        if (logStatus !== 200) return json(logStatus, { error: 'cms indisponible' });
        if (req.method === 'GET') return json(200, { data: log });
        log = { ...JSON.parse(body).data };
        return json(200, { data: log });
      }
      if (req.url === '/api/redaction/push/apk-update' && req.method === 'POST') {
        if (diffusionStatus !== 200) return json(diffusionStatus, { error: 'firebase down' });
        const { versionCode } = JSON.parse(body);
        if (lockedVersions.has(versionCode)) {
          return json(200, { ok: true, skipped: true, reason: 'already_sent', sent: 0, failed: 0 });
        }
        if (!diffusion.skipped) lockedVersions.add(versionCode);
        return json(200, diffusion);
      }
      return json(404, { error: 'not found' });
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  process.env.NEXT_PUBLIC_REDACTION_URL = base;
  process.env.STRAPI_URL = base;
  process.env.STRAPI_API_TOKEN = 'test-token';
  process.env.REVALIDATION_SECRET = 'secret-test';
  // Aucun manifeste local ici : la lecture distante est exercée.
  const previousCwd = process.cwd();
  const emptyCwd = mkdtempSync(join(tmpdir(), 'apk-push-'));
  process.chdir(emptyCwd);

  const { announceRedactionApkUpdateIfNeeded } = await import(
    '../../apps/web/src/lib/push/apk-update-notify.ts'
  );

  try {
    // Premier passage : point de départ enregistré, aucune notification rétroactive.
    let result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.reason, 'baseline_recorded');
    assert.equal(log.versionCode, 19);
    assert.equal(calls.some((c) => c.url.includes('apk-update')), false);

    // Rejeu immédiat : rien.
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.reason, 'already_announced');

    // Nouvelle APK : un envoi, journal mis à jour.
    manifest = { versionCode: 20, versionName: '1.0.19', releaseNotes: 'Retour au premier plan.' };
    calls.length = 0;
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.sent, 3);
    assert.equal(calls.filter((c) => c.url.includes('apk-update')).length, 1);
    assert.equal(JSON.parse(calls.find((c) => c.url.includes('apk-update')).body).versionCode, 20);
    assert.equal(log.versionCode, 20);
    assert.equal(log.recipients, 3);

    // Pas de doublon.
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.reason, 'already_announced');

    // Manifeste plus ancien (rollback) : rien.
    manifest = { versionCode: 18, versionName: '1.0.17' };
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.reason, 'already_announced');

    // Manifeste invalide : aucun envoi.
    manifest = { versionName: 'x' };
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.reason, 'manifest_unavailable');

    // Échec de diffusion : le journal revient en arrière, le cron suivant réessaie.
    manifest = { versionCode: 21, versionName: '1.0.20' };
    diffusionStatus = 500;
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.ok, false);
    assert.equal(log.versionCode, 20);
    diffusionStatus = 200;
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.sent, 3);
    assert.equal(log.versionCode, 21);

    // Firebase non configuré : rien n'est perdu, l'envoi repart ensuite.
    manifest = { versionCode: 22, versionName: '1.0.21' };
    diffusion = { ok: true, skipped: true, reason: 'firebase_not_configured', sent: 0, failed: 0 };
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.reason, 'firebase_not_configured');
    assert.equal(log.versionCode, 21);
    diffusion = { ok: true, sent: 3, failed: 0 };
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.sent, 3);
    assert.equal(log.versionCode, 22);

    // Deux crons simultanés : une seule diffusion réelle.
    manifest = { versionCode: 23, versionName: '1.0.22' };
    const [first, second] = await Promise.all([
      announceRedactionApkUpdateIfNeeded(),
      announceRedactionApkUpdateIfNeeded(),
    ]);
    assert.equal([first, second].filter((x) => x.sent === 3).length, 1);
    assert.equal([first, second].filter((x) => x.reason === 'already_sent').length, 1);
    assert.equal(log.versionCode, 23);

    // CMS muet : aucune notification pour cette version, mais toujours zéro doublon
    // (une diffusion réelle antérieure n'empêche pas la comparaison des versions).
    manifest = { versionCode: 24, versionName: '1.0.23' };
    logStatus = 500;
    const beforeQuiet = calls.filter((c) => c.url.includes('apk-update')).length;
    result = await announceRedactionApkUpdateIfNeeded();
    assert.equal(result.reason, 'log_unavailable');
    assert.equal(calls.filter((c) => c.url.includes('apk-update')).length, beforeQuiet);
  } finally {
    server.close();
    process.chdir(previousCwd);
  }
}
