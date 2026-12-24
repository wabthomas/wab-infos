import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilitiesForComptaRoles } from '../apps/redaction/src/lib/redaction/compta/authorization.ts';
import { isAllowedRhOrigin } from '../apps/redaction/src/lib/redaction/rh/security.ts';
import { checkRateLimit, resetRateLimit } from '../apps/redaction/src/lib/redaction/security/rate-limit.ts';

test('comptabilité : matrice des rôles', () => {
  const manager = capabilitiesForComptaRoles(false, ['compta_manager']);
  assert.equal(manager.comptaRead, true);
  assert.equal(manager.comptaWrite, true);
  assert.equal(manager.comptaValidate, true);
  assert.equal(manager.comptaClose, true);
  assert.equal(manager.comptaSettings, true);

  const viewer = capabilitiesForComptaRoles(false, ['compta_viewer']);
  assert.equal(viewer.comptaRead, true);
  assert.equal(viewer.comptaWrite, false);
  assert.equal(viewer.comptaValidate, false);
  assert.equal(viewer.comptaAudit, false);
  assert.equal(viewer.comptaExport, true);

  const auditor = capabilitiesForComptaRoles(false, ['compta_auditor']);
  assert.equal(auditor.comptaWrite, false);
  assert.equal(auditor.comptaAudit, true);

  const admin = capabilitiesForComptaRoles(false, ['compta_admin']);
  assert.equal(admin.comptaSettings, true);
  assert.equal(admin.comptaWrite, true);

  const superAdmin = capabilitiesForComptaRoles(true, []);
  assert.equal(superAdmin.comptaRead, true);
  assert.equal(superAdmin.comptaSettings, true);
  assert.equal(superAdmin.comptaAudit, true);

  const none = capabilitiesForComptaRoles(false, []);
  assert.equal(none.comptaRead, false);
  assert.equal(none.comptaExport, false);
});

test('comptabilité : contrôle d’origine', () => {
  assert.equal(isAllowedRhOrigin('https://app.wab-infos.com', 'https://app.wab-infos.com', 'https://app.wab-infos.com/api', false), true);
  assert.equal(isAllowedRhOrigin('https://evil.example', 'https://app.wab-infos.com', 'https://app.wab-infos.com/api', false), false);
  assert.equal(isAllowedRhOrigin(null, '', 'https://app.wab-infos.com/api', true), false);
  assert.equal(isAllowedRhOrigin('https://app.wab-infos.com', '', 'https://app.wab-infos.com/api', true), true);
});

test('comptabilité : limitation de débit', () => {
  const key = 'compta:test:127.0.0.1';
  resetRateLimit(key);
  const first = checkRateLimit(key, 2, 60_000, 1_000);
  const second = checkRateLimit(key, 2, 60_000, 1_001);
  const third = checkRateLimit(key, 2, 60_000, 1_002);
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(third.allowed, false);
  assert.ok(third.retryAfterSeconds > 0);
  resetRateLimit(key);
});

test('comptabilité : séparation Server/Client des composants UI et icônes', () => {
  const repoRoot = path.resolve(import.meta.dirname, '..');
  const uiPath = path.join(repoRoot, 'apps/redaction/src/components/redaction/compta/compta-ui.tsx');
  const uiSource = fs.readFileSync(uiPath, 'utf8');
  assert.doesNotMatch(uiSource, /^['"]use client['"]/m);

  const pagesRoot = path.join(repoRoot, 'apps/redaction/src/app/(editor)/compta');
  const collectFiles = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? collectFiles(full) : full.endsWith('.tsx') ? [full] : [];
    });

  for (const file of collectFiles(pagesRoot)) {
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      content,
      /import\s*\{[^}]*\bCompta(?:Card|Badge|Empty|Metric|IconLink)\b[^}]*\}\s*from\s*['"]@\/components\/redaction\/compta\/compta-shell['"]/,
      `Le composant serveur ${path.relative(repoRoot, file)} ne doit pas importer de primitives UI depuis compta-shell`,
    );
  }
});

test('comptabilité RH : les montants en centimes utilisent debitMinor / creditMinor', () => {
  const repoRoot = path.resolve(import.meta.dirname, '..');
  const rhSource = fs.readFileSync(path.join(repoRoot, 'apps/redaction/src/lib/redaction/compta/rh.ts'), 'utf8');
  assert.doesNotMatch(rhSource, /\b(?:debit|credit)\s*:\s*(?:total\.toString\(\)|[a-z]+\.amountMinor)\b/);
  assert.match(rhSource, /\bdebitMinor\s*:/);
  assert.match(rhSource, /\bcreditMinor\s*:/);

  const entriesSource = fs.readFileSync(path.join(repoRoot, 'apps/redaction/src/lib/redaction/compta/entries.ts'), 'utf8');
  assert.match(entriesSource, /entry\.totalDebitMinor\.toString\(\),\s*entry\.totalCreditMinor\.toString\(\)/);
});
