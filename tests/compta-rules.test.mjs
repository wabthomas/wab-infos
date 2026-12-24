import test from 'node:test';
import assert from 'node:assert/strict';
import { amountToInput, formatMinorPlain, parseAmount, signedMinor, sumMinor } from '../apps/redaction/src/lib/redaction/compta/money.ts';
import { buildEntryNumber, entryBalance, validateEntryInput } from '../apps/redaction/src/lib/redaction/compta/rules.ts';
import { isUuid, isValidDate, isValidMonth, kinshasaToday, normalizeCode, normalizeEmail, normalizeText } from '../apps/redaction/src/lib/redaction/compta/validation.ts';

const accountA = '01234567-89ab-cdef-0123-456789abcdef';
const accountB = '11234567-89ab-cdef-0123-456789abcdef';
const journalId = '21234567-89ab-cdef-0123-456789abcdef';

test('comptabilité : montants exacts en centimes', () => {
  assert.equal(parseAmount('1250,50'), 125050n);
  assert.equal(parseAmount('1 250.05'), 125005n);
  assert.equal(parseAmount('0'), 0n);
  assert.equal(parseAmount('1,005'), null);
  assert.equal(parseAmount('-1'), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(amountToInput(125050n), '1250.50');
  assert.throws(() => amountToInput(-125050n), RangeError);
  assert.equal(formatMinorPlain(125050n), '1\u202f250,50');
  assert.equal(sumMinor(['1', '2', 3n]), 6n);
  assert.equal(signedMinor('100', '30'), 70n);
});

test('comptabilité : validation des garde-fous d’identifiants et dates', () => {
  assert.equal(isUuid(accountA), true);
  assert.equal(isUuid('pas-un-uuid'), false);
  assert.equal(isValidDate('2026-02-28'), true);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidMonth('2026-02'), true);
  assert.equal(isValidMonth('2026-13'), false);
  assert.match(kinshasaToday(new Date('2026-03-01T23:30:00Z')), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(normalizeText('  Bonjour  ', 20), 'Bonjour');
  assert.equal(normalizeText(' ', 20), null);
  assert.equal(normalizeCode(' OD-2026 '), 'OD-2026');
  assert.equal(normalizeCode('code avec espace'), null);
  assert.equal(normalizeEmail(' Test@Wab-Infos.com '), 'test@wab-infos.com');
  assert.equal(normalizeEmail('invalide'), null);
});

test('comptabilité : une écriture doit être équilibrée et mono-devise', () => {
  const valid = {
    journalId,
    entryDate: '2026-01-15',
    description: 'Achat de mobilier',
    currency: 'CDF',
    lines: [
      { accountId: accountA, debit: '1000,00', credit: '0' },
      { accountId: accountB, debit: '0', credit: '1000,00' },
    ],
  };
  const result = validateEntryInput(valid);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.entry.totalDebitMinor, 100000n);
    assert.equal(result.entry.totalCreditMinor, 100000n);
    assert.equal(result.entry.lines.length, 2);
  }

  assert.equal(validateEntryInput({ ...valid, lines: [{ accountId: accountA, debit: '10', credit: '0' }] }).ok, false);
  assert.equal(validateEntryInput({ ...valid, lines: [valid.lines[0], { ...valid.lines[1], credit: '999' }] }).ok, false);
  assert.equal(validateEntryInput({ ...valid, currency: 'EUR' }).ok, false);
  assert.equal(validateEntryInput({ ...valid, entryDate: '2026-02-30' }).ok, false);
  assert.equal(validateEntryInput({ ...valid, description: '' }).ok, false);
  assert.equal(validateEntryInput({ ...valid, lines: [valid.lines[0], { ...valid.lines[1], debit: '5', credit: '5' }] }).ok, false);
  assert.equal(validateEntryInput({ ...valid, lines: [valid.lines[0], { ...valid.lines[1], debit: '0', credit: '0' }] }).ok, false);

  const validMinor = {
    journalId,
    entryDate: '2026-11-10',
    description: 'Paie du personnel Wab',
    currency: 'USD',
    lines: [
      { accountId: accountA, debitMinor: '0', creditMinor: '23000' },
      { accountId: accountB, debitMinor: '23000', creditMinor: '0' },
    ],
  };
  const minorResult = validateEntryInput(validMinor);
  assert.equal(minorResult.ok, true);
  if (minorResult.ok) {
    assert.equal(minorResult.entry.totalDebitMinor, 23000n);
    assert.equal(minorResult.entry.totalCreditMinor, 23000n);
  }
  assert.equal(validateEntryInput({ ...validMinor, lines: [validMinor.lines[0], { accountId: accountB, debitMinor: '0', creditMinor: '0' }] }).ok, false);
  assert.equal(validateEntryInput({ ...validMinor, lines: [validMinor.lines[0], { accountId: accountB, debit: '230', debitMinor: '23000', creditMinor: '0' }] }).ok, false);
});

test('comptabilité : totaux et numérotation', () => {
  const balance = entryBalance([{ debitMinor: '100', creditMinor: '0' }, { debitMinor: '0', creditMinor: '100' }]);
  assert.deepEqual(balance, { debit: 100n, credit: 100n, balanced: true });
  assert.equal(entryBalance([{ debitMinor: '100', creditMinor: '90' }]).balanced, false);
  assert.equal(entryBalance([{ debitMinor: '0', creditMinor: '0' }]).balanced, false);
  assert.equal(buildEntryNumber('od', 2026, 7), 'OD-2026-000007');
  assert.equal(buildEntryNumber('A-CH', 2026, 1), 'ACH-2026-000001');
});
