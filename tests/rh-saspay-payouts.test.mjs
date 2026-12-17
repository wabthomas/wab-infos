import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import {
  computeProRataQuotasCdf,
  convertCdfCapToCurrencyMinor,
  convertToCdfMinor,
  fetchSasPayMerchantBalances,
  formatMinorToDecimalString,
  initializeSasPayPayout,
  isNonFinancialSasPayPing,
  mapSasPayStatus,
  normalizeCdMsisdn,
  saspayBaseUrl,
  saspayNetworkForProvider,
  verifySasPayWebhookSignature,
} from '../apps/redaction/src/lib/redaction/rh/saspay.ts';
import { validatePartialWithdrawalAmount } from '../apps/redaction/src/lib/redaction/rh/withdrawals.ts';
import { buildStatement } from '../apps/redaction/src/lib/redaction/rh/statement.ts';

test('SasPay : mapping opérateurs RDC, normalisation MSISDN et URLs sandbox/live', () => {
  assert.equal(saspayNetworkForProvider('mpesa'), 'vodacom_cd');
  assert.equal(saspayNetworkForProvider('airtel'), 'airtel_cd');
  assert.equal(saspayNetworkForProvider('orange'), 'orange_cd');
  assert.equal(saspayNetworkForProvider('africell'), null);

  assert.equal(normalizeCdMsisdn('0991234567'), '+243991234567');
  assert.equal(normalizeCdMsisdn('+243 81 234 5678'), '+243812345678');
  assert.equal(normalizeCdMsisdn('00243891234567'), '+243891234567');
  assert.equal(normalizeCdMsisdn('12345'), null);

  assert.equal(saspayBaseUrl('sandbox'), 'https://sandbox-api.saspay.me/api/v1');
  assert.equal(saspayBaseUrl('live'), 'https://api.saspay.me/api/v1');
});

test('SasPay : conversion exacte USD -> CDF et enveloppe de liquidité', () => {
  assert.equal(formatMinorToDecimalString(BigInt(500000)), '5000.00');
  assert.deepEqual(convertToCdfMinor(BigInt(250000), 'CDF', 2800), {
    cdfMinor: BigInt(250000),
    rateUsed: null,
  });
  // 10,00 USD * 2800 = 28 000,00 CDF (2800000 centimes)
  assert.deepEqual(convertToCdfMinor(BigInt(1000), 'USD', 2800), {
    cdfMinor: BigInt(2800000),
    rateUsed: '2800.0000',
  });
  // Plafond de 280 000,00 CDF au taux 2800 = 100,00 USD (10000 centimes)
  assert.equal(convertCdfCapToCurrencyMinor(BigInt(28000000), 'USD', 2800), BigInt(10000));
  assert.equal(convertCdfCapToCurrencyMinor(BigInt(28000000), 'CDF', 2800), BigInt(28000000));
});

test('SasPay : vérification HMAC-SHA256 et fenêtre anti-rejeu des webhooks', () => {
  const secret = 'whsec_test_123';
  const body = JSON.stringify({ event: 'settlement.success', data: { payout_id: 'po_1' } });
  const now = 1_765_000_000;
  const ts = String(now);
  const sig = createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');

  assert.equal(verifySasPayWebhookSignature(body, sig, ts, secret, now + 60), true);
  assert.equal(verifySasPayWebhookSignature(body, `sha256=${sig}`, ts, secret, now), true);
  assert.equal(verifySasPayWebhookSignature(body, sig, ts, secret, now + 301), false);
  assert.equal(verifySasPayWebhookSignature(`${body} `, sig, ts, secret, now), false);
  assert.equal(verifySasPayWebhookSignature(body, '0'.repeat(64), ts, secret, now), false);

  assert.equal(mapSasPayStatus('SUCCESS'), 'paid');
  assert.equal(mapSasPayStatus('PENDING'), 'pending');
  assert.equal(mapSasPayStatus('FAILED'), 'failed');

  assert.equal(isNonFinancialSasPayPing(''), true);
  assert.equal(isNonFinancialSasPayPing('{}'), true);
  assert.equal(isNonFinancialSasPayPing('{"event":"webhook.test"}'), true);
  assert.equal(isNonFinancialSasPayPing('{"event":"webhook.test","data":{"id":"evt_1"}}'), true);
  assert.equal(isNonFinancialSasPayPing('{"event":"endpoint.verify"}'), true);
  assert.equal(isNonFinancialSasPayPing('{"test":true}'), true);
  assert.equal(isNonFinancialSasPayPing('{"event":"ping"}'), true);
  assert.equal(isNonFinancialSasPayPing(body), false);
  assert.equal(isNonFinancialSasPayPing('{"payout_id":"po_1"}'), false);
  assert.equal(isNonFinancialSasPayPing('{"data":{"id":"po_1"}}'), false);
  assert.equal(isNonFinancialSasPayPing('{bad-json'), false);
});

test('Retraits partiels et statut processing réservé dans le relevé et la base', async () => {
  assert.equal(validatePartialWithdrawalAmount('50,00', BigInt(10000)), '5000');
  assert.equal(validatePartialWithdrawalAmount('100,01', BigInt(10000)), null);
  assert.equal(validatePartialWithdrawalAmount('0', BigInt(10000)), null);

  const statement = buildStatement(
    {
      period: 'month',
      value: '2026-12',
      openingBalances: [{ currency: 'CDF', opening: '100000', throughMonth: null }],
      movements: [],
      withdrawals: [{ date: '2026-12-01', currency: 'CDF', amountMinor: '40000', method: 'mobile_money', status: 'processing', reference: 'w1' }],
    },
    '2026-12-31'
  );
  assert.ok(statement);
  assert.equal(statement.totals[0].withdrawnReserved, '40000');

  // Vérifie que la migration SQL s'applique sans erreur sur PGlite après rh-retraits et rh-notifications.
  const db = new PGlite();
  try {
    const sql = async (name) => readFile(new URL(`../docs/sql/rh-${name}.sql`, import.meta.url), 'utf8');
    await db.exec(`CREATE SCHEMA redaction_rh;
      CREATE TABLE redaction_rh.collaborators(id uuid PRIMARY KEY);
      CREATE TABLE redaction_rh.account_links(collaborator_id uuid, account_id integer, account_email varchar(320), PRIMARY KEY(collaborator_id, account_id, account_email));
      CREATE TABLE redaction_rh.audit_log(id bigserial PRIMARY KEY, actor_email varchar(320));`);
    await db.exec(await sql('retraits'));
    await db.exec(await sql('notifications'));
    await db.exec(await sql('saspay-payouts'));

    const tables = await db.query(`SELECT column_name FROM information_schema.columns WHERE table_schema='redaction_rh' AND table_name='saspay_settings' AND column_name='allocation_mode'`);
    assert.equal(tables.rowCount, 1);
  } finally {
    await db.close();
  }
});

test('Répartition automatique au prorata : exemple Jean 70 USD, Louis 57 USD, Paul 75 USD sur enveloppe 150 USD', () => {
  const rate = 2800;
  const usdToCdf = (usdMinor) => convertToCdfMinor(usdMinor, 'USD', rate).cdfMinor;
  const cdfToUsd = (cdfMinor) => convertCdfCapToCurrencyMinor(cdfMinor, 'USD', rate);

  const cap150 = usdToCdf(BigInt(15000)); // 150,00 USD -> 420 000,00 CDF
  const jeanAvail = usdToCdf(BigInt(7000)); // 70,00 USD
  const louisAvail = usdToCdf(BigInt(5700)); // 57,00 USD
  const paulAvail = usdToCdf(BigInt(7500)); // 75,00 USD

  // 1) État initial : personne n'a encore retiré
  const initial = computeProRataQuotasCdf(cap150, [
    { collaboratorId: 'jean', availableCdfMinor: jeanAvail, consumedSinceCapCdfMinor: BigInt(0) },
    { collaboratorId: 'louis', availableCdfMinor: louisAvail, consumedSinceCapCdfMinor: BigInt(0) },
    { collaboratorId: 'paul', availableCdfMinor: paulAvail, consumedSinceCapCdfMinor: BigInt(0) },
  ]);
  const jeanMaxUsd = cdfToUsd(initial.get('jean').remainingQuotaCdfMinor);
  const louisMaxUsd = cdfToUsd(initial.get('louis').remainingQuotaCdfMinor);
  const paulMaxUsd = cdfToUsd(initial.get('paul').remainingQuotaCdfMinor);
  assert.equal(jeanMaxUsd, BigInt(5198)); // 51,98 USD
  assert.equal(louisMaxUsd, BigInt(4232)); // 42,32 USD
  assert.equal(paulMaxUsd, BigInt(5569)); // 55,69 USD
  assert.ok(jeanMaxUsd + louisMaxUsd + paulMaxUsd <= BigInt(15000));

  // 2) Jean retire toute sa part (51,98 USD) : son solde passe à 18,02 USD, mais sa part retirable devient 0
  //    et Louis / Paul gardent exactement 42,32 USD et 55,69 USD sans que Jean ne puisse prendre leur part.
  const jeanWithdrawnCdf = initial.get('jean').quotaCdfMinor;
  const afterJean = computeProRataQuotasCdf(cap150, [
    { collaboratorId: 'jean', availableCdfMinor: jeanAvail - jeanWithdrawnCdf, consumedSinceCapCdfMinor: jeanWithdrawnCdf },
    { collaboratorId: 'louis', availableCdfMinor: louisAvail, consumedSinceCapCdfMinor: BigInt(0) },
    { collaboratorId: 'paul', availableCdfMinor: paulAvail, consumedSinceCapCdfMinor: BigInt(0) },
  ]);
  assert.equal(afterJean.get('jean').remainingQuotaCdfMinor, BigInt(0));
  assert.equal(cdfToUsd(afterJean.get('louis').remainingQuotaCdfMinor), BigInt(4232));
  assert.equal(cdfToUsd(afterJean.get('paul').remainingQuotaCdfMinor), BigInt(5569));

  // 3) Si Jean ne retire qu'une partie (30,00 USD), il lui reste 21,98 USD retirables (sans toucher aux parts de Louis/Paul).
  const jeanPartial = usdToCdf(BigInt(3000));
  const afterPartial = computeProRataQuotasCdf(cap150, [
    { collaboratorId: 'jean', availableCdfMinor: jeanAvail - jeanPartial, consumedSinceCapCdfMinor: jeanPartial },
    { collaboratorId: 'louis', availableCdfMinor: louisAvail, consumedSinceCapCdfMinor: BigInt(0) },
    { collaboratorId: 'paul', availableCdfMinor: paulAvail, consumedSinceCapCdfMinor: BigInt(0) },
  ]);
  assert.equal(cdfToUsd(afterPartial.get('jean').remainingQuotaCdfMinor), BigInt(2198));
  assert.equal(cdfToUsd(afterPartial.get('louis').remainingQuotaCdfMinor), BigInt(4232));
  assert.equal(cdfToUsd(afterPartial.get('paul').remainingQuotaCdfMinor), BigInt(5569));

  // 4) Quand l'enveloppe couvre 100 % du dû (250 USD >= 202 USD), chacun peut retirer 100 % de son solde.
  const full = computeProRataQuotasCdf(usdToCdf(BigInt(25000)), [
    { collaboratorId: 'jean', availableCdfMinor: jeanAvail, consumedSinceCapCdfMinor: BigInt(0) },
    { collaboratorId: 'louis', availableCdfMinor: louisAvail, consumedSinceCapCdfMinor: BigInt(0) },
    { collaboratorId: 'paul', availableCdfMinor: paulAvail, consumedSinceCapCdfMinor: BigInt(0) },
  ]);
  assert.equal(cdfToUsd(full.get('jean').remainingQuotaCdfMinor), BigInt(7000));
  assert.equal(cdfToUsd(full.get('louis').remainingQuotaCdfMinor), BigInt(5700));
  assert.equal(cdfToUsd(full.get('paul').remainingQuotaCdfMinor), BigInt(7500));
});

test('SasPay : payload /payouts/initialize/ conforme OpenAPI (method, customer, recipient) et erreurs DRF 400 lisibles', async () => {
  const originalFetch = globalThis.fetch;
  let capturedBody = null;
  try {
    globalThis.fetch = async (_url, init) => {
      capturedBody = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({ method: ['Champ requis'], recipient: { msisdn: ['Format invalide'] } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    };
    const res = await initializeSasPayPayout(
      { mode: 'sandbox', secretKey: 'sk_test_123' },
      {
        idempotencyKey: '00000000-0000-4000-8000-000000000001',
        amountMinorCdf: BigInt(474000),
        network: 'airtel_cd',
        msisdn: '+243991800000',
        firstName: 'Thomas',
        lastName: 'Zawadi',
        description: 'Retrait RH',
      }
    );
    assert.deepEqual(capturedBody, {
      amount: '4740.00',
      currency: 'CDF',
      country: 'CD',
      method: 'airtel_cd',
      customer: { first_name: 'Thomas', last_name: 'Zawadi', phone: '+243991800000' },
      recipient: { msisdn: '+243991800000' },
      description: 'Retrait RH',
    });
    assert.equal(res.ok, false);
    assert.equal(res.httpStatus, 400);
    assert.match(res.error ?? '', /method: Champ requis/);
    assert.match(res.error ?? '', /recipient\.msisdn: Format invalide/);

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ code: 'payout_not_enabled', message: 'Payouts désactivés pour ce marchand' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    const res403 = await initializeSasPayPayout(
      { mode: 'live', secretKey: 'sk_live_123' },
      {
        idempotencyKey: '00000000-0000-4000-8000-000000000002',
        amountMinorCdf: BigInt(474000),
        network: 'airtel_cd',
        msisdn: '+243991800000',
        firstName: 'Thomas',
        lastName: 'Zawadi',
        description: 'Retrait RH',
      }
    );
    assert.equal(res403.httpStatus, 403);
    assert.equal(res403.errorCode, 'payout_not_enabled');
    assert.match(res403.error ?? '', /Payouts désactivés/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('SasPay : fetchSasPayMerchantBalances lit data.results paginé et remonte CD + soldes > 0', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      assert.match(String(url), /page_size=100/);
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            count: 29,
            results: [
              { country: 'BJ', currency: 'XOF', available_amount: '0.00', pending_amount: '0.00', is_frozen: false },
              { country: 'XC', currency: 'USD', available_amount: '5.00', pending_amount: '0.00', is_frozen: false },
              { country: 'CD', currency: 'CDF', available_amount: '0.00', pending_amount: '0.00', is_frozen: false },
            ],
          },
          code: 200,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };
    const res = await fetchSasPayMerchantBalances({ mode: 'live', secretKey: 'sk_live_test' });
    assert.equal(res.ok, true);
    assert.deepEqual(res.balances, [
      { country: 'CD', currency: 'CDF', availableAmount: '0.00', pendingAmount: '0.00', isFrozen: false },
      { country: 'XC', currency: 'USD', availableAmount: '5.00', pendingAmount: '0.00', isFrozen: false },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
