import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RhCurrency } from './money';

export type SasPayMode = 'sandbox' | 'live';
export type SasPayNetwork = 'vodacom_cd' | 'airtel_cd' | 'orange_cd';
export type SasPayNormalizedStatus = 'paid' | 'pending' | 'failed';
export type SasPayAllocationMode = 'prorata' | 'fifo';

export interface ProRataCollaboratorInput {
  collaboratorId: string;
  availableCdfMinor: bigint;
  consumedSinceCapCdfMinor: bigint;
}

export interface ProRataCollaboratorQuota {
  collaboratorId: string;
  cycleNeedCdfMinor: bigint;
  quotaCdfMinor: bigint;
  consumedSinceCapCdfMinor: bigint;
  remainingQuotaCdfMinor: bigint;
}

export interface SasPayCredentials {
  mode: SasPayMode;
  secretKey: string;
}

export interface SasPayInitializeInput {
  idempotencyKey: string;
  amountMinorCdf: bigint;
  network: SasPayNetwork;
  msisdn: string;
  firstName: string;
  lastName: string;
  description: string;
}

export interface SasPayPayoutResult {
  ok: boolean;
  payoutId: string | null;
  reference: string | null;
  rawStatus: string | null;
  normalizedStatus: SasPayNormalizedStatus;
  httpStatus: number | null;
  errorCode: string | null;
  error: string | null;
}

export interface SasPayBalanceEntry {
  country: string;
  currency: string;
  availableAmount: string;
  pendingAmount: string;
  isFrozen: boolean;
}

export function saspayBaseUrl(mode: SasPayMode): string {
  const custom =
    mode === 'live'
      ? process.env.REDACTION_SASPAY_LIVE_BASE_URL?.trim()
      : process.env.REDACTION_SASPAY_SANDBOX_BASE_URL?.trim();
  if (custom) return custom.replace(/\/$/, '');
  return mode === 'live' ? 'https://api.saspay.me/api/v1' : 'https://sandbox-api.saspay.me/api/v1';
}

export function saspayNetworkForProvider(provider: string): SasPayNetwork | null {
  switch (provider.trim().toLowerCase()) {
    case 'mpesa':
      return 'vodacom_cd';
    case 'airtel':
      return 'airtel_cd';
    case 'orange':
      return 'orange_cd';
    default:
      return null;
  }
}

/** Normalise un numéro Mobile Money RDC vers +243XXXXXXXXX. */
export function normalizeCdMsisdn(raw: string): string | null {
  let digits = raw.replace(/[^0-9]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('243') && digits.length === 12) {
    return `+${digits}`;
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return `+243${digits.slice(1)}`;
  }
  if (digits.length === 9 && /^[89]/.test(digits)) {
    return `+243${digits}`;
  }
  return null;
}

/** SasPay exige une chaîne décimale exacte (ex. "5000.00"), sans flottant. */
export function formatMinorToDecimalString(minor: bigint): string {
  if (minor < BigInt(0)) throw new RangeError('Montant négatif interdit.');
  const units = minor / BigInt(100);
  const cents = (minor % BigInt(100)).toString().padStart(2, '0');
  return `${units}.${cents}`;
}

/** Convertit un montant (USD ou CDF) en centimes CDF arrondis au franc entier. */
export function convertToCdfMinor(
  amountMinor: bigint,
  currency: RhCurrency,
  usdToCdfRate: number
): { cdfMinor: bigint; rateUsed: string | null } {
  if (currency === 'CDF') return { cdfMinor: amountMinor, rateUsed: null };
  if (!Number.isFinite(usdToCdfRate) || usdToCdfRate <= 0) {
    throw new RangeError('Taux USD → CDF invalide.');
  }
  const rateScaled = BigInt(Math.round(usdToCdfRate * 10000));
  const rawCdfMinor = (amountMinor * rateScaled + BigInt(5000)) / BigInt(10000);
  const roundedWhole = ((rawCdfMinor + BigInt(50)) / BigInt(100)) * BigInt(100);
  const cdfMinor = roundedWhole === BigInt(0) && amountMinor > BigInt(0) ? BigInt(100) : roundedWhole;
  return { cdfMinor, rateUsed: usdToCdfRate.toFixed(4) };
}

/** Convertit une enveloppe de trésorerie CDF vers la devise du retrait. */
export function convertCdfCapToCurrencyMinor(
  capCdfMinor: bigint,
  currency: RhCurrency,
  usdToCdfRate: number
): bigint | null {
  if (capCdfMinor < BigInt(0)) return BigInt(0);
  if (currency === 'CDF') return capCdfMinor;
  if (!Number.isFinite(usdToCdfRate) || usdToCdfRate <= 0) return null;
  const rateScaled = BigInt(Math.round(usdToCdfRate * 10000));
  return (capCdfMinor * BigInt(10000)) / rateScaled;
}

/**
 * Répartit équitablement une enveloppe de trésorerie au prorata des droits dus
 * de chaque collaborateur (solde restant + déjà retiré depuis l'ouverture du cycle),
 * afin qu'un collaborateur ne puisse pas absorber la part des autres.
 */
export function computeProRataQuotasCdf(
  treasuryCapCdfMinor: bigint,
  items: ProRataCollaboratorInput[]
): Map<string, ProRataCollaboratorQuota> {
  const result = new Map<string, ProRataCollaboratorQuota>();
  const safeCap = treasuryCapCdfMinor > BigInt(0) ? treasuryCapCdfMinor : BigInt(0);

  let totalNeed = BigInt(0);
  const normalized = items.map((item) => {
    const avail = item.availableCdfMinor > BigInt(0) ? item.availableCdfMinor : BigInt(0);
    const consumed = item.consumedSinceCapCdfMinor > BigInt(0) ? item.consumedSinceCapCdfMinor : BigInt(0);
    const cycleNeed = avail + consumed;
    totalNeed += cycleNeed;
    return { collaboratorId: item.collaboratorId, avail, consumed, cycleNeed };
  });

  for (const item of normalized) {
    let quota = BigInt(0);
    if (item.cycleNeed > BigInt(0) && totalNeed > BigInt(0)) {
      quota = safeCap >= totalNeed ? item.cycleNeed : (safeCap * item.cycleNeed) / totalNeed;
    }
    const afterQuota = quota > item.consumed ? quota - item.consumed : BigInt(0);
    const remaining = afterQuota < item.avail ? afterQuota : item.avail;
    result.set(item.collaboratorId, {
      collaboratorId: item.collaboratorId,
      cycleNeedCdfMinor: item.cycleNeed,
      quotaCdfMinor: quota,
      consumedSinceCapCdfMinor: item.consumed,
      remainingQuotaCdfMinor: remaining,
    });
  }
  return result;
}

export function mapSasPayStatus(raw: unknown): SasPayNormalizedStatus {
  const value = String(raw ?? '').trim().toUpperCase();
  if (['SUCCESS', 'SUCCEEDED', 'COMPLETED', 'PAID', 'APPROVED_AND_PAID'].includes(value)) {
    return 'paid';
  }
  if (['FAILED', 'FAIL', 'ERROR', 'REJECTED', 'CANCELLED', 'CANCELED', 'DECLINED'].includes(value)) {
    return 'failed';
  }
  return 'pending';
}

export function verifySasPayWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  timestampHeader: string | null,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000)
): boolean {
  const cleanSecret = secret.trim();
  if (!cleanSecret || !signatureHeader || !timestampHeader) return false;
  const tsText = timestampHeader.trim();
  if (!/^\d{9,13}$/.test(tsText)) return false;
  const ts = Number(tsText);
  if (!Number.isSafeInteger(ts) || Math.abs(nowSec - ts) > 300) return false;
  const sigHex = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sigHex)) return false;
  const expectedHex = createHmac('sha256', cleanSecret)
    .update(`${tsText}.${rawBody}`)
    .digest('hex');
  return timingSafeEqual(Buffer.from(sigHex, 'hex'), Buffer.from(expectedHex, 'hex'));
}

/**
 * Identifie un ping technique de vérification d'URL (GET/POST vide, {} ou webhook.test/ping)
 * dépourvu de toute donnée ou événement financier, afin de répondre 200 sans toucher aux retraits.
 */
export function isNonFinancialSasPayPing(rawBody: string): boolean {
  const trimmed = rawBody.trim();
  if (!trimmed || trimmed === '{}') return true;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  const obj = parsed as Record<string, unknown>;
  const data = obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
    ? (obj.data as Record<string, unknown>)
    : obj;
  const event = String(obj.event ?? obj.type ?? obj.action ?? '').trim().toLowerCase();
  if (
    event.startsWith('settlement.') ||
    event.startsWith('transaction.') ||
    event.startsWith('payout.') ||
    event.startsWith('withdrawal.') ||
    event.startsWith('transfer.')
  ) {
    return false;
  }
  const isExplicitTestEvent =
    event === '' ||
    event === 'ping' ||
    event === 'test' ||
    event === 'verify' ||
    event === 'verification' ||
    event === 'health' ||
    event === 'healthcheck' ||
    event.startsWith('webhook.') ||
    event.startsWith('endpoint.') ||
    event.endsWith('.test') ||
    event.endsWith('.ping') ||
    event.endsWith('.verify') ||
    obj.test === true;
  if (isExplicitTestEvent) {
    // Accepter même si un identifiant de test (ex. data.id ou event id) est présent,
    // dès lors qu'aucun payout_id / settlement_id / transaction_id financier réel n'est fourni.
    if (
      data.payout_id === undefined &&
      data.settlement_id === undefined &&
      data.transaction_id === undefined &&
      (event !== '' || data.id === undefined)
    ) {
      return true;
    }
  }
  return false;
}

function extractObject(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {};
  const obj = payload as Record<string, unknown>;
  let merged = obj;
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
    merged = { ...merged, ...(obj.data as Record<string, unknown>) };
  }
  if (obj.error && typeof obj.error === 'object' && !Array.isArray(obj.error)) {
    merged = { ...merged, ...(obj.error as Record<string, unknown>) };
  }
  return merged;
}

function extractErrorCode(obj: Record<string, unknown>): string | null {
  for (const candidate of [obj.code, obj.error_code, obj.errorCode]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return null;
}

function flattenValidationErrors(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') {
    const clean = value.trim();
    return clean ? [prefix ? `${prefix}: ${clean}` : clean] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry) => flattenValidationErrors(entry, prefix));
  }
  if (value && typeof value === 'object') {
    const out: string[] = [];
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'code' || key === 'error_code' || key === 'errorCode') continue;
      const nextPrefix = prefix ? `${prefix}.${key}` : key;
      out.push(...flattenValidationErrors(val, nextPrefix));
    }
    return out;
  }
  return [];
}

function formatSasPayError(httpStatus: number, obj: Record<string, unknown>, fallback: string): string {
  const code = extractErrorCode(obj);
  const rawMessage =
    typeof obj.message === 'string'
      ? obj.message.trim()
      : typeof obj.detail === 'string'
        ? obj.detail.trim()
        : typeof obj.error === 'string'
          ? obj.error.trim()
          : '';
  if (code === 'ip_not_whitelisted' || /ip.*whitelist|whitelist.*ip/i.test(rawMessage)) {
    return rawMessage || 'IP serveur non autorisée dans SasPay (ajoutez l’IP du serveur dans le tableau de bord SasPay).';
  }
  if (code === 'payout_not_enabled') {
    return rawMessage || 'Les payouts ne sont pas encore activés sur votre compte marchand SasPay.';
  }
  if (code === 'currency_country_mismatch') {
    return 'Devise incompatible avec la RDC sur SasPay (CDF requis).';
  }
  if (code === 'insufficient_balance' || /insufficient.*balance|solde.*insuffisant/i.test(rawMessage)) {
    return 'Solde marchand SasPay insuffisant pour effectuer ce décaissement.';
  }
  if (httpStatus === 401) {
    return 'Clé API SasPay invalide ou sans autorisation PAYOUT.';
  }
  if (rawMessage) return code ? `${rawMessage} (${code})` : rawMessage;
  const fieldErrors = flattenValidationErrors(obj);
  if (fieldErrors.length > 0) return `SasPay (${httpStatus}) : ${fieldErrors.slice(0, 3).join(' · ')}`;
  return code ? `${fallback} (${code})` : fallback;
}

export async function initializeSasPayPayout(
  credentials: SasPayCredentials,
  input: SasPayInitializeInput
): Promise<SasPayPayoutResult> {
  const url = `${saspayBaseUrl(credentials.mode)}/payouts/initialize/`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.secretKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({
        amount: formatMinorToDecimalString(input.amountMinorCdf),
        currency: 'CDF',
        country: 'CD',
        method: input.network,
        customer: {
          first_name: input.firstName.trim().slice(0, 60) || 'Collaborateur',
          last_name: input.lastName.trim().slice(0, 60) || 'Wab',
          phone: input.msisdn,
        },
        recipient: {
          msisdn: input.msisdn,
        },
        description: input.description.slice(0, 140),
      }),
      signal: AbortSignal.timeout(25_000),
    });
    const raw = (await response.json().catch(() => ({}))) as unknown;
    const obj = extractObject(raw);
    if (!response.ok) {
      return {
        ok: false,
        payoutId: null,
        reference: null,
        rawStatus: null,
        normalizedStatus: 'failed',
        httpStatus: response.status,
        errorCode: extractErrorCode(obj),
        error: formatSasPayError(response.status, obj, `SasPay a répondu ${response.status}.`),
      };
    }
    const payoutId =
      typeof obj.payout_id === 'string'
        ? obj.payout_id
        : typeof obj.id === 'string'
          ? obj.id
          : null;
    const reference =
      typeof obj.operator_reference === 'string'
        ? obj.operator_reference
        : typeof obj.reference === 'string'
          ? obj.reference
          : payoutId;
    const rawStatus = typeof obj.status === 'string' ? obj.status : 'PENDING';
    const normalizedStatus = mapSasPayStatus(rawStatus);
    return {
      ok: normalizedStatus !== 'failed',
      payoutId,
      reference,
      rawStatus,
      normalizedStatus,
      httpStatus: response.status,
      errorCode: normalizedStatus === 'failed' ? extractErrorCode(obj) : null,
      error: normalizedStatus === 'failed' ? formatSasPayError(response.status, obj, 'Décaissement refusé par SasPay.') : null,
    };
  } catch (error) {
    return {
      ok: false,
      payoutId: null,
      reference: null,
      rawStatus: null,
      normalizedStatus: 'pending',
      httpStatus: null,
      errorCode: 'network_error',
      error: error instanceof Error ? `SasPay injoignable : ${error.message}` : 'SasPay injoignable.',
    };
  }
}

export async function verifySasPayPayout(
  credentials: SasPayCredentials,
  payoutId: string
): Promise<SasPayPayoutResult> {
  const url = `${saspayBaseUrl(credentials.mode)}/payouts/${encodeURIComponent(payoutId)}/verify/`;
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${credentials.secretKey}` },
      signal: AbortSignal.timeout(20_000),
    });
    const raw = (await response.json().catch(() => ({}))) as unknown;
    const obj = extractObject(raw);
    if (!response.ok) {
      return {
        ok: false,
        payoutId,
        reference: null,
        rawStatus: null,
        normalizedStatus: 'pending',
        httpStatus: response.status,
        errorCode: extractErrorCode(obj),
        error: formatSasPayError(response.status, obj, `Vérification SasPay impossible (${response.status}).`),
      };
    }
    const rawStatus = typeof obj.status === 'string' ? obj.status : 'PENDING';
    const normalizedStatus = mapSasPayStatus(rawStatus);
    const reference =
      typeof obj.operator_reference === 'string'
        ? obj.operator_reference
        : typeof obj.reference === 'string'
          ? obj.reference
          : payoutId;
    return {
      ok: true,
      payoutId: typeof obj.payout_id === 'string' ? obj.payout_id : payoutId,
      reference,
      rawStatus,
      normalizedStatus,
      httpStatus: response.status,
      errorCode: normalizedStatus === 'failed' ? extractErrorCode(obj) : null,
      error: normalizedStatus === 'failed' ? formatSasPayError(response.status, obj, 'Paiement refusé par l’opérateur.') : null,
    };
  } catch (error) {
    return {
      ok: false,
      payoutId,
      reference: null,
      rawStatus: null,
      normalizedStatus: 'pending',
      httpStatus: null,
      errorCode: 'network_error',
      error: error instanceof Error ? `SasPay injoignable : ${error.message}` : 'SasPay injoignable.',
    };
  }
}

export async function fetchSasPayMerchantBalances(
  credentials: SasPayCredentials
): Promise<{ ok: boolean; balances: SasPayBalanceEntry[]; error?: string }> {
  const url = `${saspayBaseUrl(credentials.mode)}/merchant-balances/?page_size=100`;
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${credentials.secretKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    const raw = (await response.json().catch(() => ({}))) as unknown;
    const rawObj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
    const nestedData =
      rawObj?.data && typeof rawObj.data === 'object' && !Array.isArray(rawObj.data)
        ? (rawObj.data as Record<string, unknown>)
        : null;
    const list = Array.isArray(raw)
      ? raw
      : Array.isArray(nestedData?.results)
        ? (nestedData.results as unknown[])
        : Array.isArray(rawObj?.results)
          ? (rawObj.results as unknown[])
          : Array.isArray(rawObj?.data)
            ? (rawObj.data as unknown[])
            : [];
    if (!response.ok) {
      return {
        ok: false,
        balances: [],
        error: formatSasPayError(response.status, extractObject(raw), `SasPay a répondu ${response.status}.`),
      };
    }
    const allBalances: SasPayBalanceEntry[] = list
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => ({
        country: String(item.country ?? item.country_code ?? ''),
        currency: String(item.currency ?? ''),
        availableAmount: String(item.available_amount ?? item.available ?? '0.00'),
        pendingAmount: String(item.pending_amount ?? item.pending ?? '0.00'),
        isFrozen: item.is_frozen === true,
      }));
    const balances = allBalances
      .filter((b) => b.country === 'CD' || Number(b.availableAmount) > 0 || Number(b.pendingAmount) > 0)
      .sort((a, b) => Number(b.country === 'CD') - Number(a.country === 'CD') || Number(b.availableAmount) - Number(a.availableAmount));
    return { ok: true, balances: balances.length > 0 ? balances : allBalances.slice(0, 5) };
  } catch (error) {
    return {
      ok: false,
      balances: [],
      error: error instanceof Error ? `SasPay injoignable : ${error.message}` : 'SasPay injoignable.',
    };
  }
}
