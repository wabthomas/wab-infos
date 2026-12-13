import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collaboratorDecisionNote,
  collaboratorWithdrawalReference,
  isAggregatorReference,
  mayReviewWithdrawal,
  payoutKindForWithdrawal,
  sanitizeWithdrawalForCollaborator,
  validateWithdrawal,
  validateWithdrawalDecision,
} from '../apps/redaction/src/lib/redaction/rh/withdrawals.ts';
const key = '01234567-89ab-cdef-0123-456789abcdef';
test('montant strict, positif, devise et moyen autorisés', () => {
  const v = { key, currency: 'CDF', amount: '12,30', method: 'mobile_money' };
  assert.deepEqual(validateWithdrawal(v), { key, currency: 'CDF', amountMinor: '1230', method: 'mobile_money' });
  for (const b of [{...v, amount:'0'}, {...v, amount:'-1'}, {...v, amount:'1.234'}, {...v, currency:'EUR'}, {...v, method:'x'}, {...v, key:'x'}]) assert.equal(validateWithdrawal(b), null);
});
test('décision et paiement validés sans date future ni refus sans motif', () => {
  assert.equal(validateWithdrawalDecision({ action:'reject', note:' ' }, '2026-01-02'), null);
  assert.equal(validateWithdrawalDecision({ action:'pay', note:'', paymentDate:'2026-01-03', paymentReference:'' }, '2026-01-02'), null);
  assert.deepEqual(validateWithdrawalDecision({ action:'pay', note:'', paymentDate:'2026-01-02', paymentReference:' Réf-1 ' }, '2026-01-02'), { action:'pay', note:'', paymentDate:'2026-01-02', paymentReference:'Réf-1' });
});

test('aucun traitement de son propre retrait ou sans lien identifiable', () => {
  assert.equal(mayReviewWithdrawal('alice@example.com', 'Alice@example.com', 'alice@example.com'), false);
  assert.equal(mayReviewWithdrawal('admin@example.com', 'alice@example.com', null), false);
  assert.equal(mayReviewWithdrawal('admin@example.com', 'alice@example.com', 'ADMIN@example.com'), false);
  assert.equal(mayReviewWithdrawal('autre@example.com', 'alice@example.com', 'alice@example.com'), true);
});

test('une destination enregistrée correspond au canal choisi et aucun compte n’est requis pour espèces', () => {
  assert.equal(payoutKindForWithdrawal('mobile_money'), 'mobile_money');
  assert.equal(payoutKindForWithdrawal('virement'), 'bank');
  assert.equal(payoutKindForWithdrawal('especes'), null);
  assert.equal(payoutKindForWithdrawal('autre'), null);
});

test('collaborateur : aucune mention agrégateur (MaishaPay/pawaPay/SasPay) n’est exposée', () => {
  assert.equal(isAggregatorReference('MAISHAPAY-278410'), true);
  assert.equal(isAggregatorReference('PAWAPAY-123'), true);
  assert.equal(isAggregatorReference('SASPAY-po_1'), true);
  assert.equal(isAggregatorReference('WAB-MP-123'), true);
  assert.equal(isAggregatorReference('BCDC-9981'), false);

  assert.equal(
    collaboratorWithdrawalReference({ id: 'ca1f091a-65d6-4945-b2a3-dec7fadf2463', paymentReference: 'MAISHAPAY-278410' }),
    'RH-CA1F091A',
  );
  assert.equal(
    collaboratorWithdrawalReference({ id: 'ca1f091a-65d6-4945-b2a3-dec7fadf2463', paymentReference: 'BCDC-9981' }),
    'BCDC-9981',
  );

  assert.equal(collaboratorDecisionNote('Payé automatiquement via MaishaPay Mobile Money', 'paid'), 'Paiement Mobile Money exécuté');
  assert.equal(collaboratorDecisionNote('Erreur SasPay', 'pending'), '');

  const cleaned = sanitizeWithdrawalForCollaborator({
    id: 'ca1f091a-65d6-4945-b2a3-dec7fadf2463',
    currency: 'USD',
    amountMinor: '200',
    method: 'mobile_money',
    status: 'paid',
    decisionNote: 'Payé automatiquement via MaishaPay Mobile Money',
    paymentDate: '2026-12-13',
    paymentReference: 'MAISHAPAY-278410',
    payoutMethodId: null,
    payoutLabel: 'Airtel Money',
    version: 2,
    payoutProvider: 'maishapay',
    providerPayoutId: '278410',
    providerStatus: 'SUCCESS',
    providerError: 'debug',
  });
  assert.equal(cleaned.paymentReference, null);
  assert.equal(cleaned.decisionNote, 'Paiement Mobile Money exécuté');
  assert.equal(cleaned.payoutProvider, null);
  assert.equal(cleaned.providerPayoutId, null);
  assert.equal(cleaned.providerStatus, null);
  assert.equal(cleaned.providerError, null);
});
