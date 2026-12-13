import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import {
  checkMaishaPayTransaction,
  fetchMaishaPayMerchantBalances,
  initializeMaishaPayCardPayin,
  initializeMaishaPayMobileMoneyPayin,
  initializeMaishaPayPayout,
  maishapayGatewayMode,
  maishapayNetworkForProvider,
  maskMaishaPayKey,
  normalizeDrcE164Msisdn,
  normalizeMaishaPayStatus,
} from '../apps/redaction/src/lib/redaction/rh/maishapay.ts';

test('MaishaPay : mapping opérateurs RDC, MSISDN +243 et normalisation des statuts', () => {
  assert.equal(maishapayGatewayMode('sandbox'), 0);
  assert.equal(maishapayGatewayMode('live'), 1);

  assert.equal(maishapayNetworkForProvider('airtel'), 'AIRTEL');
  assert.equal(maishapayNetworkForProvider('mpesa'), 'MPESA');
  assert.equal(maishapayNetworkForProvider('orange'), 'ORANGE');
  assert.equal(maishapayNetworkForProvider('africell'), 'AFRICEL');
  assert.equal(maishapayNetworkForProvider('rawbank'), null);

  assert.equal(normalizeDrcE164Msisdn('0991234567'), '+243991234567');
  assert.equal(normalizeDrcE164Msisdn('+243 81 234 5678'), '+243812345678');
  assert.equal(normalizeDrcE164Msisdn('00243891234567'), '+243891234567');
  assert.equal(normalizeDrcE164Msisdn('820000001'), '+243820000001');
  assert.equal(normalizeDrcE164Msisdn('0712345678'), null);

  assert.equal(normalizeMaishaPayStatus(200, 'SUCCESS'), 'paid');
  assert.equal(normalizeMaishaPayStatus(200, 'APPROVED'), 'paid');
  assert.equal(normalizeMaishaPayStatus(202, 'PENDING '), 'pending');
  assert.equal(normalizeMaishaPayStatus(400, 'FAILED'), 'failed');
  assert.equal(normalizeMaishaPayStatus(400, 'DECLINED'), 'failed');
  assert.equal(normalizeMaishaPayStatus(400, null), 'failed');

  assert.equal(maskMaishaPayKey('MP-LIVEPK-kK6yCY09V1j12345'), 'MP-LIVEPK-••••2345');
  assert.equal(maskMaishaPayKey(''), '');
});

test('MaishaPay HTTP client : Payout B2C, Payin v1 M-Pesa, Payin v2 MobileMoney/Card, Verify & Balances', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];

  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const body = JSON.parse(String(init?.body || '{}'));
    calls.push({ url, body });

    if (url.endsWith('/api/b2c/store/transfert/mobilemoney')) {
      return new Response(
        JSON.stringify({
          status_code: 200,
          transactionStatus: 'SUCCESS',
          transactionId: 98765,
          originatingTransactionId: body.transactionReference,
          cost: { amount: 25, frais: 0, total: 25, currency: 'USD' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.endsWith('/api/payment/rest/vers1.0/merchant')) {
      return new Response(
        JSON.stringify({
          status: 200,
          data: {
            transactionReference: body.transactionReference,
            transactionId: '849311',
            statusCode: '200',
            status: 'APPROVED',
            transactionDescription: 'General Payments',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.endsWith('/api/collect/v2/store/mobileMoney')) {
      return new Response(
        JSON.stringify({
          status_code: 202,
          transactionStatus: 'PENDING ',
          transactionId: 554433,
          originatingTransactionId: body.transactionReference,
          order: { cost: { amount: 5000, frais: 150, total: 5150, currency: 'CDF' } },
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.endsWith('/api/collect/v2/store/card')) {
      return new Response(
        JSON.stringify({
          status_code: 202,
          transactionId: 778899,
          originatingTransactionId: body.transactionReference,
          transactionStatus: 'PENDING',
          paymentPage: 'https://marchand.maishapay.online/api/collect/postRedirectionRequest/778899',
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('/api/transaction/rest/v2/check')) {
      return new Response(
        JSON.stringify({
          transaction_type: 'C2B | Collect',
          status_code: 200,
          transactionStatus: 'SUCCESS',
          transactionId: 554433,
          originatingTransactionId: 'WAB-PAY-123',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.endsWith('/api/wallet/balance/report')) {
      return new Response(
        JSON.stringify({
          merchant: 'WAB-INFOS',
          gatewayMode: 'SANDBOX',
          wallet: body.wallet,
          solde: body.currency === 'USD' ? 42.5 : 150000,
          currency: body.currency,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response('{}', { status: 404 });
  };

  try {
    const creds = {
      mode: 'sandbox',
      publicApiKey: 'MP-SBPK-test',
      secretApiKey: 'MP-SBSK-test',
    };

    const payoutRes = await initializeMaishaPayPayout(creds, {
      reference: 'WAB-MP-TEST1',
      amountMinor: BigInt(2500),
      currency: 'USD',
      network: 'AIRTEL',
      phoneE164: '+243991234567',
      customerFullName: 'Jean Test',
      customerEmail: 'jean@wab-infos.com',
      motif: 'Retrait RH',
      callbackUrl: 'https://app.wab-infos.com/api/redaction/rh/retraits/webhook/maishapay',
    });
    assert.equal(payoutRes.ok, true);
    assert.equal(payoutRes.normalizedStatus, 'paid');
    assert.equal(payoutRes.transactionId, '98765');
    assert.equal(calls[0].body.gatewayMode, 0);
    assert.equal(calls[0].body.order.customerEmailAdress, 'jean@wab-infos.com');

    const mpesaPayin = await initializeMaishaPayMobileMoneyPayin(creds, {
      reference: 'WAB-PAY-MPESA1',
      amountMinor: BigInt(1000),
      currency: 'USD',
      network: 'MPESA',
      phoneE164: '+243812345678',
      customerFullName: 'Lecteur Test',
      customerEmail: 'lecteur@wab-infos.com',
      callbackUrl: 'https://app.wab-infos.com/api/redaction/rh/payins/webhook/maishapay',
    });
    assert.equal(mpesaPayin.normalizedStatus, 'paid');
    assert.equal(mpesaPayin.transactionId, '849311');
    assert.ok(calls[1].url.endsWith('/api/payment/rest/vers1.0/merchant'));

    const airtelPayin = await initializeMaishaPayMobileMoneyPayin(creds, {
      reference: 'WAB-PAY-AIRTEL1',
      amountMinor: BigInt(500000),
      currency: 'CDF',
      network: 'AIRTEL',
      phoneE164: '+243991234567',
      customerFullName: 'Lecteur Test',
      customerEmail: 'lecteur@wab-infos.com',
      callbackUrl: 'https://app.wab-infos.com/api/redaction/rh/payins/webhook/maishapay',
    });
    assert.equal(airtelPayin.normalizedStatus, 'pending');
    assert.equal(airtelPayin.transactionId, '554433');
    assert.equal(airtelPayin.feeMinor, BigInt(15000));
    assert.equal(airtelPayin.totalMinor, BigInt(515000));

    const cardPayin = await initializeMaishaPayCardPayin(creds, {
      reference: 'WAB-PAY-CARD1',
      amountMinor: BigInt(1500),
      currency: 'USD',
      customerFullName: 'Lecteur Carte',
      customerPhone: '+243991234567',
      customerEmail: 'carte@wab-infos.com',
      callbackUrl: 'https://app.wab-infos.com/api/redaction/rh/payins/webhook/maishapay',
    });
    assert.equal(cardPayin.normalizedStatus, 'pending');
    assert.equal(
      cardPayin.paymentPageUrl,
      'https://marchand.maishapay.online/api/collect/postRedirectionRequest/778899',
    );

    const checkRes = await checkMaishaPayTransaction(creds, {
      transactionId: 'WAB-PAY-AIRTEL1',
      useRef: true,
    });
    assert.equal(checkRes.normalizedStatus, 'paid');
    assert.ok(calls[4].url.endsWith('/api/transaction/rest/v2/check?useRef=1'));

    const balRes = await fetchMaishaPayMerchantBalances(creds);
    assert.equal(balRes.ok, true);
    assert.equal(balRes.balances.length, 4);
    assert.equal(balRes.balances[0].wallet, 'Transfert');
    assert.equal(balRes.balances[0].currency, 'USD');
    assert.equal(balRes.balances[0].balanceDecimal, 42.5);
    assert.equal(balRes.balances[2].wallet, 'Collect');
    assert.equal(balRes.balances[3].balanceDecimal, 150000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Migration SQL rh-maishapay-payments.sql : schéma valide après rh-saspay-payouts.sql', async () => {
  const mem = new PGlite();
  await mem.exec(`
    CREATE SCHEMA IF NOT EXISTS redaction_rh;
    CREATE TABLE redaction_rh.saspay_settings (id boolean PRIMARY KEY DEFAULT true);
    CREATE TABLE redaction_rh.withdrawals (
      id uuid PRIMARY KEY,
      status varchar(20) NOT NULL DEFAULT 'pending'
    );
    CREATE TABLE redaction_rh.notifications (
      id uuid PRIMARY KEY,
      event_type varchar(40) NOT NULL
    );
  `);

  const sasSql = await readFile(new URL('../docs/sql/rh-saspay-payouts.sql', import.meta.url), 'utf8');
  await mem.exec(sasSql);

  const mpSql = await readFile(new URL('../docs/sql/rh-maishapay-payments.sql', import.meta.url), 'utf8');
  await mem.exec(mpSql);

  const activeCol = await mem.query(
    `SELECT active_payout_provider FROM redaction_rh.saspay_settings`,
  );
  assert.ok(activeCol.rows.length === 0 || activeCol.rows[0].active_payout_provider === 'saspay');

  const mpSettings = await mem.query(
    `SELECT enabled, mode, payin_enabled, public_support_payin_enabled, allow_usd_to_cdf
     FROM redaction_rh.maishapay_settings`,
  );
  assert.equal(mpSettings.rows.length, 1);
  assert.equal(mpSettings.rows[0].mode, 'sandbox');
  assert.equal(mpSettings.rows[0].payin_enabled, true);

  await mem.query(
    `INSERT INTO redaction_rh.payin_transactions (
       id, reference, provider, gateway_mode, source, channel, operator,
       currency, amount_minor, phone, status
     ) VALUES (
       '11111111-1111-1111-1111-111111111111', 'WAB-PAY-TEST01', 'maishapay', 0, 'soutenir', 'MOBILEMONEY', 'airtel',
       'USD', 500, '+243991234567', 'pending'
     )`,
  );
  const payins = await mem.query(`SELECT reference, status, amount_minor FROM redaction_rh.payin_transactions`);
  assert.equal(payins.rows.length, 1);
  assert.equal(payins.rows[0].reference, 'WAB-PAY-TEST01');
  assert.equal(Number(payins.rows[0].amount_minor), 500);
});
