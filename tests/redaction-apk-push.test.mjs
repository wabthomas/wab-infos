import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { runApkPushScenarios } from './helpers/apk-push-scenarios.mjs';

// Ce test tourne depuis apps/web (alias `@/` de Next) : `npm run test:apk-push` à la racine.

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('push APK : une seule annonce par nouvelle version publiée', async () => {
  const lib = await read('apps/web/src/lib/push/apk-update-notify.ts');
  // La version publiée vient du manifeste, jamais d'une saisie manuelle.
  assert.match(lib, /const MANIFEST_PATH = '\/api\/redaction\/apk-version'/);
  assert.match(lib, /Number\.isSafeInteger\(versionCode\)/);
  // Journal Strapi : pas d'envoi si la version est déjà annoncée.
  assert.match(lib, /if \(announced !== null && announced >= manifest\.versionCode\)/);
  assert.match(lib, /reason: 'already_announced'/);
  // Première exécution : on enregistre la version sans notifier (aucun push rétroactif).
  assert.match(lib, /reason: baseline \? 'baseline_recorded' : 'log_unavailable'/);
  // Réservation avant envoi (anti-doublon multi-instances), rendue si rien n'est parti.
  assert.match(lib, /const claimed = await rememberAnnouncedVersion\(\{/);
  assert.match(lib, /if \(!claimed\)/);
  assert.match(lib, /if \(data\.reason !== 'already_sent'\) await rollback\(\)/);
});

test('push APK : diffusion interne protégée et bornée', async () => {
  const route = await read('apps/redaction/src/app/api/redaction/push/apk-update/route.ts');
  assert.match(route, /timingSafeEqual/);
  assert.match(route, /x-revalidation-secret/);
  assert.match(route, /if \(announcedVersions\.has\(versionCode\)\)/);
  assert.match(route, /reason: 'already_sent'/);
  assert.match(route, /announcedVersions\.delete\(versionCode\)/);
  assert.match(route, /const url = rawUrl\.startsWith\('\/'\) \? rawUrl : '\/profil'/);
  // Firebase absent : rien n'est marqué comme annoncé, le cron réessaiera.
  assert.match(route, /if \(!isFirebaseAdminConfigured\(\)\)/);
  assert.match(route, /reason: 'firebase_not_configured'/);
  // La page cible de la notification est le profil (écran de mise à jour APK).
  const lib = await read('apps/web/src/lib/push/apk-update-notify.ts');
  assert.match(lib, /url: '\/profil'/);
});

test('push APK : déclenché par le cron existant, sans bloquer les autres tâches', async () => {
  const cron = await read('apps/web/src/app/api/cron/publish-scheduled/route.ts');
  assert.match(cron, /import \{ announceRedactionApkUpdateIfNeeded \} from '@\/lib\/push\/apk-update-notify'/);
  assert.match(cron, /announceRedactionApkUpdateIfNeeded\(\),/);
  assert.match(cron, /apkPush,/);
});

test('push APK : rejeu manuel protégé par le secret interne', async () => {
  const route = await read('apps/web/src/app/api/cron/apk-push/route.ts');
  assert.match(route, /x-revalidation-secret/);
  assert.match(route, /announceRedactionApkUpdateIfNeeded\(\)/);
  assert.match(route, /status: 401/);
});

test('push APK : journal CMS disponible pour le suivi', async () => {
  const schema = JSON.parse(await read('apps/cms/src/api/apk-push-log/content-types/apk-push-log/schema.json'));
  assert.equal(schema.kind, 'singleType');
  assert.equal(schema.collectionName, 'apk_push_log');
  assert.equal(schema.attributes.versionCode.type, 'integer');
  assert.equal(schema.attributes.versionCode.required, true);
  assert.equal(schema.attributes.sentAt.type, 'datetime');
  assert.equal(schema.attributes.recipients.type, 'integer');
});

test('push APK : le texte reprend la version et le résumé publiés', async () => {
  const lib = await read('apps/web/src/lib/push/apk-update-notify.ts');
  // Titre : la version publiée. Texte : le résumé de publication, espaces normalisés et borné.
  assert.match(lib, /const title = `Nouvelle application Rédaction \$\{manifest\.versionName\}`;/);
  assert.match(lib, /const notes = \(manifest\.releaseNotes \?\? ''\)\.replace\(\/\\s\+\/g, ' '\)\.trim\(\);/);
  assert.match(lib, /notes\.slice\(0, 160\)/);
  assert.match(lib, /Mise à jour disponible\. Ouvrez l’application pour installer la nouvelle version\./);
});

test('push APK : scénarios réels (baseline, envoi unique, reprise après échec)', { concurrency: false }, async () => {
  await runApkPushScenarios();
});
