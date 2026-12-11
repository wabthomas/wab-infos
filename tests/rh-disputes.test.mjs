import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateDispute,
  disputeText,
  formatDossierNumber,
  fallbackDossierNumber,
  isDisputeClosed,
  isDisputeOpen,
} from '../apps/redaction/src/lib/redaction/rh/disputes.ts';

const key = '01234567-89ab-cdef-0123-456789abcdef';

test('contestations : champs, retours à la ligne et taille bornés', () => {
  assert.deepEqual(validateDispute({ key, category: 'prestation', message: '  Merci de vérifier  ' }), {
    key,
    category: 'prestation',
    message: 'Merci de vérifier',
  });
  // Les messages multilignes (Entrée / CRLF) et tabulations doivent être acceptés.
  assert.deepEqual(
    validateDispute({ key, category: 'remuneration', message: 'Bonjour,\r\nLigne 2\tinfo' }),
    { key, category: 'remuneration', message: 'Bonjour,\nLigne 2\tinfo' },
  );
  for (const value of [
    null,
    {},
    { key, category: 'bad', message: 'x' },
    { key: 'x', category: 'autre', message: 'x' },
    { key, category: 'autre', message: ' ' },
    { key, category: 'autre', message: 'x\u0000' },
    { key, category: 'autre', message: 'x\u0007' },
    { key, category: 'autre', message: 'x'.repeat(5001) },
  ]) {
    assert.equal(validateDispute(value), null);
  }
  assert.ok(validateDispute({ key, category: 'autre', message: 'x'.repeat(5000) }));
  assert.ok(validateDispute({ key, category: 'autre', message: 'x'.repeat(8000) }, 10000));
  assert.equal(disputeText('x'.repeat(1001), 1000), null);
  assert.ok(disputeText('x'.repeat(2500)));
  assert.deepEqual(validateDispute({ key, category: 'rapport', message: '  Le rapport d’activité  ' }), {
    key,
    category: 'rapport',
    message: 'Le rapport d’activité',
  });
  assert.equal(disputeText('   ok  '), 'ok');
  assert.equal(disputeText('Ligne 1\nLigne 2'), 'Ligne 1\nLigne 2');
  assert.equal(disputeText(''), null);
});

test('contestations : numéros de dossier et états ouvert/fermé', () => {
  assert.equal(formatDossierNumber(1, '2026-12-10T10:00:00Z'), 'DOS-2026-0001');
  assert.equal(formatDossierNumber(42, '2026-12-10T10:00:00Z'), 'DOS-2026-0042');
  assert.match(fallbackDossierNumber(key, '2026-12-10T10:00:00Z'), /^DOS-2026-[0-9A-F]{6}$/);
  assert.equal(isDisputeOpen('open'), true);
  assert.equal(isDisputeClosed('open'), false);
  assert.equal(isDisputeClosed('closed'), true);
  assert.equal(isDisputeClosed('answered'), true);
  assert.equal(isDisputeClosed('cancelled'), true);
});
