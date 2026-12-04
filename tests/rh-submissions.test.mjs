import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSubmission, validateSubmissionDecision, validateAdminSubmission } from '../apps/redaction/src/lib/redaction/rh/submissions.ts';

test('déclaration : date valide non future et description obligatoire', () => {
  assert.deepEqual(validateSubmission({ date: '2026-01-01', description: '  Montage vidéo  ', collaboratorId: 'autre' }, '2026-01-02'), { date: '2026-01-01', description: 'Montage vidéo', typeEmission: null });
  for (const item of [{ date: '2026-01-03', description: 'Montage' }, { date: '2026-02-30', description: 'A' }, { date: '2026-01-01', description: ' ' }, { date: '2026-01-01', description: 'x'.repeat(501) }, { date: '2026-01-01', description: 'a\nb' }]) assert.equal(validateSubmission(item, '2026-01-02'), null);
});
test("déclaration : type d'émission facultatif et borné à la liste", () => {
  assert.deepEqual(validateSubmission({ date: '2026-01-01', description: 'Débat avec un invité', typeEmission: 'debat' }, '2026-01-02'), { date: '2026-01-01', description: 'Débat avec un invité', typeEmission: 'debat' });
  assert.equal(validateSubmission({ date: '2026-01-01', description: 'X', typeEmission: '' }, '2026-01-02').typeEmission, null);
  assert.equal(validateSubmission({ date: '2026-01-01', description: 'X', typeEmission: 'interview_star' }, '2026-01-02'), null);
  assert.equal(validateSubmission({ date: '2026-01-01', description: 'X', typeEmission: 42 }, '2026-01-02'), null);
});
test("saisie administration : type d'émission repris, valeur inconnue rejetée", () => {
  const person = 'a1b2c3d4-0000-4000-8000-000000000001';
  assert.deepEqual(validateAdminSubmission({ collaboratorId: person, date: '2026-01-01', description: 'Débat', typeEmission: 'debat' }, '2026-01-02'), { collaboratorId: person, date: '2026-01-01', description: 'Débat', typeEmission: 'debat' });
  assert.deepEqual(validateAdminSubmission({ collaboratorId: person, date: '2026-01-01', description: 'Oubli' }, '2026-01-02'), { collaboratorId: person, date: '2026-01-01', description: 'Oubli', typeEmission: null });
  assert.equal(validateAdminSubmission({ collaboratorId: person, date: '2026-01-01', description: 'X', typeEmission: 'nope' }, '2026-01-02'), null);
});
test('un refus exige un motif', () => {
  assert.equal(validateSubmissionDecision({ decision: 'reject', note: ' ' }), null);
  assert.equal(validateSubmissionDecision({ decision: 'cancel', note: '' }), null);
  assert.deepEqual(validateSubmissionDecision({ decision: 'approve', note: '' }), { decision: 'approve', note: '' });
  assert.deepEqual(validateSubmissionDecision({ decision: 'reject', note: '  Incomplet  ' }), { decision: 'reject', note: 'Incomplet' });
});
