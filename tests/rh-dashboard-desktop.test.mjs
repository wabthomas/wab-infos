import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(
  path.join(process.cwd(), 'apps/redaction/src/components/redaction/rh/rh-dashboard.tsx'),
  'utf8'
);

test('RhDashboard separates mobile layout from desktop cockpit cleanly', () => {
  assert.match(src, /lg:hidden/);
  assert.match(src, /hidden space-y-6 lg:block/);
  assert.match(src, /aria-label="Indicateurs RH"/);
  assert.match(src, /grid-cols-12 items-start gap-5/);
  assert.match(src, /Ouvrir la file complète/);
  assert.match(src, /Gestion &amp; administration/);
});

test('RhDashboard desktop exposes prestations, absences, withdrawals, disputes and collaborators', () => {
  for (const label of [
    'Prestations à valider',
    'Congés & absences',
    'Retraits à traiter',
    'Contestations ouvertes',
    'Collaborateurs actifs',
  ]) {
    assert.match(src, new RegExp(label));
  }
});
