import { createHash, timingSafeEqual } from 'node:crypto';
import type { RhCurrency } from './money';
import { maishapayCallbackBaseUrl } from './maishapay';

export const CRYPTOMUS_BASE_URL = 'https://api.cryptomus.com/v1';

export interface CryptomusCredentials {
  merchantUuid: string;
  paymentApiKey: string;
  payoutApiKey: string;
}

export interface CryptomusNetworkInfo {
  provider: string;
  label: string;
  currency: string;
  network: string;
}

export const CRYPTOMUS_NETWORK_MAP: Record<string, CryptomusNetworkInfo> = {
  usdt_trc20: { provider: 'usdt_trc20', label: 'USDT (TRC-20 / TRON)', currency: 'USDT', network: 'TRON' },
  usdt_bep20: { provider: 'usdt_bep20', label: 'USDT (BEP-20 / BSC)', currency: 'USDT', network: 'BSC' },
  usdt_erc20: { provider: 'usdt_erc20', label: 'USDT (ERC-20 / Ethereum)', currency: 'USDT', network: 'ETH' },
  usdt_ton: { provider: 'usdt_ton', label: 'USDT (TON)', currency: 'USDT', network: 'TON' },
  usdc_bep20: { provider: 'usdc_bep20', label: 'USDC (BEP-20 / BSC)', currency: 'USDC', network: 'BSC' },
  btc: { provider: 'btc', label: 'Bitcoin (BTC)', currency: 'BTC', network: 'BTC' },
  eth: { provider: 'eth', label: 'Ethereum (ETH)', currency: 'ETH', network: 'ETH' },
  ltc: { provider: 'ltc', label: 'Litecoin (LTC)', currency: 'LTC', network: 'LTC' },
  trx: { provider: 'trx', label: 'TRON (TRX)', currency: 'TRX', network: 'TRON' },
  ton: { provider: 'ton', label: 'Toncoin (TON)', currency: 'TON', network: 'TON' },
  sol: { provider: 'sol', label: 'Solana (SOL)', currency: 'SOL', network: 'SOL' },
};

export interface CryptomusBalanceEntry {
  uuid: string;
  currencyCode: string;
  balance: string;
}

export interface CryptomusPaymentResult {
  ok: boolean;
  normalizedStatus: 'pending' | 'paid' | 'failed';
  rawStatus: string;
  uuid: string | null;
  orderId: string | null;
  paymentUrl: string | null;
  message: string;
}

export interface CryptomusPayoutResult {
  ok: boolean;
  normalizedStatus: 'pending' | 'paid' | 'failed';
  rawStatus: string;
  uuid: string | null;
  orderId: string | null;
  txid: string | null;
  message: string;
  httpStatus: number;
}

export function maskCryptomusSecret(secret: string): string {
  const clean = secret.trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function cryptomusCallbackBaseUrl(): string {
  return maishapayCallbackBaseUrl();
}

export function signCryptomusPayload(jsonBody: string, apiKey: string): string {
  const encoded = Buffer.from(jsonBody, 'utf8').toString('base64');
  return createHash('md5').update(`${encoded}${apiKey}`).digest('hex');
}

function safeHexEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a.toLowerCase(), 'utf8');
  const bb = Buffer.from(b.toLowerCase(), 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * Cryptomus signe les webhooks via md5(base64_encode(json_encode($data_without_sign)) + $api_key).
 * Côté PHP, `json_encode` échappe souvent `/` en `\/` : on accepte la forme standard et la forme échappée.
 */
export function verifyCryptomusWebhookSignature(
  payload: Record<string, unknown>,
  apiKey: string,
): boolean {
  if (!apiKey.trim()) return false;
  const incomingSign = typeof payload.sign === 'string' ? payload.sign.trim() : '';
  if (!/^[a-f0-9]{32}$/i.test(incomingSign)) return false;

  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (k !== 'sign') rest[k] = v;
  }

  const compact = JSON.stringify(rest);
  const escapedSlash = compact.replace(/\//g, '\\/');
  const sig1 = signCryptomusPayload(compact, apiKey);
  const sig2 = signCryptomusPayload(escapedSlash, apiKey);
  return safeHexEqual(sig1, incomingSign) || safeHexEqual(sig2, incomingSign);
}

export function cryptomusCurrencyAndNetworkForProvider(
  providerSlug: string,
  fallbackCurrency = 'USDT',
  fallbackNetwork = 'TRON',
): { currency: string; network: string } {
  const key = providerSlug.trim().toLowerCase();
  const entry = CRYPTOMUS_NETWORK_MAP[key];
  if (entry) return { currency: entry.currency, network: entry.network };
  return { currency: fallbackCurrency, network: fallbackNetwork };
}

export function validateCryptoAddress(providerSlug: string, rawAddress: string): boolean {
  const address = rawAddress.trim();
  if (address.length < 20 || address.length > 140) return false;
  if (/[\s\u0000-\u001f\u007f]/.test(address)) return false;

  const slug = providerSlug.trim().toLowerCase();
  if (slug === 'usdt_trc20' || slug === 'trx') {
    return /^T[1-9A-HJ-NP-Za-km-z]{25,40}$/.test(address);
  }
  if (slug === 'usdt_bep20' || slug === 'usdt_erc20' || slug === 'usdc_bep20' || slug === 'eth') {
    return /^0x[a-fA-F0-9]{40}$/.test(address);
  }
  if (slug === 'btc') {
    return /^(?:[13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[a-z0-9]{25,90})$/.test(address);
  }
  if (slug === 'ltc') {
    return /^(?:[LM3][a-km-zA-HJ-NP-Z1-9]{26,33}|ltc1[a-z0-9]{25,90})$/.test(address);
  }
  if (slug === 'ton' || slug === 'usdt_ton') {
    return /^[A-Za-z0-9_-]{40,80}$/.test(address);
  }
  if (slug === 'sol') {
    return /^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(address);
  }
  return /^[A-Za-z0-9:_-]{20,140}$/.test(address);
}

export function normalizeCryptomusPayinStatus(rawStatus: string | null | undefined): 'pending' | 'paid' | 'failed' {
  const status = (rawStatus || '').trim().toLowerCase();
  if (status === 'paid' || status === 'paid_over') return 'paid';
  if (
    status === 'cancel'
    || status === 'fail'
    || status === 'system_fail'
    || status === 'wrong_amount'
    || status === 'refund_paid'
  ) {
    return 'failed';
  }
  return 'pending';
}

export function normalizeCryptomusPayoutStatus(rawStatus: string | null | undefined): 'pending' | 'paid' | 'failed' {
  const status = (rawStatus || '').trim().toLowerCase();
  if (status === 'paid') return 'paid';
  if (status === 'fail' || status === 'cancel' || status === 'system_fail') return 'failed';
  return 'pending';
}

async function cryptomusPost<T>(
  path: string,
  merchantUuid: string,
  apiKey: string,
  payload?: Record<string, unknown>,
): Promise<{ httpStatus: number; ok: boolean; data: T | null; rawMessage: string }> {
  const jsonBody = payload ? JSON.stringify(payload) : '{}';
  const sign = signCryptomusPayload(jsonBody, apiKey);

  const response = await fetch(`${CRYPTOMUS_BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      merchant: merchantUuid.trim(),
      sign,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: jsonBody,
    cache: 'no-store',
  });

  const text = await response.text();
  let parsed: { state?: number; result?: T; message?: string; errors?: Record<string, string[]> } | null = null;
  try {
    parsed = JSON.parse(text) as { state?: number; result?: T; message?: string; errors?: Record<string, string[]> };
  } catch {
    parsed = null;
  }

  let rawMessage = parsed?.message || '';
  if (!rawMessage && parsed?.errors) {
    const firstKey = Object.keys(parsed.errors)[0];
    if (firstKey && Array.isArray(parsed.errors[firstKey]) && parsed.errors[firstKey][0]) {
      rawMessage = `${firstKey}: ${parsed.errors[firstKey][0]}`;
    }
  }
  if (!rawMessage && !response.ok) {
    rawMessage = text.slice(0, 220) || `HTTP ${response.status}`;
  }

  const ok = response.ok && (parsed?.state === undefined || parsed.state === 0) && Boolean(parsed?.result);
  return {
    httpStatus: response.status,
    ok,
    data: parsed?.result ?? null,
    rawMessage,
  };
}

export function formatUsdDecimalFromMinor(amountMinor: bigint, currency: RhCurrency, usdToCdfRate: number): string {
  const safeRate = Number.isFinite(usdToCdfRate) && usdToCdfRate > 0 ? usdToCdfRate : 2800;
  const usd = currency === 'CDF'
    ? (Number(amountMinor) / 100) / safeRate
    : Number(amountMinor) / 100;
  return (Math.round(usd * 100) / 100).toFixed(2);
}

export async function createCryptomusPayment(
  creds: { merchantUuid: string; paymentApiKey: string },
  params: {
    orderId: string;
    amountUsdDecimal: string;
    toCurrency?: string;
    network?: string;
    callbackUrl: string;
    returnUrl?: string;
    successUrl?: string;
    lifetimeSeconds?: number;
  },
): Promise<CryptomusPaymentResult> {
  const payload: Record<string, unknown> = {
    amount: params.amountUsdDecimal,
    currency: 'USD',
    order_id: params.orderId,
    url_callback: params.callbackUrl,
    lifetime: params.lifetimeSeconds ?? 3600,
    is_payment_multiple: true,
  };
  if (params.toCurrency) payload.to_currency = params.toCurrency;
  if (params.network) payload.network = params.network;
  if (params.returnUrl) payload.url_return = params.returnUrl;
  if (params.successUrl) payload.url_success = params.successUrl;

  const res = await cryptomusPost<Record<string, unknown>>(
    '/payment',
    creds.merchantUuid,
    creds.paymentApiKey,
    payload,
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      normalizedStatus: 'failed',
      rawStatus: 'CREATE_ERROR',
      uuid: null,
      orderId: params.orderId,
      paymentUrl: null,
      message: res.rawMessage || 'Création facture Cryptomus impossible.',
    };
  }

  const rawStatus = String(res.data.payment_status ?? res.data.status ?? 'check');
  return {
    ok: true,
    normalizedStatus: normalizeCryptomusPayinStatus(rawStatus),
    rawStatus,
    uuid: res.data.uuid ? String(res.data.uuid) : null,
    orderId: res.data.order_id ? String(res.data.order_id) : params.orderId,
    paymentUrl: res.data.url ? String(res.data.url) : null,
    message: 'Facture Cryptomus générée.',
  };
}

export async function checkCryptomusPayment(
  creds: { merchantUuid: string; paymentApiKey: string },
  query: { uuid?: string | null; orderId?: string | null },
): Promise<CryptomusPaymentResult> {
  const payload: Record<string, unknown> = {};
  if (query.uuid) payload.uuid = query.uuid;
  else if (query.orderId) payload.order_id = query.orderId;

  const res = await cryptomusPost<Record<string, unknown>>(
    '/payment/info',
    creds.merchantUuid,
    creds.paymentApiKey,
    payload,
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      normalizedStatus: 'pending',
      rawStatus: 'CHECK_ERROR',
      uuid: query.uuid ?? null,
      orderId: query.orderId ?? null,
      paymentUrl: null,
      message: res.rawMessage || 'Vérification facture Cryptomus impossible.',
    };
  }

  const rawStatus = String(res.data.payment_status ?? res.data.status ?? 'check');
  return {
    ok: true,
    normalizedStatus: normalizeCryptomusPayinStatus(rawStatus),
    rawStatus,
    uuid: res.data.uuid ? String(res.data.uuid) : (query.uuid ?? null),
    orderId: res.data.order_id ? String(res.data.order_id) : (query.orderId ?? null),
    paymentUrl: res.data.url ? String(res.data.url) : null,
    message: rawStatus,
  };
}

export async function createCryptomusPayout(
  creds: { merchantUuid: string; payoutApiKey: string },
  params: {
    orderId: string;
    amountDecimal: string;
    currency: string;
    network: string;
    address: string;
    isSubtract: boolean;
    callbackUrl: string;
  },
): Promise<CryptomusPayoutResult> {
  const res = await cryptomusPost<Record<string, unknown>>(
    '/payout',
    creds.merchantUuid,
    creds.payoutApiKey,
    {
      amount: params.amountDecimal,
      currency: params.currency,
      order_id: params.orderId,
      address: params.address.trim(),
      is_subtract: params.isSubtract,
      network: params.network,
      url_callback: params.callbackUrl,
    },
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      normalizedStatus: 'failed',
      rawStatus: 'PAYOUT_ERROR',
      uuid: null,
      orderId: params.orderId,
      txid: null,
      message: res.rawMessage || 'Décaissement Cryptomus refusé.',
      httpStatus: res.httpStatus,
    };
  }

  const rawStatus = String(res.data.status ?? 'process');
  return {
    ok: true,
    normalizedStatus: normalizeCryptomusPayoutStatus(rawStatus),
    rawStatus,
    uuid: res.data.uuid ? String(res.data.uuid) : null,
    orderId: params.orderId,
    txid: res.data.txid ? String(res.data.txid) : null,
    message: `Payout Cryptomus (${rawStatus})`,
    httpStatus: res.httpStatus,
  };
}

export async function checkCryptomusPayout(
  creds: { merchantUuid: string; payoutApiKey: string },
  query: { uuid?: string | null; orderId?: string | null },
): Promise<CryptomusPayoutResult> {
  const payload: Record<string, unknown> = {};
  if (query.uuid) payload.uuid = query.uuid;
  else if (query.orderId) payload.order_id = query.orderId;

  const res = await cryptomusPost<Record<string, unknown>>(
    '/payout/info',
    creds.merchantUuid,
    creds.payoutApiKey,
    payload,
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      normalizedStatus: 'pending',
      rawStatus: 'CHECK_ERROR',
      uuid: query.uuid ?? null,
      orderId: query.orderId ?? null,
      txid: null,
      message: res.rawMessage || 'Vérification payout Cryptomus impossible.',
      httpStatus: res.httpStatus,
    };
  }

  const rawStatus = String(res.data.status ?? 'process');
  return {
    ok: true,
    normalizedStatus: normalizeCryptomusPayoutStatus(rawStatus),
    rawStatus,
    uuid: res.data.uuid ? String(res.data.uuid) : (query.uuid ?? null),
    orderId: query.orderId ?? null,
    txid: res.data.txid ? String(res.data.txid) : null,
    message: rawStatus,
    httpStatus: res.httpStatus,
  };
}

export async function fetchCryptomusBalance(
  creds: { merchantUuid: string; paymentApiKey: string },
): Promise<{ ok: boolean; balances: CryptomusBalanceEntry[]; error?: string }> {
  if (!creds.merchantUuid.trim() || !creds.paymentApiKey.trim()) {
    return { ok: false, balances: [], error: 'Merchant UUID ou Payment API Key manquant.' };
  }

  const res = await cryptomusPost<Array<Record<string, unknown>>>(
    '/balance',
    creds.merchantUuid,
    creds.paymentApiKey,
    {},
  );

  if (!res.ok || !Array.isArray(res.data)) {
    return {
      ok: false,
      balances: [],
      error: res.rawMessage || 'Lecture des soldes Cryptomus impossible.',
    };
  }

  const balances: CryptomusBalanceEntry[] = [];
  for (const group of res.data) {
    const balanceObj = group?.balance as Record<string, unknown> | undefined;
    const merchantWallets = Array.isArray(balanceObj?.merchant) ? balanceObj.merchant : [];
    for (const wallet of merchantWallets) {
      if (!wallet || typeof wallet !== 'object') continue;
      const w = wallet as Record<string, unknown>;
      balances.push({
        uuid: String(w.uuid ?? ''),
        currencyCode: String(w.currency_code ?? ''),
        balance: String(w.balance ?? '0'),
      });
    }
  }

  return { ok: true, balances };
}

export async function testCryptomusConnection(creds: CryptomusCredentials): Promise<{
  ok: boolean;
  paymentOk: boolean;
  payoutOk: boolean;
  balances: CryptomusBalanceEntry[];
  payoutServicesCount: number;
  error?: string;
}> {
  const balanceRes = await fetchCryptomusBalance({
    merchantUuid: creds.merchantUuid,
    paymentApiKey: creds.paymentApiKey,
  });

  let payoutOk = false;
  let payoutServicesCount = 0;
  let payoutErr = '';

  if (creds.payoutApiKey.trim()) {
    const payoutRes = await cryptomusPost<Array<Record<string, unknown>>>(
      '/payout/services',
      creds.merchantUuid,
      creds.payoutApiKey,
      {},
    );
    payoutOk = payoutRes.ok && Array.isArray(payoutRes.data);
    payoutServicesCount = Array.isArray(payoutRes.data) ? payoutRes.data.length : 0;
    if (!payoutOk) payoutErr = payoutRes.rawMessage;
  }

  const error = [balanceRes.error, payoutErr].filter(Boolean).join(' · ') || undefined;
  return {
    ok: balanceRes.ok && (!creds.payoutApiKey.trim() || payoutOk),
    paymentOk: balanceRes.ok,
    payoutOk,
    balances: balanceRes.balances,
    payoutServicesCount,
    error,
  };
}
