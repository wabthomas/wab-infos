import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function exists(relPath) {
  return fs.existsSync(path.join(ROOT, relPath));
}

function signCryptomus(jsonBody, apiKey) {
  const b64 = Buffer.from(jsonBody, 'utf8').toString('base64');
  return createHash('md5').update(`${b64}${apiKey}`).digest('hex');
}

test('Cryptomus client signs payloads with md5(base64(json) + apiKey) and verifies PHP slash-escaped webhooks', () => {
  const src = read('apps/redaction/src/lib/redaction/rh/cryptomus.ts');
  assert.match(src, /https:\/\/api\.cryptomus\.com\/v1/);
  assert.match(src, /createHash\('md5'\)\.update\(`\$\{encoded\}\$\{apiKey\}`\)\.digest\('hex'\)/);
  assert.match(src, /replace\(\/\\\/\/g,\s*'\\\\\/'\)/);
  assert.match(src, /timingSafeEqual/);

  // Verify mathematical consistency with Cryptomus spec
  const sample = {
    type: 'payment',
    uuid: '12345678-1234-1234-1234-1234567890ab',
    order_id: 'WAB-CM-ABC123',
    status: 'paid',
    url: 'https://pay.cryptomus.com/pay/test',
  };
  const apiKey = 'test_payment_secret_key';
  const compact = JSON.stringify(sample);
  const slashEscaped = compact.replace(/\//g, '\\/');
  const sigCompact = signCryptomus(compact, apiKey);
  const sigEscaped = signCryptomus(slashEscaped, apiKey);
  assert.equal(sigCompact.length, 32);
  assert.equal(sigEscaped.length, 32);
  assert.notEqual(sigCompact, sigEscaped);
});

test('Cryptomus SQL migration updates all CHECK constraints, widens account_number, and creates cryptomus_settings', () => {
  const sql = read('docs/sql/rh-cryptomus-payments.sql');
  assert.match(sql, /CHECK \(active_payout_provider IN \('saspay', 'maishapay', 'pawapay', 'cryptomus'\)\)/);
  assert.match(sql, /CHECK \(active_payin_provider IN \('maishapay', 'pawapay', 'cryptomus'\)\)/);
  assert.match(sql, /CHECK \(provider IN \('maishapay', 'saspay', 'pawapay', 'cryptomus'\)\)/);
  assert.match(sql, /CHECK \(channel IN \('MOBILEMONEY', 'CARD', 'CRYPTO'\)\)/);
  assert.match(sql, /ALTER COLUMN account_number TYPE varchar\(140\)/);
  assert.match(sql, /CHECK \(kind IN \('mobile_money', 'bank', 'crypto'\)\)/);
  assert.match(sql, /CHECK \(method IN \('mobile_money', 'virement', 'especes', 'crypto', 'autre'\)\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS redaction_rh\.cryptomus_settings/);
});

test('Payout methods & withdrawals support crypto wallets and cryptomus routing', () => {
  const payoutsSrc = read('apps/redaction/src/lib/redaction/rh/payouts.ts');
  const withdrawalsSrc = read('apps/redaction/src/lib/redaction/rh/withdrawals.ts');
  const gatewaySrc = read('apps/redaction/src/lib/redaction/rh/payout-gateway-service.ts');
  const payinSrc = read('apps/redaction/src/lib/redaction/rh/payin-service.ts');
  const settlementSrc = read('apps/redaction/src/lib/redaction/rh/withdrawal-settlement.ts');

  assert.match(payoutsSrc, /export type PayoutKind = 'mobile_money' \| 'bank' \| 'crypto'/);
  assert.match(payoutsSrc, /export const CRYPTO_PROVIDERS/);
  assert.match(payoutsSrc, /validateCryptoAddress/);

  assert.match(withdrawalsSrc, /export type WithdrawalMethod = 'mobile_money' \| 'virement' \| 'especes' \| 'crypto' \| 'autre'/);
  assert.match(withdrawalsSrc, /method === 'crypto' \? 'crypto'/);
  assert.match(withdrawalsSrc, /cryptomus/);

  assert.match(gatewaySrc, /attemptAutoCryptomusPayout/);
  assert.match(gatewaySrc, /adminPayViaCryptomus/);
  assert.match(gatewaySrc, /syncCryptomusWithdrawal/);
  assert.match(gatewaySrc, /syncCryptomusProcessingWithdrawals/);

  assert.match(payinSrc, /export type PayinChannel = 'MOBILEMONEY' \| 'CARD' \| 'CRYPTO'/);
  assert.match(payinSrc, /createAndStartCryptomusPayin/);
  assert.match(payinSrc, /processCryptomusPayinWebhook/);

  assert.match(settlementSrc, /provider: 'maishapay' \| 'pawapay' \| 'cryptomus'/);
});

test('Cryptomus API routes, webhooks, and RH settings UI exist and are wired', () => {
  for (const rel of [
    'apps/redaction/src/app/api/redaction/rh/parametres/cryptomus/route.ts',
    'apps/redaction/src/app/api/redaction/rh/payins/webhook/cryptomus/route.ts',
    'apps/redaction/src/app/api/redaction/rh/retraits/webhook/cryptomus/route.ts',
    'apps/redaction/src/components/redaction/rh/rh-cryptomus-settings.tsx',
    'apps/redaction/src/lib/redaction/rh/cryptomus-settings.ts',
    'apps/redaction/src/lib/redaction/rh/cryptomus-payout-service.ts',
  ]) {
    assert.ok(exists(rel), `Missing Cryptomus file: ${rel}`);
  }

  const paramPage = read('apps/redaction/src/app/(editor)/rh/parametres/page.tsx');
  assert.match(paramPage, /RhCryptomusSettings/);
  assert.match(paramPage, /mobile-money-cryptomus/);

  const hub = read('apps/redaction/src/components/redaction/rh/rh-payments-hub.tsx');
  assert.match(hub, /id: 'cryptomus'/);

  const gwRoute = read('apps/redaction/src/app/api/redaction/rh/parametres/paiements-gateway/route.ts');
  assert.match(gwRoute, /getCryptomusSettingsView/);
  assert.match(gwRoute, /toggleProvider === 'cryptomus'/);
});
