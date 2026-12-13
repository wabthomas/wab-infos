import { formatMinorToDecimalString } from './saspay';

export type PawaPayMode = 'sandbox' | 'live';
export type PawaPayCorrespondent = 'VODACOM_MPESA_COD' | 'AIRTEL_COD' | 'ORANGE_COD';
export type PawaPayNormalizedStatus = 'pending' | 'paid' | 'failed';

export interface PawaPayCredentials {
  mode: PawaPayMode;
  apiToken: string;
}

export interface PawaPayBalanceItem {
  country: string;
  currency: string;
  balanceDecimal: number;
  balanceRaw: string;
}

export interface PawaPayTransactionResult {
  ok: boolean;
  httpStatus: number;
  normalizedStatus: PawaPayNormalizedStatus;
  rawStatus: string;
  transactionId: string | null;
  providerTransactionId: string | null;
  message: string;
  raw?: unknown;
}

export function pawapayBaseUrl(mode: PawaPayMode): string {
  const override = process.env.PAWAPAY_API_BASE_URL?.trim();
  if (override) return override.replace(/\/+$/, '');
  return mode === 'live' ? 'https://api.pawapay.io' : 'https://api.sandbox.pawapay.io';
}

export function maskPawaPayToken(value: string): string {
  const clean = value.trim();
  if (!clean) return '';
  if (clean.length <= 12) return '••••••••';
  return `${clean.slice(0, 8)}••••${clean.slice(-4)}`;
}

/**
 * Mappe un opérateur Mobile Money local vers le code correspondant officiel pawaPay RDC (COD).
 * Note : Vodacom M-Pesa, Airtel et Orange sont pris en charge en USD et CDF sur pawaPay RDC.
 */
export function pawapayCorrespondentForProvider(provider: string): PawaPayCorrespondent | null {
  switch (provider.trim().toLowerCase()) {
    case 'mpesa':
    case 'm-pesa':
    case 'vodacom':
    case 'vodacom_mpesa_cod':
      return 'VODACOM_MPESA_COD';
    case 'airtel':
    case 'airtel_money':
    case 'airtel_cod':
      return 'AIRTEL_COD';
    case 'orange':
    case 'orange_money':
    case 'orange_cod':
      return 'ORANGE_COD';
    default:
      return null;
  }
}

/**
 * Formate un numéro congolais sans signe '+' attendu par pawaPay API v2 : `243XXXXXXXXX`.
 */
export function normalizeDrcPawaPayMsisdn(phone: string): string | null {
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
  return `243${national}`;
}

/**
 * Vodacom M-Pesa COD en CDF n'accepte pas de décimales (0 décimale),
 * tandis qu'Airtel/Orange/USD acceptent 2 décimales.
 */
export function formatPawaPayAmount(
  amountMinor: bigint,
  currency: 'CDF' | 'USD',
  correspondent: PawaPayCorrespondent,
): string {
  if (correspondent === 'VODACOM_MPESA_COD' && currency === 'CDF') {
    const whole = (amountMinor + BigInt(50)) / BigInt(100);
    return whole.toString();
  }
  return formatMinorToDecimalString(amountMinor);
}

/**
 * pawaPay v2 exige customerMessage entre 4 et 22 caractères ASCII alphanumériques/espaces.
 */
export function sanitizePawaPayCustomerMessage(raw: string, fallback = 'Wab infos'): string {
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = ascii.length >= 4 ? ascii : fallback;
  return base.slice(0, 22).trim() || 'Wab infos';
}

export function normalizePawaPayStatus(rawStatus: unknown): PawaPayNormalizedStatus {
  const status = String(rawStatus ?? '').trim().toUpperCase();
  if (status === 'COMPLETED') return 'paid';
  if (status === 'FAILED' || status === 'REJECTED') return 'failed';
  if (
    status === 'ACCEPTED'
    || status === 'SUBMITTED'
    || status === 'ENQUEUED'
    || status === 'IN_RECONCILIATION'
    || status === 'DUPLICATE_IGNORED'
  ) {
    return 'pending';
  }
  return 'pending';
}

function sanitizeText(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, 450) : fallback;
}

function extractFailureMessage(obj: Record<string, unknown>, fallback: string, mode?: PawaPayMode): string {
  const reason = (obj.failureReason ?? obj.rejectionReason) as Record<string, unknown> | undefined;
  if (reason && typeof reason === 'object') {
    if (reason.failureCode === 'AUTHENTICATION_ERROR') {
      return mode === 'live'
        ? 'Token API pawaPay invalide pour LIVE (api.pawapay.io). Vérifiez que vous n’utilisez pas un token Sandbox.'
        : 'Token API pawaPay invalide pour SANDBOX (api.sandbox.pawapay.io). Vérifiez votre token Sandbox.';
    }
    const msg = reason.failureMessage ?? reason.rejectionMessage ?? reason.failureCode ?? reason.rejectionCode;
    if (typeof msg === 'string' && msg.trim()) {
      return sanitizeText(msg, fallback);
    }
  }
  if (typeof obj.errorMessage === 'string' && obj.errorMessage.trim()) {
    return sanitizeText(obj.errorMessage, fallback);
  }
  if (typeof obj.message === 'string' && obj.message.trim()) {
    return sanitizeText(obj.message, fallback);
  }
  return fallback;
}

function parsePawaPayTxPayload(
  httpStatus: number,
  body: Record<string, unknown>,
  fallbackMessage: string,
): PawaPayTransactionResult {
  // GET /v2/deposits/{id} et GET /v2/payouts/{id} renvoient { status: "FOUND" | "NOT_FOUND", data: {...} }
  if (body.status === 'NOT_FOUND') {
    return {
      ok: false,
      httpStatus,
      normalizedStatus: 'pending',
      rawStatus: 'NOT_FOUND',
      transactionId: null,
      providerTransactionId: null,
      message: 'Transaction introuvable pour le moment chez pawaPay.',
      raw: body,
    };
  }

  const txObj = body.status === 'FOUND' && body.data && typeof body.data === 'object'
    ? (body.data as Record<string, unknown>)
    : body;

  const rawStatus = String(txObj.status ?? (httpStatus >= 400 ? 'REJECTED' : '')).trim().toUpperCase();
  const normalizedStatus = httpStatus >= 400 && !rawStatus ? 'failed' : normalizePawaPayStatus(rawStatus);
  const txIdRaw = txObj.payoutId ?? txObj.depositId ?? body.payoutId ?? body.depositId;
  const transactionId = txIdRaw ? String(txIdRaw).trim() : null;
  const providerTxRaw = txObj.providerTransactionId;
  const providerTransactionId = providerTxRaw ? String(providerTxRaw).trim() : null;

  const message = normalizedStatus === 'failed'
    ? extractFailureMessage(txObj, extractFailureMessage(body, fallbackMessage))
    : sanitizeText(txObj.customerMessage ?? fallbackMessage, fallbackMessage);

  return {
    ok: httpStatus >= 200 && httpStatus < 300 && normalizedStatus !== 'failed',
    httpStatus,
    normalizedStatus,
    rawStatus: rawStatus || (normalizedStatus === 'failed' ? 'FAILED' : 'ACCEPTED'),
    transactionId,
    providerTransactionId,
    message,
    raw: body,
  };
}

async function requestPawaPay(
  creds: PawaPayCredentials,
  method: 'GET' | 'POST',
  path: string,
  payload?: Record<string, unknown>,
): Promise<{ ok: boolean; httpStatus: number; json: Record<string, unknown> | null; error?: string }> {
  const url = `${pawapayBaseUrl(creds.mode)}${path}`;
  try {
    const token = creds.apiToken.replace(/^bearer\s+/i, '').trim();
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    if (text) {
      try {
        const obj = JSON.parse(text);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          parsed = obj as Record<string, unknown>;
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
      error: err instanceof Error ? err.message : 'Erreur réseau pawaPay',
    };
  }
}

export async function initializePawaPayPayout(
  creds: PawaPayCredentials,
  input: {
    payoutId: string;
    amountMinor: bigint;
    currency: 'CDF' | 'USD';
    correspondent: PawaPayCorrespondent;
    phoneMsisdn: string;
    customerMessage: string;
  },
): Promise<PawaPayTransactionResult> {
  const res = await requestPawaPay(creds, 'POST', '/v2/payouts', {
    payoutId: input.payoutId,
    amount: formatPawaPayAmount(input.amountMinor, input.currency, input.correspondent),
    currency: input.currency,
    recipient: {
      type: 'MMO',
      accountDetails: {
        phoneNumber: input.phoneMsisdn,
        provider: input.correspondent,
      },
    },
    customerMessage: sanitizePawaPayCustomerMessage(input.customerMessage, 'Retrait RH Wab'),
  });

  if (!res.json) {
    return {
      ok: false,
      httpStatus: res.httpStatus || 502,
      normalizedStatus: 'failed',
      rawStatus: 'FAILED',
      transactionId: input.payoutId,
      providerTransactionId: null,
      message: res.error || 'Réponse invalide de pawaPay Payout',
    };
  }
  return parsePawaPayTxPayload(res.httpStatus, res.json, 'Payout pawaPay initié');
}

export async function initializePawaPayDeposit(
  creds: PawaPayCredentials,
  input: {
    depositId: string;
    amountMinor: bigint;
    currency: 'CDF' | 'USD';
    correspondent: PawaPayCorrespondent;
    phoneMsisdn: string;
    customerMessage: string;
  },
): Promise<PawaPayTransactionResult> {
  const res = await requestPawaPay(creds, 'POST', '/v2/deposits', {
    depositId: input.depositId,
    amount: formatPawaPayAmount(input.amountMinor, input.currency, input.correspondent),
    currency: input.currency,
    payer: {
      type: 'MMO',
      accountDetails: {
        phoneNumber: input.phoneMsisdn,
        provider: input.correspondent,
      },
    },
    customerMessage: sanitizePawaPayCustomerMessage(input.customerMessage, 'Soutien Wab infos'),
  });

  if (!res.json) {
    return {
      ok: false,
      httpStatus: res.httpStatus || 502,
      normalizedStatus: 'failed',
      rawStatus: 'FAILED',
      transactionId: input.depositId,
      providerTransactionId: null,
      message: res.error || 'Réponse invalide de pawaPay Deposit',
    };
  }
  return parsePawaPayTxPayload(res.httpStatus, res.json, 'Demande pawaPay envoyée');
}

export async function checkPawaPayPayout(
  creds: PawaPayCredentials,
  payoutId: string,
): Promise<PawaPayTransactionResult> {
  const res = await requestPawaPay(creds, 'GET', `/v2/payouts/${encodeURIComponent(payoutId)}`);
  if (!res.json) {
    return {
      ok: false,
      httpStatus: res.httpStatus || 502,
      normalizedStatus: 'pending',
      rawStatus: 'UNKNOWN',
      transactionId: payoutId,
      providerTransactionId: null,
      message: res.error || 'Vérification pawaPay Payout impossible',
    };
  }
  return parsePawaPayTxPayload(res.httpStatus, res.json, 'Statut payout pawaPay');
}

export async function checkPawaPayDeposit(
  creds: PawaPayCredentials,
  depositId: string,
): Promise<PawaPayTransactionResult> {
  const res = await requestPawaPay(creds, 'GET', `/v2/deposits/${encodeURIComponent(depositId)}`);
  if (!res.json) {
    return {
      ok: false,
      httpStatus: res.httpStatus || 502,
      normalizedStatus: 'pending',
      rawStatus: 'UNKNOWN',
      transactionId: depositId,
      providerTransactionId: null,
      message: res.error || 'Vérification pawaPay Deposit impossible',
    };
  }
  return parsePawaPayTxPayload(res.httpStatus, res.json, 'Statut dépôt pawaPay');
}

export async function fetchPawaPayWalletBalances(
  creds: PawaPayCredentials,
): Promise<{ ok: boolean; balances: PawaPayBalanceItem[]; error?: string }> {
  const res = await requestPawaPay(creds, 'GET', '/v2/wallet-balances?country=COD');
  if (!res.ok || !res.json) {
    const errMsg = res.json
      ? extractFailureMessage(res.json, `HTTP ${res.httpStatus}`, creds.mode)
      : (res.error || `HTTP ${res.httpStatus}`);
    return { ok: false, balances: [], error: errMsg };
  }

  const rawList = Array.isArray(res.json.balances) ? res.json.balances : [];
  const balances: PawaPayBalanceItem[] = rawList
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry) => {
      const balanceRaw = String(entry.balance ?? '0').trim();
      const num = Number.parseFloat(balanceRaw);
      return {
        country: String(entry.country ?? 'COD'),
        currency: String(entry.currency ?? ''),
        balanceDecimal: Number.isFinite(num) ? num : 0,
        balanceRaw,
      };
    });

  return { ok: true, balances };
}
