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

test('MaishaPay HTTP 403 errors object : extrait le détail lisible (Solde insuffisant)', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        status_code: 403,
        title: 'Insufficient Balance',
        errors: { 'total amount': 'Solde insuffisant. Disponible: 0.00, Requis: 2.09' },
      }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    );

  try {
    const res = await initializeMaishaPayPayout(
      { mode: 'sandbox', publicApiKey: 'MP-SBPK-test', secretApiKey: 'MP-SBSK-test' },
      {
        reference: 'WAB-MP-ERR403',
        amountMinor: BigInt(200),
        currency: 'USD',
        network: 'AIRTEL',
        phoneE164: '+243991234567',
        motif: 'Test',
      },
    );
    assert.equal(res.ok, false);
    assert.equal(res.normalizedStatus, 'failed');
    assert.equal(res.message, 'Solde insuffisant. Disponible: 0.00, Requis: 2.09');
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

test('Requêtes SQL MaishaPay/pawaPay sur schéma réel (collaborators sans email/full_name, COALESCE nul, audit varchar(30))', async () => {
  const mem = new PGlite();
  await mem.exec(`
    CREATE SCHEMA IF NOT EXISTS redaction_rh;
    CREATE TABLE redaction_rh.collaborators (
      id uuid PRIMARY KEY,
      first_name varchar(100) NOT NULL,
      last_name varchar(100) NOT NULL,
      job_title varchar(150) NOT NULL,
      team varchar(150) NOT NULL,
      contract_status varchar(100) NOT NULL,
      archived boolean NOT NULL DEFAULT false,
      version integer NOT NULL DEFAULT 1
    );
    CREATE TABLE redaction_rh.payout_methods (
      id uuid PRIMARY KEY,
      collaborator_id uuid NOT NULL,
      kind varchar(20) NOT NULL,
      provider varchar(40) NOT NULL,
      account_name varchar(120) NOT NULL,
      account_number varchar(60) NOT NULL,
      currency varchar(3) NOT NULL,
      active boolean NOT NULL DEFAULT true,
      is_default boolean NOT NULL DEFAULT false,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE redaction_rh.audit_log (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      actor_email varchar(320) NOT NULL,
      action varchar(30) NOT NULL,
      collaborator_id uuid NOT NULL,
      withdrawal_id uuid,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE redaction_rh.withdrawals (
      id uuid PRIMARY KEY,
      collaborator_id uuid NOT NULL,
      idempotency_key uuid NOT NULL,
      requester_email varchar(320) NOT NULL,
      currency varchar(3) NOT NULL,
      amount_minor bigint NOT NULL,
      method varchar(20) NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'pending',
      decision_note varchar(500) NOT NULL DEFAULT '',
      payment_date date,
      payment_reference varchar(150),
      payout_method_id uuid,
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE redaction_rh.saspay_settings (id boolean PRIMARY KEY DEFAULT true);
    CREATE TABLE redaction_rh.notifications (id uuid PRIMARY KEY, event_type varchar(40) NOT NULL);
  `);
  const sasSql = await readFile(new URL('../docs/sql/rh-saspay-payouts.sql', import.meta.url), 'utf8');
  await mem.exec(sasSql);
  const mpSql = await readFile(new URL('../docs/sql/rh-maishapay-payments.sql', import.meta.url), 'utf8');
  await mem.exec(mpSql);

  const collabId = '11111111-1111-1111-1111-111111111111';
  const pmId = '22222222-2222-2222-2222-222222222222';
  const wId = '33333333-3333-3333-3333-333333333333';
  const payinId = '44444444-4444-4444-4444-444444444444';

  await mem.query(
    `INSERT INTO redaction_rh.collaborators (id, first_name, last_name, job_title, team, contract_status)
     VALUES ($1, 'Thomas', 'Zawadi', 'Journaliste', 'Rédaction', 'Actif')`,
    [collabId],
  );
  await mem.query(
    `INSERT INTO redaction_rh.payout_methods (id, collaborator_id, kind, provider, account_name, account_number, currency, active, is_default)
     VALUES ($1, $2, 'mobile_money', 'airtel', 'Thomas Zawadi', '+243991234567', 'USD', true, true)`,
    [pmId, collabId],
  );
  await mem.query(
    `INSERT INTO redaction_rh.withdrawals (id, collaborator_id, idempotency_key, requester_email, currency, amount_minor, method, status, payout_method_id)
     VALUES ($1, $2, $1, 'thomas@wab-infos.com', 'USD', 200, 'mobile_money', 'pending', $3)`,
    [wId, collabId, pmId],
  );

  // Reproduit exactement le SELECT + UPDATE COALESCE($9::uuid) + INSERT audit_log varchar(30)
  const wSel = await mem.query(
    `SELECT w.id, w.collaborator_id, w.requester_email, w.currency, w.amount_minor::text, w.requested_amount_minor::text,
            w.method, w.status, w.version, w.payout_method_id,
            trim(concat_ws(' ', c.first_name, c.last_name)) AS full_name,
            w.requester_email AS email
     FROM redaction_rh.withdrawals w
     JOIN redaction_rh.collaborators c ON c.id = w.collaborator_id
     WHERE w.id = $1`,
    [wId],
  );
  assert.equal(wSel.rows[0].full_name, 'Thomas Zawadi');
  assert.equal(wSel.rows[0].email, 'thomas@wab-infos.com');

  await mem.query(
    `UPDATE redaction_rh.withdrawals
     SET requested_amount_minor = COALESCE(requested_amount_minor, amount_minor),
         amount_minor = $2,
         payout_method_id = COALESCE($9::uuid, payout_method_id),
         status = 'processing',
         payout_provider = 'maishapay',
         provider_payout_id = $3::varchar,
         provider_status = 'PENDING',
         provider_error = NULL,
         disbursed_currency = $4::varchar,
         disbursed_amount_minor = $5::bigint,
         fx_rate_used = $6::numeric,
         decision_note = COALESCE(NULLIF($7::text, ''), decision_note),
         version = $8,
         updated_at = now()
     WHERE id = $1`,
    [wId, '200', 'WAB-MP-TEST', 'USD', '200', null, '', 2, null],
  );

  for (const act of [
    'withdrawal_mp_auto_init',
    'withdrawal_mp_init',
    'withdrawal_mp_paid',
    'withdrawal_mp_pend',
    'withdrawal_mp_reject',
    'withdrawal_pp_auto_init',
    'withdrawal_pp_init',
    'withdrawal_pp_paid',
    'withdrawal_pp_pend',
    'withdrawal_pp_reject',
  ]) {
    assert.ok(act.length <= 30, `Action trop longue (${act.length}): ${act}`);
    await mem.query(
      `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id) VALUES ($1, $2, $3, $4)`,
      ['admin@wab-infos.com', act, collabId, wId],
    );
  }

  // Reproduit exactement UPDATE payin_transactions avec paramètres nullables typés
  await mem.query(
    `INSERT INTO redaction_rh.payin_transactions (id, reference, provider, gateway_mode, source, channel, operator, currency, amount_minor, phone, status)
     VALUES ($1, 'WAB-PAY-NULLTEST', 'maishapay', 0, 'admin_rh', 'MOBILEMONEY', 'airtel', 'USD', 100, '+243991234567', 'pending')`,
    [payinId],
  );
  const payinUpd = await mem.query(
    `UPDATE redaction_rh.payin_transactions
     SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
         payment_page_url = COALESCE($3::text, payment_page_url),
         status = $4::varchar,
         provider_status = $5::varchar,
         provider_error = $6::varchar,
         fee_minor = COALESCE($7::bigint, fee_minor),
         total_minor = COALESCE($8::bigint, total_minor),
         paid_at = CASE WHEN $4::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
         updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [payinId, null, null, 'failed', 'FAILED', 'Erreur test', null, null],
  );
  assert.equal(payinUpd.rows[0].status, 'failed');
});
