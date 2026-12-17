import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import {
  checkPawaPayDeposit,
  checkPawaPayPayout,
  fetchPawaPayWalletBalances,
  formatPawaPayAmount,
  initializePawaPayDeposit,
  initializePawaPayPayout,
  maskPawaPayToken,
  normalizeDrcPawaPayMsisdn,
  normalizePawaPayStatus,
  pawapayBaseUrl,
  pawapayCorrespondentForProvider,
  sanitizePawaPayCustomerMessage,
} from '../apps/redaction/src/lib/redaction/rh/pawapay.ts';

test('pawaPay : URLs sandbox/live, correspondants COD, MSISDN 243..., formats montants et statuts', () => {
  assert.equal(pawapayBaseUrl('sandbox'), 'https://api.sandbox.pawapay.io');
  assert.equal(pawapayBaseUrl('live'), 'https://api.pawapay.io');

  assert.equal(pawapayCorrespondentForProvider('mpesa'), 'VODACOM_MPESA_COD');
  assert.equal(pawapayCorrespondentForProvider('airtel'), 'AIRTEL_COD');
  assert.equal(pawapayCorrespondentForProvider('orange'), 'ORANGE_COD');
  assert.equal(pawapayCorrespondentForProvider('africell'), null);

  assert.equal(normalizeDrcPawaPayMsisdn('+243 99 123 4567'), '243991234567');
  assert.equal(normalizeDrcPawaPayMsisdn('0812345678'), '243812345678');
  assert.equal(normalizeDrcPawaPayMsisdn('00243891234567'), '243891234567');
  assert.equal(normalizeDrcPawaPayMsisdn('0712345678'), null);

  // Vodacom M-Pesa COD en CDF n'accepte aucune décimale ; Airtel/Orange/USD acceptent 2 décimales.
  assert.equal(formatPawaPayAmount(BigInt(500000), 'CDF', 'VODACOM_MPESA_COD'), '5000');
  assert.equal(formatPawaPayAmount(BigInt(500000), 'CDF', 'AIRTEL_COD'), '5000.00');
  assert.equal(formatPawaPayAmount(BigInt(1250), 'USD', 'VODACOM_MPESA_COD'), '12.50');

  assert.equal(sanitizePawaPayCustomerMessage('Soutien média Wab-infos!'), 'Soutien media Wab info');
  assert.equal(sanitizePawaPayCustomerMessage('ok', 'Wab infos'), 'Wab infos');

  assert.equal(normalizePawaPayStatus('COMPLETED'), 'paid');
  assert.equal(normalizePawaPayStatus('ACCEPTED'), 'pending');
  assert.equal(normalizePawaPayStatus('SUBMITTED'), 'pending');
  assert.equal(normalizePawaPayStatus('FAILED'), 'failed');
  assert.equal(normalizePawaPayStatus('REJECTED'), 'failed');

  assert.equal(maskPawaPayToken('eyJhbGciOiJIUzI1NiIs1234'), 'eyJhbGci••••1234');
});

test('pawaPay HTTP client v2 : Deposits, Payouts, Checks et Wallet Balances', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];

  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method || 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    requests.push({ url, method, body, auth: init?.headers && 'Authorization' in init.headers ? init.headers.Authorization : '' });

    if (url.endsWith('/v2/payouts') && method === 'POST') {
      return new Response(
        JSON.stringify({ payoutId: body.payoutId, status: 'ACCEPTED', created: '2026-12-13T11:00:00Z' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.endsWith('/v2/deposits') && method === 'POST') {
      return new Response(
        JSON.stringify({ depositId: body.depositId, status: 'ACCEPTED', created: '2026-12-13T11:01:00Z' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('/v2/payouts/') && method === 'GET') {
      return new Response(
        JSON.stringify({
          status: 'FOUND',
          data: { payoutId: 'pp-1', status: 'COMPLETED', providerTransactionId: 'MNO-991' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('/v2/deposits/') && method === 'GET') {
      return new Response(
        JSON.stringify({
          status: 'FOUND',
          data: {
            depositId: 'dep-1',
            status: 'FAILED',
            failureReason: { failureCode: 'INSUFFICIENT_BALANCE', failureMessage: 'Solde insuffisant' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('/v2/wallet-balances') && method === 'GET') {
      return new Response(
        JSON.stringify({
          balances: [
            { country: 'COD', balance: '125.50', currency: 'USD' },
            { country: 'COD', balance: '350000.00', currency: 'CDF' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response('{}', { status: 404 });
  };

  try {
    const creds = { mode: 'sandbox', apiToken: 'pp_sb_token_test' };

    const payout = await initializePawaPayPayout(creds, {
      payoutId: '11111111-1111-1111-1111-111111111111',
      amountMinor: BigInt(150000),
      currency: 'CDF',
      correspondent: 'VODACOM_MPESA_COD',
      phoneMsisdn: '243812345678',
      customerMessage: 'Retrait RH 1500 CDF',
    });
    assert.equal(payout.ok, true);
    assert.equal(payout.normalizedStatus, 'pending');
    assert.equal(requests[0].auth, 'Bearer pp_sb_token_test');
    assert.equal(requests[0].body.amount, '1500');
    assert.equal(requests[0].body.recipient.accountDetails.provider, 'VODACOM_MPESA_COD');
    assert.equal(requests[0].body.recipient.accountDetails.phoneNumber, '243812345678');

    const deposit = await initializePawaPayDeposit(creds, {
      depositId: '22222222-2222-2222-2222-222222222222',
      amountMinor: BigInt(1000),
      currency: 'USD',
      correspondent: 'AIRTEL_COD',
      phoneMsisdn: '243991234567',
      customerMessage: 'Soutien Wab infos',
    });
    assert.equal(deposit.ok, true);
    assert.equal(deposit.normalizedStatus, 'pending');
    assert.equal(requests[1].body.amount, '10.00');
    assert.equal(requests[1].body.payer.accountDetails.provider, 'AIRTEL_COD');

    const payoutCheck = await checkPawaPayPayout(creds, 'pp-1');
    assert.equal(payoutCheck.normalizedStatus, 'paid');
    assert.equal(payoutCheck.providerTransactionId, 'MNO-991');

    const depositCheck = await checkPawaPayDeposit(creds, 'dep-1');
    assert.equal(depositCheck.normalizedStatus, 'failed');
    assert.equal(depositCheck.message, 'Solde insuffisant');

    const balances = await fetchPawaPayWalletBalances(creds);
    assert.equal(balances.ok, true);
    assert.equal(balances.balances.length, 2);
    assert.equal(balances.balances[0].balanceDecimal, 125.5);
    assert.equal(balances.balances[1].currency, 'CDF');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Migration SQL rh-pawapay-payments.sql : sélection pawaPay & schéma valide', async () => {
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
  const ppSql = await readFile(new URL('../docs/sql/rh-pawapay-payments.sql', import.meta.url), 'utf8');
  await mem.exec(ppSql);

  await mem.query(
    `INSERT INTO redaction_rh.saspay_settings (id, active_payout_provider, active_payin_provider)
     VALUES (true, 'pawapay', 'pawapay')
     ON CONFLICT (id) DO UPDATE SET active_payout_provider = 'pawapay', active_payin_provider = 'pawapay'`,
  );

  const row = await mem.query(`SELECT active_payout_provider, active_payin_provider FROM redaction_rh.saspay_settings`);
  assert.equal(row.rows[0].active_payout_provider, 'pawapay');
  assert.equal(row.rows[0].active_payin_provider, 'pawapay');

  await mem.query(
    `INSERT INTO redaction_rh.payin_transactions (
       id, reference, provider, gateway_mode, source, channel, operator,
       currency, amount_minor, phone, status
     ) VALUES (
       '33333333-3333-3333-3333-333333333333', 'WAB-PP-TEST01', 'pawapay', 0, 'soutenir', 'MOBILEMONEY', 'airtel',
       'USD', 1000, '243991234567', 'pending'
     )`,
  );
  const payins = await mem.query(`SELECT provider, reference FROM redaction_rh.payin_transactions`);
  assert.equal(payins.rows[0].provider, 'pawapay');

  // Reproduit exactement INSERT + UPDATE de createAndStartPawaPayPayin (évite tout 42P08 sur $1 uuid/varchar)
  const ppDepId = '44444444-4444-4444-4444-444444444444';
  await mem.query(
    `INSERT INTO redaction_rh.payin_transactions (
       id, reference, provider, gateway_mode, source, channel, operator,
       currency, amount_minor, phone, customer_name, customer_email, motif,
       provider_tx_id, status, created_by
     ) VALUES ($1::uuid, $2::varchar, 'pawapay', $3::smallint, $4::varchar, 'MOBILEMONEY', $5::varchar, $6::varchar, $7::bigint, $8::varchar, $9::varchar, $10::varchar, $11::varchar, $13::varchar, 'pending', $12::varchar)`,
    [ppDepId, 'WAB-PP-E2E01', 0, 'admin_rh', 'airtel', 'USD', 200, '243991234567', 'Admin', 'admin@wab-infos.com', 'Collect Wab infos', 'admin@wab-infos.com', ppDepId],
  );
  const ppUpdated = await mem.query(
    `UPDATE redaction_rh.payin_transactions
     SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
         status = $3::varchar,
         provider_status = $4::varchar,
         provider_error = $5::varchar,
         paid_at = CASE WHEN $3::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
         updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [ppDepId, ppDepId, 'paid', 'COMPLETED', null],
  );
  assert.equal(ppUpdated.rows[0].status, 'paid');
  assert.equal(ppUpdated.rows[0].provider_tx_id, ppDepId);
});

test('pawaPay 401 AUTHENTICATION_ERROR : message explicite Live vs Sandbox et nettoyage Bearer', async () => {
  const originalFetch = globalThis.fetch;
  let capturedAuth = '';
  globalThis.fetch = async (_input, init) => {
    capturedAuth = String(init?.headers && 'Authorization' in init.headers ? init.headers.Authorization : '');
    return new Response(
      JSON.stringify({
        failureReason: {
          failureCode: 'AUTHENTICATION_ERROR',
          failureMessage: 'The API token in the request is invalid.',
        },
      }),
      { status: 401, headers: { 'Content-Type': 'application/json' } },
    );
  };
  try {
    const res = await fetchPawaPayWalletBalances({ mode: 'live', apiToken: 'Bearer fake_sb_token' });
    assert.equal(res.ok, false);
    assert.equal(capturedAuth, 'Bearer fake_sb_token');
    assert.ok(res.error?.includes('LIVE'));
    assert.ok(res.error?.includes('Sandbox'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Grand livre withdrawals : requête SQL valide sur le schéma réel (updated_at, payment_date_ymd)', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const db = new PGlite();
  try {
    await db.exec(readFileSync(resolve('docs/sql/rh-initial.sql'), 'utf8'));
    await db.exec(readFileSync(resolve('docs/sql/rh-account-links.sql'), 'utf8'));
    await db.exec(readFileSync(resolve('docs/sql/rh-roles.sql'), 'utf8'));
    await db.exec(readFileSync(resolve('docs/sql/rh-remunerations.sql'), 'utf8'));
    await db.exec(readFileSync(resolve('docs/sql/rh-retraits.sql'), 'utf8'));
    await db.exec(readFileSync(resolve('docs/sql/rh-payouts-attendance.sql'), 'utf8'));
    await db.exec(readFileSync(resolve('docs/sql/rh-notifications.sql'), 'utf8'));
    await db.exec(readFileSync(resolve('docs/sql/rh-saspay-payouts.sql'), 'utf8'));
    await db.exec(readFileSync(resolve('docs/sql/rh-maishapay-payments.sql'), 'utf8'));
    await db.exec(readFileSync(resolve('docs/sql/rh-pawapay-payments.sql'), 'utf8'));
    const ledgerSrc = readFileSync(resolve('apps/redaction/src/lib/redaction/rh/financial-ledger.ts'), 'utf8');
    const sqlMatch = ledgerSrc.match(/`SELECT w\.id::text[\s\S]*?LIMIT 1500`/);
    assert.ok(sqlMatch, 'requête withdrawals présente dans financial-ledger.ts');
    assert.doesNotMatch(ledgerSrc, /w\.decided_at/, 'w.decided_at ne doit pas être interrogé');

    const collabId = '11111111-1111-4111-8111-111111111111';
    const wId = '22222222-2222-4222-8222-222222222222';
    await db.query(
      `INSERT INTO redaction_rh.collaborators (id,first_name,last_name,job_title,team,contract_status) VALUES ($1,'Thomas','Zawadi','Journaliste','Rédaction','Salarié')`,
      [collabId],
    );
    await db.query(
      `INSERT INTO redaction_rh.withdrawals (id,collaborator_id,idempotency_key,requester_email,currency,amount_minor,method,status,payment_date,payment_reference,payout_provider,provider_status,disbursed_currency,disbursed_amount_minor)
       VALUES ($1,$2,'33333333-3333-4333-8333-333333333333','t@wab.cd','USD',200,'mobile_money','paid','2026-12-17','RH-DA9AF253','pawapay','COMPLETED','USD',200)`,
      [wId, collabId],
    );
    const sql = sqlMatch[0].slice(1, -1);
    const res = await db.query(sql, ['all', '2026-12-01', '2026-12-31']);
    assert.equal(res.rows.length, 1);
    assert.equal(res.rows[0].payment_date_ymd, '2026-12-17');
    assert.equal(res.rows[0].payout_provider, 'pawapay');
  } finally {
    await db.close();
  }
});
