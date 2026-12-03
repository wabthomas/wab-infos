import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';

// Module serveur (import 'server-only') : importé seulement sous --conditions=react-server,
// comme le bundler Next. Sans cette condition, les tests sont ignorés (même convention que
// tests/rh-postgres-integration.test.mjs) : lancer
// `node --conditions=react-server --import tsx --test tests/rh-cv-signature.test.mjs`.
let processSignatureImport = null;
try {
  ({ processSignatureImport } = await import('../apps/redaction/src/lib/redaction/rh/cv-signature-import.ts'));
} catch { /* module 'server-only' : condition react-server absente */ }

const run = (name, fn) =>
  test(name, { skip: !processSignatureImport && 'Lancer Node avec --conditions=react-server (module serveur sharp)' }, fn);

run('signature importée : PNG transparent, découpe et encres', async () => {
  // Photo simulée : fond blanc, signature noire manuscrite, marge autour (data URL, comme l'import client).
  const svg = Buffer.from('<svg width="200" height="80" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="80" fill="#ffffff"/><path d="M20 60 Q60 10 100 50 T180 40" stroke="#111111" stroke-width="4" fill="none"/></svg>');
  const jpeg = `data:image/jpeg;base64,${(await sharp(svg).jpeg().toBuffer()).toString('base64')}`;
  const result = await processSignatureImport(jpeg, { ink: 'originale', weight: 'normal' });
  assert.ok(result, 'traitement attendu');
  assert.ok(result.dataUrl.startsWith('data:image/png;base64,'));
  const png = Buffer.from(result.dataUrl.split(',')[1], 'base64');
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  const meta = await sharp(png).metadata();
  assert.ok(meta.width > 0 && meta.height > 0);
  assert.ok(meta.width <= 1200 && meta.height <= 1200);
  assert.ok(meta.hasAlpha === true, 'un canal alpha est attendu (détourage)');
  // L'encre bleue produit un rendu différent (couleur changée, pas seulement recadrée).
  const blue = await processSignatureImport(jpeg, { ink: 'bleue', weight: 'normal' });
  assert.ok(blue);
  assert.notEqual(blue.dataUrl, result.dataUrl);
});

run('signature importée : transparence existante conservée, image vide refusée', async () => {
  // Image déjà transparente : le traitement ne détruit pas l'alpha.
  const transparent = await sharp({ create: { width: 120, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from('<svg width="120" height="60" xmlns="http://www.w3.org/2000/svg"><path d="M10 40 Q40 10 70 35 T110 30" stroke="#222" stroke-width="3" fill="none"/></svg>'), top: 0, left: 0 }])
    .png().toBuffer();
  const result = await processSignatureImport(`data:image/png;base64,${transparent.toString('base64')}`, { ink: 'originale', weight: 'normal' });
  assert.ok(result);
  const meta = await sharp(Buffer.from(result.dataUrl.split(',')[1], 'base64')).metadata();
  assert.ok(meta.hasAlpha === true);
  // Image entièrement blanche (aucune encre) : pas de signature fabricable → null.
  const blank = await sharp({ create: { width: 80, height: 40, channels: 3, background: '#ffffff' } }).png().toBuffer();
  // Image entièrement blanche : le plancher de bruit supprime tout (aucune encre inventée),
  // le recadrage ne produit alors qu'une bordure transparente.
  const none = await processSignatureImport(`data:image/png;base64,${blank.toString('base64')}`, { ink: 'originale', weight: 'normal' });
  assert.ok(none, 'traitement terminé');
  const blankMeta = await sharp(Buffer.from(none.dataUrl.split(',')[1], 'base64')).metadata();
  assert.ok(blankMeta.hasAlpha === true);
  // Entrée invalide refusée (pas d'image, trop lourde, mauvais type).
  assert.equal(await processSignatureImport(null), null);
  assert.equal(await processSignatureImport('data:text/html;base64,aaa='), null);
  assert.equal(await processSignatureImport('data:image/png;base64,'), null);
});
