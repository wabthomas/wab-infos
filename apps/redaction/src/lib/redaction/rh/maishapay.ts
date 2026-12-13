import { formatMinorToDecimalString } from './saspay';

export type MaishaPayMode = 'sandbox' | 'live';
export type MaishaPayWalletKind = 'Transfert' | 'Collect';
export type MaishaPayNetwork = 'AIRTEL' | 'MPESA' | 'ORANGE' | 'AFRICEL';
export type MaishaPayNormalizedStatus = 'pending' | 'paid' | 'failed';

export interface MaishaPayCredentials {
  mode: MaishaPayMode;
  publicApiKey: string;
  secretApiKey: string;
}

export interface MaishaPayBalanceItem {
  wallet: MaishaPayWalletKind;
  currency: 'CDF' | 'USD';
  balanceDecimal: number;
  balanceMinor: bigint;
  merchant: string | null;
  gatewayMode: string | null;
  ok: boolean;
  error?: string;
}

export interface MaishaPayTransactionResult {
  ok: boolean;
  httpStatus: number;
  statusCode: number | null;
  normalizedStatus: MaishaPayNormalizedStatus;
  rawStatus: string;
  transactionId: string | null;
  originatingTransactionId: string | null;
  paymentPageUrl: string | null;
  feeMinor: bigint | null;
  totalMinor: bigint | null;
  message: string;
  raw?: unknown;
}

const DEFAULT_MAISHAPAY_BASE_URL = 'https://marchand.maishapay.online';

export function maishapayBaseUrl(): string {
  const raw = process.env.MAISHAPAY_API_BASE_URL?.trim();
  return (raw || DEFAULT_MAISHAPAY_BASE_URL).replace(/\/+$/, '');
}

export function maishapayCallbackBaseUrl(): string {
  const raw =
    process.env.REDACTION_PUBLIC_URL?.trim()
    || process.env.NEXT_PUBLIC_REDACTION_URL?.trim();
  return (raw || 'https://app.wab-infos.com').replace(/\/+$/, '');
}

export function maishapayGatewayMode(mode: MaishaPayMode): 0 | 1 {
  return mode === 'live' ? 1 : 0;
}

export function maskMaishaPayKey(value: string): string {
  const clean = value.trim();
  if (!clean) return '';
  if (clean.length <= 12) return '••••••••';
  return `${clean.slice(0, 10)}••••${clean.slice(-4)}`;
}

export function maishapayNetworkForProvider(provider: string): MaishaPayNetwork | null {
  switch (provider.trim().toLowerCase()) {
    case 'airtel':
    case 'airtel_money':
      return 'AIRTEL';
    case 'mpesa':
    case 'm-pesa':
    case 'vodacom':
      return 'MPESA';
    case 'orange':
    case 'orange_money':
      return 'ORANGE';
    case 'africell':
    case 'africel':
    case 'africell_money':
      return 'AFRICEL';
    default:
      return null;
  }
}

/**
 * Formate un numéro congolais (+243XXXXXXXXX) attendu par MaishaPay.
 */
export function normalizeDrcE164Msisdn(phone: string): string | null {
  const digits = phone.replace(/[^0-9]/g, '');
  let national = '';
  if (digits.startsWith('00243') && digits.length === 14) {
    national = digits.slice(5);
  } else if (digits.startsWith('243') && digits.length === 12) {
    national = digits.slice(3);
  } else if (digits.startsWith('0') && digits.length === 10) {
    national = digits.slice(1);
  } else if (digits.length === 9 && /^[89]/.test(digits)) {
    national = digits;
  } else {
    return null;
  }
  if (!/^[89][0-9]{8}$/.test(national)) return null;
  return `+243${national}`;
}

export function normalizeMaishaPayStatus(
  statusCode: number | null,
  transactionStatus: unknown,
): MaishaPayNormalizedStatus {
  const status = String(transactionStatus ?? '').trim().toUpperCase();
  if (
    status === 'SUCCESS'
    || status === 'APPROVED'
    || status === 'PAID'
    || status === 'COMPLETED'
  ) {
    return 'paid';
  }
  if (
    status === 'FAILED'
    || status === 'DECLINED'
    || status === 'CANCELLED'
    || status === 'CANCELED'
    || status === 'EXPIRED'
    || status === 'ERROR'
    || status === 'REJECTED'
  ) {
    return 'failed';
  }
  if (status === 'PENDING' || status === 'ACCEPTED' || status === 'PROCESSING') {
    return 'pending';
  }
  if (statusCode === 200) return 'paid';
  if (statusCode === 202) return 'pending';
  if (statusCode !== null && statusCode >= 400) return 'failed';
  return 'pending';
}

function parseNumericCode(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d{3}$/.test(value.trim())) return Number(value.trim());
  return null;
}

function decimalToMinor(value: unknown): bigint | null {
  if (value === null || value === undefined || value === '') return null;
  const str = typeof value === 'number'
    ? (Number.isFinite(value) ? value.toString() : '')
    : typeof value === 'string'
      ? value.trim().replace(',', '.')
      : '';
  const match = /^(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) return null;
  const whole = BigInt(match[1]);
  const frac = (match[2] ?? '').slice(0, 2).padEnd(2, '0');
  return whole * BigInt(100) + BigInt(frac);
}

function sanitizeMessage(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, 450) : fallback;
}

function buildErrorResult(httpStatus: number, message: string, raw?: unknown): MaishaPayTransactionResult {
  return {
    ok: false,
    httpStatus,
    statusCode: httpStatus >= 400 ? httpStatus : null,
    normalizedStatus: 'failed',
    rawStatus: 'FAILED',
    transactionId: null,
    originatingTransactionId: null,
    paymentPageUrl: null,
    feeMinor: null,
    totalMinor: null,
    message: sanitizeMessage(message, 'Erreur MaishaPay'),
    raw,
  };
}

function parseMaishaPayPayload(
  httpStatus: number,
  body: Record<string, unknown>,
  fallbackMessage = 'Réponse MaishaPay reçue',
): MaishaPayTransactionResult {
  const nestedData = body.data && typeof body.data === 'object' && !Array.isArray(body.data)
    ? body.data as Record<string, unknown>
    : null;
  const payload = nestedData ?? body;
  const statusCode =
    parseNumericCode(payload.statusCode)
    ?? parseNumericCode(body.status_code)
    ?? parseNumericCode(body.status)
    ?? parseNumericCode(httpStatus);
  const rawStatus = String(
    payload.transactionStatus
    ?? payload.status
    ?? body.transactionStatus
    ?? (httpStatus === 202 ? 'PENDING' : httpStatus >= 400 ? 'FAILED' : ''),
  ).trim().toUpperCase();

  const normalizedStatus = normalizeMaishaPayStatus(statusCode, rawStatus);
  const txIdRaw = payload.transactionId ?? body.transactionId;
  const transactionId = txIdRaw !== undefined && txIdRaw !== null && String(txIdRaw).trim()
    ? String(txIdRaw).trim()
    : null;
  const origRaw = payload.originatingTransactionId ?? payload.transactionReference ?? body.originatingTransactionId;
  const originatingTransactionId = origRaw !== undefined && origRaw !== null && String(origRaw).trim()
    ? String(origRaw).trim()
    : null;
  const paymentPageUrl = typeof (payload.paymentPage ?? body.paymentPage) === 'string'
    ? String(payload.paymentPage ?? body.paymentPage).trim()
    : null;

  const costObj = (
    (payload.cost && typeof payload.cost === 'object' ? payload.cost : null)
    ?? (payload.order && typeof payload.order === 'object' && (payload.order as Record<string, unknown>).cost && typeof (payload.order as Record<string, unknown>).cost === 'object'
      ? (payload.order as Record<string, unknown>).cost
      : null)
  ) as Record<string, unknown> | null;

  const feeMinor = costObj ? decimalToMinor(costObj.frais) : null;
  const totalMinor = costObj ? decimalToMinor(costObj.total) : null;

  const rawErrors = payload.errors ?? body.errors;
  let errorsText: string | null = null;
  if (rawErrors && typeof rawErrors === 'object' && !Array.isArray(rawErrors)) {
    const parts = Object.values(rawErrors as Record<string, unknown>)
      .flatMap((v) => (Array.isArray(v) ? v : [v]))
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    if (parts.length > 0) errorsText = parts.join(' · ');
  }

  const message = sanitizeMessage(
    errorsText
      ?? payload.transactionDescription
      ?? payload.message
      ?? payload.motif
      ?? body.message
      ?? body.error
      ?? body.title
      ?? body.transactionDescription,
    fallbackMessage,
  );

  const ok = httpStatus >= 200 && httpStatus < 300 && normalizedStatus !== 'failed';
  return {
    ok,
    httpStatus,
    statusCode,
    normalizedStatus,
    rawStatus: rawStatus || (normalizedStatus === 'paid' ? 'SUCCESS' : normalizedStatus === 'failed' ? 'FAILED' : 'PENDING'),
    transactionId,
    originatingTransactionId,
    paymentPageUrl,
    feeMinor,
    totalMinor,
    message,
    raw: body,
  };
}

async function postMaishaPayJson(
  path: string,
  payload: Record<string, unknown>,
  timeoutMs = 20_000,
): Promise<{ ok: boolean; httpStatus: number; json: Record<string, unknown> | null; error?: string }> {
  const url = `${maishapayBaseUrl()}${path}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    if (text) {
      try {
        const candidate = JSON.parse(text);
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          parsed = candidate as Record<string, unknown>;
        }
      } catch {
        parsed = null;
      }
    }
    return {
      ok: res.ok,
      httpStatus: res.status,
      json: parsed,
      error: parsed ? undefined : (text.slice(0, 300) || `HTTP ${res.status}`),
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: 0,
      json: null,
      error: err instanceof Error ? err.message : 'Erreur réseau MaishaPay',
    };
  }
}

export async function initializeMaishaPayPayout(
  creds: MaishaPayCredentials,
  input: {
    reference: string;
    amountMinor: bigint;
    currency: 'CDF' | 'USD';
    network: MaishaPayNetwork;
    phoneE164: string;
    customerFullName?: string;
    customerEmail?: string;
    motif: string;
    callbackUrl?: string;
  },
): Promise<MaishaPayTransactionResult> {
  const amount = formatMinorToDecimalString(input.amountMinor);
  const res = await postMaishaPayJson('/api/b2c/store/transfert/mobilemoney', {
    transactionReference: input.reference,
    gatewayMode: maishapayGatewayMode(creds.mode),
    publicApiKey: creds.publicApiKey.trim(),
    secretApiKey: creds.secretApiKey.trim(),
    order: {
      motif: input.motif.slice(0, 120) || 'Retrait RH',
      amount,
      currency: input.currency,
      customerFullName: (input.customerFullName || 'Collaborateur').trim().slice(0, 100),
      customerEmailAdress: (input.customerEmail || 'rh@wab-infos.com').trim().slice(0, 150),
    },
    paymentChannel: {
      provider: input.network,
      walletID: input.phoneE164,
      ...(input.callbackUrl ? { callbackUrl: input.callbackUrl } : {}),
    },
  });

  if (!res.json) {
    return buildErrorResult(res.httpStatus || 502, res.error || 'Réponse invalide de MaishaPay');
  }
  return parseMaishaPayPayload(res.httpStatus, res.json, 'Transfert MaishaPay initié');
}

export async function initializeMaishaPayMobileMoneyPayin(
  creds: MaishaPayCredentials,
  input: {
    reference: string;
    amountMinor: bigint;
    currency: 'CDF' | 'USD';
    network: MaishaPayNetwork;
    phoneE164: string;
    customerFullName: string;
    customerEmail: string;
    callbackUrl: string;
  },
): Promise<MaishaPayTransactionResult> {
  const amount = formatMinorToDecimalString(input.amountMinor);

  // MaishaPay v1.0 est requis pour M-Pesa RDC (push STK synchrone) ;
  // v2.0 gère Airtel Money, Orange Money, Africell avec callbackUrl.
  if (input.network === 'MPESA') {
    const res = await postMaishaPayJson(
      '/api/payment/rest/vers1.0/merchant',
      {
        transactionReference: input.reference,
        gatewayMode: maishapayGatewayMode(creds.mode),
        publicApiKey: creds.publicApiKey.trim(),
        secretApiKey: creds.secretApiKey.trim(),
        amount: Number(amount),
        currency: input.currency,
        channel: 'MOBILEMONEY',
        provider: 'MPESA',
        walletID: input.phoneE164,
      },
      30_000,
    );

    if (!res.json) {
      // Si le push synchrone a expiré côté réseau, la transaction peut tout de même être en cours côté opérateur.
      if (res.httpStatus === 0 && /abort|timeout/i.test(res.error ?? '')) {
        return {
          ok: true,
          httpStatus: 202,
          statusCode: 202,
          normalizedStatus: 'pending',
          rawStatus: 'PENDING',
          transactionId: null,
          originatingTransactionId: input.reference,
          paymentPageUrl: null,
          feeMinor: null,
          totalMinor: null,
          message: 'Demande M-Pesa envoyée sur votre téléphone. Validez avec votre code PIN.',
        };
      }
      return buildErrorResult(res.httpStatus || 502, res.error || 'Réponse invalide MaishaPay M-Pesa');
    }
    return parseMaishaPayPayload(res.httpStatus, res.json, 'Paiement M-Pesa initié');
  }

  const res = await postMaishaPayJson('/api/collect/v2/store/mobileMoney', {
    transactionReference: input.reference,
    gatewayMode: maishapayGatewayMode(creds.mode),
    publicApiKey: creds.publicApiKey.trim(),
    secretApiKey: creds.secretApiKey.trim(),
    order: {
      amount,
      currency: input.currency,
      customerFullName: input.customerFullName.trim().slice(0, 100) || 'Contributeur',
      customerEmailAdress: input.customerEmail.trim().slice(0, 150) || 'soutien@wab-infos.com',
    },
    paymentChannel: {
      channel: 'MOBILEMONEY',
      provider: input.network,
      walletID: input.phoneE164,
      callbackUrl: input.callbackUrl,
    },
  });

  if (!res.json) {
    return buildErrorResult(res.httpStatus || 502, res.error || 'Réponse invalide MaishaPay');
  }
  return parseMaishaPayPayload(res.httpStatus, res.json, 'Paiement Mobile Money initié');
}

export async function initializeMaishaPayCardPayin(
  creds: MaishaPayCredentials,
  input: {
    reference: string;
    amountMinor: bigint;
    currency: 'CDF' | 'USD';
    customerFullName: string;
    customerPhone: string;
    customerEmail: string;
    callbackUrl: string;
  },
): Promise<MaishaPayTransactionResult> {
  const amount = formatMinorToDecimalString(input.amountMinor);
  const res = await postMaishaPayJson('/api/collect/v2/store/card', {
    transactionReference: input.reference,
    gatewayMode: maishapayGatewayMode(creds.mode),
    publicApiKey: creds.publicApiKey.trim(),
    secretApiKey: creds.secretApiKey.trim(),
    order: {
      amount,
      currency: input.currency,
      customerFullName: input.customerFullName.trim().slice(0, 100) || 'Contributeur',
      customerPhoneNumber: input.customerPhone.trim().slice(0, 30) || '+243000000000',
      customerEmailAdress: input.customerEmail.trim().slice(0, 150) || 'soutien@wab-infos.com',
    },
    paymentChannel: {
      channel: 'CARD',
      provider: 'VISA',
      callbackUrl: input.callbackUrl,
    },
  });

  if (!res.json) {
    return buildErrorResult(res.httpStatus || 502, res.error || 'Réponse invalide MaishaPay Carte');
  }
  return parseMaishaPayPayload(res.httpStatus, res.json, 'Redirection carte prête');
}

export async function checkMaishaPayTransaction(
  creds: MaishaPayCredentials,
  input: { transactionId: string; useRef?: boolean },
): Promise<MaishaPayTransactionResult> {
  const path = input.useRef
    ? '/api/transaction/rest/v2/check?useRef=1'
    : '/api/transaction/rest/v2/check';
  const res = await postMaishaPayJson(path, {
    gatewayMode: maishapayGatewayMode(creds.mode),
    publicApiKey: creds.publicApiKey.trim(),
    secretApiKey: creds.secretApiKey.trim(),
    transactionId: input.transactionId,
  });

  if (!res.json) {
    return buildErrorResult(res.httpStatus || 502, res.error || 'Vérification MaishaPay impossible');
  }
  return parseMaishaPayPayload(res.httpStatus, res.json, 'Statut vérifié');
}

export async function fetchMaishaPayBalance(
  creds: MaishaPayCredentials,
  wallet: MaishaPayWalletKind,
  currency: 'CDF' | 'USD',
): Promise<MaishaPayBalanceItem> {
  const res = await postMaishaPayJson('/api/wallet/balance/report', {
    gatewayMode: maishapayGatewayMode(creds.mode),
    publicApiKey: creds.publicApiKey.trim(),
    secretApiKey: creds.secretApiKey.trim(),
    wallet,
    currency,
  });

  if (!res.ok || !res.json) {
    return {
      wallet,
      currency,
      balanceDecimal: 0,
      balanceMinor: BigInt(0),
      merchant: null,
      gatewayMode: null,
      ok: false,
      error: sanitizeMessage(res.json?.message ?? res.error, `HTTP ${res.httpStatus}`),
    };
  }

  const soldeMinor = decimalToMinor(res.json.solde) ?? BigInt(0);
  const soldeNum = Number(soldeMinor) / 100;
  return {
    wallet,
    currency,
    balanceDecimal: soldeNum,
    balanceMinor: soldeMinor,
    merchant: typeof res.json.merchant === 'string' ? res.json.merchant : null,
    gatewayMode: typeof res.json.gatewayMode === 'string' ? res.json.gatewayMode : null,
    ok: true,
  };
}

export async function fetchMaishaPayMerchantBalances(
  creds: MaishaPayCredentials,
): Promise<{ ok: boolean; balances: MaishaPayBalanceItem[]; error?: string }> {
  const results = await Promise.all([
    fetchMaishaPayBalance(creds, 'Transfert', 'USD'),
    fetchMaishaPayBalance(creds, 'Transfert', 'CDF'),
    fetchMaishaPayBalance(creds, 'Collect', 'USD'),
    fetchMaishaPayBalance(creds, 'Collect', 'CDF'),
  ]);
  const anyOk = results.some((r) => r.ok);
  const firstError = results.find((r) => !r.ok)?.error;
  return {
    ok: anyOk,
    balances: results,
    ...(anyOk ? {} : { error: firstError || 'Impossible de joindre MaishaPay' }),
  };
}
