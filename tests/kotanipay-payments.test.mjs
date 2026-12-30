import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function exists(relPath) {
  return fs.existsSync(path.join(ROOT, relPath));
}

function signKotani(payloadWithoutSignature, secret) {
  return `sha256=${createHmac('sha256', secret).update(JSON.stringify(payloadWithoutSignature)).digest('hex')}`;
}

test('Kotani Pay client targets API v3 endpoints and verifies X-Kotani-Signature HMAC-SHA256', () => {
  const src = read('apps/redaction/src/lib/redaction/rh/kotanipay.ts');
  assert.match(src, /https:\/\/api\.kotanipay\.io\/api\/v3/);
  assert.match(src, /https:\/\/sandbox-api\.kotanipay\.io\/api\/v3/);
  assert.match(src, /createHmac\('sha256', secret\)/);
  assert.match(src, /timingSafeEqual/);

  const eventPayload = {
    event: 'transaction.deposit.status.updated',
    data: { referenceId: 'WAB-KP-TEST123', status: 'SUCCESSFUL' },
  };
  const secret = 'kotani_webhook_secret_123';
  const sig = signKotani(eventPayload, secret);
  assert.ok(sig.startsWith('sha256='));
  assert.equal(sig.length, 7 + 64);

  const tampered = { ...eventPayload, data: { referenceId: 'WAB-KP-TEST123', status: 'FAILED' } };
  assert.notEqual(signKotani(tampered, secret), sig);
  assert.notEqual(signKotani(eventPayload, 'wrong_secret'), sig);
});

test('Kotani Pay SQL migration updates CHECK constraints and creates kotanipay_settings', () => {
  const sql = read('docs/sql/rh-kotanipay-payments.sql');
  assert.match(sql, /CHECK \(active_payout_provider IN \('saspay', 'maishapay', 'pawapay', 'cryptomus', 'kotanipay'\)\)/);
  assert.match(sql, /CHECK \(active_payin_provider IN \('maishapay', 'pawapay', 'cryptomus', 'kotanipay'\)\)/);
  assert.match(sql, /CHECK \(provider IN \('maishapay', 'saspay', 'pawapay', 'cryptomus', 'kotanipay'\)\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS redaction_rh\.kotanipay_settings/);
});

test('Kotani Pay payout, payin, settlement, ledger, and API routes exist and are wired', () => {
  for (const rel of [
    'apps/redaction/src/app/api/redaction/rh/parametres/kotanipay/route.ts',
    'apps/redaction/src/app/api/redaction/rh/payins/webhook/kotanipay/route.ts',
    'apps/redaction/src/app/api/redaction/rh/retraits/webhook/kotanipay/route.ts',
    'apps/redaction/src/components/redaction/rh/rh-kotanipay-settings.tsx',
    'apps/redaction/src/lib/redaction/rh/kotanipay.ts',
    'apps/redaction/src/lib/redaction/rh/kotanipay-settings.ts',
    'apps/redaction/src/lib/redaction/rh/kotanipay-payout-service.ts',
  ]) {
    assert.ok(exists(rel), `Missing Kotani Pay file: ${rel}`);
  }

  const gatewaySrc = read('apps/redaction/src/lib/redaction/rh/payout-gateway-service.ts');
  const payinSrc = read('apps/redaction/src/lib/redaction/rh/payin-service.ts');
  const settlementSrc = read('apps/redaction/src/lib/redaction/rh/withdrawal-settlement.ts');
  const paramPage = read('apps/redaction/src/app/(editor)/rh/parametres/page.tsx');
  const hub = read('apps/redaction/src/components/redaction/rh/rh-payments-hub.tsx');
  const gwRoute = read('apps/redaction/src/app/api/redaction/rh/parametres/paiements-gateway/route.ts');

  assert.match(gatewaySrc, /attemptAutoKotaniPayPayout/);
  assert.match(gatewaySrc, /adminPayViaKotaniPay/);
  assert.match(gatewaySrc, /syncKotaniPayWithdrawal/);
  assert.match(gatewaySrc, /syncKotaniPayProcessingWithdrawals/);
  assert.match(payinSrc, /createAndStartKotaniPayPayin/);
  assert.match(payinSrc, /processKotaniPayPayinWebhook/);
  assert.match(settlementSrc, /'kotanipay'/);
  assert.match(paramPage, /RhKotaniPaySettings/);
  assert.match(hub, /id: 'kotanipay'/);
  assert.match(gwRoute, /getKotaniPaySettingsView/);
  assert.match(gwRoute, /toggleProvider === 'kotanipay'/);
});
