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
