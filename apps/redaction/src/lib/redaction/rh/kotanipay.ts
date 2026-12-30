import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RhCurrency } from './money';

export type KotaniPayMode = 'sandbox' | 'live';

export interface KotaniPayCredentials {
  mode: KotaniPayMode;
  apiKey: string;
  walletId: string;
  webhookSecret?: string;
}

export interface KotaniPayFiatWallet {
  id: string;
  name: string;
  currency: string;
  country: string;
  balance: number;
  depositBalance: number;
  status: string;
}

export interface KotaniPayWalletCheckResult {
  ok: boolean;
  wallets: KotaniPayFiatWallet[];
  error?: string;
}

export interface KotaniPayTxResult {
  ok: boolean;
  providerTxId: string | null;
  referenceId: string | null;
  rawStatus: string;
  normalizedStatus: 'pending' | 'paid' | 'failed';
  error?: string;
  httpStatus?: number;
}

export function kotanipayBaseUrl(mode: KotaniPayMode): string {
  return mode === 'live'
    ? 'https://api.kotanipay.io/api/v3'
    : 'https://sandbox-api.kotanipay.io/api/v3';
}

export function maskKotaniPaySecret(secret: string | null | undefined): string {
  const s = (secret ?? '').trim();
  if (!s) return '';
  if (s.length <= 10) return '••••••••';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

/**
 * Normalise un numéro RDC (081..., 24381..., +24381...) ou international E.164 pour Kotani Pay.
 */
export function normalizeDrcKotaniPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D+/g, '');
  if (!digits) return null;

  if (digits.startsWith('243') && digits.length === 12) {
    return `+${digits}`;
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return `+243${digits.slice(1)}`;
  }
  if (digits.length === 9 && /^[89]/.test(digits)) {
    return `+243${digits}`;
  }
  if (trimmed.startsWith('+') && digits.length >= 9 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export function kotanipayNetworkForProvider(provider: string | null | undefined): string {
  const p = (provider ?? '').trim().toLowerCase();
  if (p.includes('airtel')) return 'AIRTEL';
  if (p.includes('orange')) return 'ORANGE';
  if (p.includes('africell')) return 'AFRICELL';
  if (p.includes('mtn')) return 'MTN';
  if (p.includes('vodacom') || p.includes('mpesa') || p.includes('m-pesa')) return 'MPESA';
  return 'MPESA';
}

export function mapKotaniPayStatus(rawStatus: unknown): 'pending' | 'paid' | 'failed' {
  const s = typeof rawStatus === 'string' ? rawStatus.trim().toUpperCase() : '';
  if (!s) return 'pending';
  if (s === 'SUCCESSFUL' || s === 'SUCCESS' || s === 'COMPLETED' || s === 'PAID') {
    return 'paid';
  }
  if (
    s === 'FAILED' ||
    s === 'CANCELLED' ||
    s === 'CANCELED' ||
    s === 'REJECTED' ||
    s === 'EXPIRED' ||
    s === 'REVERSED'
  ) {
    return 'failed';
  }
  return 'pending';
}

function safeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Vérifie l’en-tête `X-Kotani-Signature` (HMAC-SHA256 avec préfixe optionnel `sha256=`).
 * Calcule le HMAC sur le payload JSON sans la propriété `signature`, avec repli sur le corps brut.
 */
export function verifyKotaniPayWebhookSignature(
  rawBody: string,
  headerSignature: string | null | undefined,
  webhookSecret: string | null | undefined,
): boolean {
  const secret = (webhookSecret ?? '').trim();
  if (!secret) return true;

  let parsedBody: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(rawBody);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      parsedBody = parsed as Record<string, unknown>;
    }
  } catch {
    parsedBody = null;
  }

  const bodySig = typeof parsedBody?.signature === 'string' ? parsedBody.signature.trim() : '';
  const candidateRaw = (headerSignature?.trim() || bodySig).trim();
  if (!candidateRaw) return false;

  const normalizedCandidate = candidateRaw.replace(/^sha256=/i, '');
  if (!/^[a-f0-9]{64}$/i.test(normalizedCandidate)) return false;

  const candidatesToSign: string[] = [];
  if (parsedBody) {
    const unsigned = { ...parsedBody };
    delete unsigned.signature;
    candidatesToSign.push(JSON.stringify(unsigned));
  }
  if (rawBody.trim()) {
    candidatesToSign.push(rawBody);
  }

  return candidatesToSign.some((payload) => {
    const digest = createHmac('sha256', secret).update(payload).digest('hex');
    return safeHexEqual(digest, normalizedCandidate);
  });
}

function authHeaders(apiKey: string): Record<string, string> {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey.trim()}`,
  };
}

function extractKotaniMessage(data: unknown, status: number): string {
  if (data && typeof data === 'object') {
    const rec = data as Record<string, unknown>;
    if (typeof rec.message === 'string' && rec.message.trim()) return rec.message.trim();
    if (typeof rec.error === 'string' && rec.error.trim()) return rec.error.trim();
    if (rec.error && typeof rec.error === 'object') {
      const msg = (rec.error as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.trim()) return msg.trim();
    }
  }
  return `Kotani Pay HTTP ${status}`;
}

export async function fetchKotaniPayFiatWallets(
  creds: Pick<KotaniPayCredentials, 'mode' | 'apiKey'>,
): Promise<KotaniPayWalletCheckResult> {
  if (!creds.apiKey.trim()) {
    return { ok: false, wallets: [], error: 'Clé API Kotani Pay manquante.' };
  }

  try {
    const res = await fetch(`${kotanipayBaseUrl(creds.mode)}/wallet/fiat`, {
      method: 'GET',
      headers: authHeaders(creds.apiKey),
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });

    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        wallets: [],
        error: extractKotaniMessage(payload, res.status),
      };
    }

    const rawRows: unknown[] = Array.isArray(payload)
      ? payload
      : Array.isArray((payload as { data?: unknown })?.data)
        ? ((payload as { data: unknown[] }).data ?? [])
        : [];

    const wallets: KotaniPayFiatWallet[] = rawRows
      .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
      .map((row) => ({
        id: String(row.id ?? row.wallet_id ?? row.walletId ?? ''),
        name: String(row.name ?? row.label ?? 'Wallet Fiat'),
        currency: String(row.currency ?? '').toUpperCase(),
        country: String(row.country ?? row.country_code ?? ''),
        balance: Number(row.balance ?? 0) || 0,
        depositBalance: Number(row.deposit_balance ?? row.depositBalance ?? 0) || 0,
        status: String(row.status ?? 'active'),
      }))
      .filter((w) => Boolean(w.id));

    return { ok: true, wallets };
  } catch (err) {
    return {
      ok: false,
      wallets: [],
      error: err instanceof Error ? err.message : 'Erreur réseau Kotani Pay',
    };
  }
}

export async function ensureKotaniPayCustomer(
  creds: Pick<KotaniPayCredentials, 'mode' | 'apiKey'>,
  input: {
    phoneNumber: string;
    countryCode: string;
    network: string;
    accountName?: string;
  },
): Promise<{ ok: true; customerKey: string } | { ok: false; error: string; httpStatus?: number }> {
  try {
    const res = await fetch(`${kotanipayBaseUrl(creds.mode)}/customer/mobile-money`, {
      method: 'POST',
      headers: authHeaders(creds.apiKey),
      body: JSON.stringify({
        phone_number: input.phoneNumber,
        country_code: input.countryCode.trim().toUpperCase() || 'CD',
        network: input.network,
        ...(input.accountName?.trim() ? { account_name: input.accountName.trim().slice(0, 80) } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        error: extractKotaniMessage(payload, res.status),
        httpStatus: res.status,
      };
    }

    const root = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const nested = (root.data && typeof root.data === 'object' ? root.data : root) as Record<string, unknown>;
    const customerKey = String(nested.customer_key ?? nested.customerKey ?? root.customer_key ?? '').trim();
    if (!customerKey) {
      return { ok: false, error: 'Kotani Pay n’a pas retourné de customer_key.' };
    }
    return { ok: true, customerKey };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur création client Kotani Pay',
    };
  }
}

function parseKotaniTxPayload(
  payload: unknown,
  fallbackRef: string,
  httpStatus: number,
  ok: boolean,
): KotaniPayTxResult {
  if (!ok) {
    return {
      ok: false,
      providerTxId: null,
      referenceId: fallbackRef,
      rawStatus: 'FAILED',
      normalizedStatus: 'failed',
      error: extractKotaniMessage(payload, httpStatus),
      httpStatus,
    };
  }

  const root = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const data = (root.data && typeof root.data === 'object' ? root.data : root) as Record<string, unknown>;
  const rawStatus = String(data.status ?? root.status ?? 'PENDING');
  const providerTxId = String(
    data.id ?? data.transaction_id ?? data.transactionId ?? data.referenceId ?? data.reference_id ?? fallbackRef,
  ).trim() || null;
  const referenceId = String(data.referenceId ?? data.reference_id ?? fallbackRef).trim() || null;

  return {
    ok: true,
    providerTxId,
    referenceId,
    rawStatus,
    normalizedStatus: mapKotaniPayStatus(rawStatus),
    httpStatus,
  };
}

export async function initializeKotaniPayWithdrawal(
  creds: KotaniPayCredentials,
  input: {
    phoneNumber: string;
    countryCode: string;
    network: string;
    accountName: string;
    amountDecimal: string;
    currency: RhCurrency;
    referenceId: string;
    callbackUrl: string;
  },
): Promise<KotaniPayTxResult> {
  if (!creds.apiKey.trim() || !creds.walletId.trim()) {
    return {
      ok: false,
      providerTxId: null,
      referenceId: input.referenceId,
      rawStatus: 'FAILED',
      normalizedStatus: 'failed',
      error: 'Clé API ou Wallet ID Kotani Pay manquant.',
    };
  }

  const customer = await ensureKotaniPayCustomer(creds, {
    phoneNumber: input.phoneNumber,
    countryCode: input.countryCode,
    network: input.network,
    accountName: input.accountName,
  });
  if (!customer.ok) {
    return {
      ok: false,
      providerTxId: null,
      referenceId: input.referenceId,
      rawStatus: 'FAILED',
      normalizedStatus: 'failed',
      error: customer.error,
      httpStatus: customer.httpStatus,
    };
  }

  try {
    const res = await fetch(`${kotanipayBaseUrl(creds.mode)}/withdraw/mobile-money`, {
      method: 'POST',
      headers: authHeaders(creds.apiKey),
      body: JSON.stringify({
        customer_key: customer.customerKey,
        amount: Number(input.amountDecimal),
        walletId: creds.walletId.trim(),
        referenceId: input.referenceId,
        callbackUrl: input.callbackUrl,
        currency: input.currency,
        network: input.network,
        account_name: input.accountName.trim().slice(0, 80) || 'Collaborateur RH',
      }),
      signal: AbortSignal.timeout(20_000),
    });

    const payload = await res.json().catch(() => null);
    return parseKotaniTxPayload(payload, input.referenceId, res.status, res.ok);
  } catch (err) {
    return {
      ok: false,
      providerTxId: null,
      referenceId: input.referenceId,
      rawStatus: 'FAILED',
      normalizedStatus: 'failed',
      error: err instanceof Error ? err.message : 'Erreur réseau retrait Kotani Pay',
    };
  }
}

export async function checkKotaniPayWithdrawal(
  creds: Pick<KotaniPayCredentials, 'mode' | 'apiKey'>,
  referenceId: string,
): Promise<KotaniPayTxResult> {
  try {
    const res = await fetch(
      `${kotanipayBaseUrl(creds.mode)}/withdraw/status/${encodeURIComponent(referenceId)}`,
      {
        method: 'GET',
        headers: authHeaders(creds.apiKey),
        cache: 'no-store',
        signal: AbortSignal.timeout(12_000),
      },
    );
    const payload = await res.json().catch(() => null);
    return parseKotaniTxPayload(payload, referenceId, res.status, res.ok);
  } catch (err) {
    return {
      ok: false,
      providerTxId: null,
      referenceId,
      rawStatus: 'PENDING',
      normalizedStatus: 'pending',
      error: err instanceof Error ? err.message : 'Erreur vérification retrait Kotani Pay',
    };
  }
}

export async function initializeKotaniPayDeposit(
  creds: KotaniPayCredentials,
  input: {
    phoneNumber: string;
    countryCode: string;
    network: string;
    amountDecimal: string;
    currency: RhCurrency;
    referenceId: string;
    callbackUrl: string;
    customerRedirectUrl?: string;
  },
): Promise<KotaniPayTxResult & { redirectUrl?: string | null }> {
  if (!creds.apiKey.trim() || !creds.walletId.trim()) {
    return {
      ok: false,
      providerTxId: null,
      referenceId: input.referenceId,
      rawStatus: 'FAILED',
      normalizedStatus: 'failed',
      error: 'Clé API ou Wallet ID Kotani Pay manquant.',
    };
  }

  const customer = await ensureKotaniPayCustomer(creds, {
    phoneNumber: input.phoneNumber,
    countryCode: input.countryCode,
    network: input.network,
  });
  if (!customer.ok) {
    return {
      ok: false,
      providerTxId: null,
      referenceId: input.referenceId,
      rawStatus: 'FAILED',
      normalizedStatus: 'failed',
      error: customer.error,
      httpStatus: customer.httpStatus,
    };
  }

  try {
    const res = await fetch(`${kotanipayBaseUrl(creds.mode)}/deposit/mobile-money`, {
      method: 'POST',
      headers: authHeaders(creds.apiKey),
      body: JSON.stringify({
        customer_key: customer.customerKey,
        amount: Number(input.amountDecimal),
        wallet_id: creds.walletId.trim(),
        reference_id: input.referenceId,
        callback_url: input.callbackUrl,
        ...(input.customerRedirectUrl ? { customer_redirect_url: input.customerRedirectUrl } : {}),
        currency: input.currency,
        network: input.network,
      }),
      signal: AbortSignal.timeout(20_000),
    });

    const payload = await res.json().catch(() => null);
    const parsed = parseKotaniTxPayload(payload, input.referenceId, res.status, res.ok);
    const root = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const data = (root.data && typeof root.data === 'object' ? root.data : root) as Record<string, unknown>;
    const redirectUrl =
      typeof data.redirect_url === 'string'
        ? data.redirect_url
        : typeof data.redirectUrl === 'string'
          ? data.redirectUrl
          : typeof data.authorization_url === 'string'
            ? data.authorization_url
            : null;
    return { ...parsed, redirectUrl };
  } catch (err) {
    return {
      ok: false,
      providerTxId: null,
      referenceId: input.referenceId,
      rawStatus: 'FAILED',
      normalizedStatus: 'failed',
      error: err instanceof Error ? err.message : 'Erreur réseau dépôt Kotani Pay',
    };
  }
}

export async function checkKotaniPayDeposit(
  creds: Pick<KotaniPayCredentials, 'mode' | 'apiKey'>,
  referenceId: string,
): Promise<KotaniPayTxResult> {
  try {
    const res = await fetch(
      `${kotanipayBaseUrl(creds.mode)}/deposit/mobile-money/status/${encodeURIComponent(referenceId)}`,
      {
        method: 'GET',
        headers: authHeaders(creds.apiKey),
        cache: 'no-store',
        signal: AbortSignal.timeout(12_000),
      },
    );
    const payload = await res.json().catch(() => null);
    return parseKotaniTxPayload(payload, referenceId, res.status, res.ok);
  } catch (err) {
    return {
      ok: false,
      providerTxId: null,
      referenceId,
      rawStatus: 'PENDING',
      normalizedStatus: 'pending',
      error: err instanceof Error ? err.message : 'Erreur vérification dépôt Kotani Pay',
    };
  }
}
