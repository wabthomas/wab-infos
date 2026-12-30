import { db } from './database';
import { maskCryptomusSecret, type CryptomusCredentials } from './cryptomus';
import type { PayinProviderChoice, PayoutProviderChoice } from './pawapay-settings';

export interface CryptomusSettingsView {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  merchantUuid: string;
  hasPaymentApiKey: boolean;
  hasPayoutApiKey: boolean;
  paymentApiKeyMask: string;
  payoutApiKeyMask: string;
  defaultPayoutCurrency: string;
  defaultPayoutNetwork: string;
  payoutIsSubtract: boolean;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  usdToCdfRate: number;
  updatedAt: string | null;
  updatedBy: string;
}

export interface ResolvedCryptomusSettings {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  merchantUuid: string;
  paymentApiKey: string;
  payoutApiKey: string;
  defaultPayoutCurrency: string;
  defaultPayoutNetwork: string;
  payoutIsSubtract: boolean;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  usdToCdfRate: number;
}

export interface CryptomusSettingsInput {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  merchantUuid?: string;
  paymentApiKey?: string;
  payoutApiKey?: string;
  clearPaymentApiKey?: boolean;
  clearPayoutApiKey?: boolean;
  defaultPayoutCurrency: string;
  defaultPayoutNetwork: string;
  payoutIsSubtract: boolean;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  usdToCdfRate: number;
}

const DEFAULT_RATE = 2800;

interface CryptomusRow {
  enabled: boolean;
  merchant_uuid: string;
  payment_api_key: string;
  payout_api_key: string;
  default_payout_currency: string;
  default_payout_network: string;
  payout_is_subtract: boolean;
  auto_payout_enabled: boolean;
  payin_enabled: boolean;
  public_support_payin_enabled: boolean;
  usd_to_cdf_rate: string | number;
  updated_at: string | Date | null;
  updated_by: string;
}

async function withRhClient<T>(fn: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

function isMissingRelationOrColumn(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === '42P01' || code === '42703';
}

function cleanSecretInput(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /•/.test(trimmed)) return undefined;
  if (/[\u0000-\u001f\u007f]/.test(trimmed) || trimmed.length > 2000) return undefined;
  return trimmed;
}

function cleanCodeInput(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return cleaned.slice(0, 20) || fallback;
}

function normalizePayoutProvider(raw: unknown): PayoutProviderChoice {
  if (raw === 'maishapay' || raw === 'pawapay' || raw === 'cryptomus' || raw === 'kotanipay') return raw;
  return 'saspay';
}

function normalizePayinProvider(raw: unknown): PayinProviderChoice {
  if (raw === 'pawapay' || raw === 'cryptomus' || raw === 'kotanipay') return raw;
  return 'maishapay';
}

export function validateCryptomusSettings(body: unknown): CryptomusSettingsInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const raw = body as Record<string, unknown>;
  const rate = Number(raw.usdToCdfRate ?? DEFAULT_RATE);
  if (!Number.isFinite(rate) || rate < 100 || rate > 100_000) return null;

  const merchantUuid = typeof raw.merchantUuid === 'string'
    ? raw.merchantUuid.trim().slice(0, 120)
    : undefined;

  return {
    activePayoutProvider: normalizePayoutProvider(raw.activePayoutProvider),
    activePayinProvider: normalizePayinProvider(raw.activePayinProvider),
    enabled: Boolean(raw.enabled),
    merchantUuid,
    paymentApiKey: cleanSecretInput(raw.paymentApiKey),
    payoutApiKey: cleanSecretInput(raw.payoutApiKey),
    clearPaymentApiKey: raw.clearPaymentApiKey === true,
    clearPayoutApiKey: raw.clearPayoutApiKey === true,
    defaultPayoutCurrency: cleanCodeInput(raw.defaultPayoutCurrency, 'USDT'),
    defaultPayoutNetwork: cleanCodeInput(raw.defaultPayoutNetwork, 'TRON'),
    payoutIsSubtract: Boolean(raw.payoutIsSubtract),
    autoPayoutEnabled: Boolean(raw.autoPayoutEnabled),
    payinEnabled: raw.payinEnabled === undefined ? true : Boolean(raw.payinEnabled),
    publicSupportPayinEnabled:
      raw.publicSupportPayinEnabled === undefined ? true : Boolean(raw.publicSupportPayinEnabled),
    usdToCdfRate: Math.round(rate * 100) / 100,
  };
}

function defaultView(
  activePayoutProvider: PayoutProviderChoice = 'saspay',
  activePayinProvider: PayinProviderChoice = 'maishapay',
): CryptomusSettingsView {
  return {
    activePayoutProvider,
    activePayinProvider,
    enabled: false,
    merchantUuid: process.env.CRYPTOMUS_MERCHANT_UUID?.trim() || '',
    hasPaymentApiKey: Boolean(process.env.CRYPTOMUS_PAYMENT_API_KEY?.trim()),
    hasPayoutApiKey: Boolean(process.env.CRYPTOMUS_PAYOUT_API_KEY?.trim()),
    paymentApiKeyMask: maskCryptomusSecret(process.env.CRYPTOMUS_PAYMENT_API_KEY?.trim() || ''),
    payoutApiKeyMask: maskCryptomusSecret(process.env.CRYPTOMUS_PAYOUT_API_KEY?.trim() || ''),
    defaultPayoutCurrency: 'USDT',
    defaultPayoutNetwork: 'TRON',
    payoutIsSubtract: false,
    autoPayoutEnabled: false,
    payinEnabled: true,
    publicSupportPayinEnabled: true,
    usdToCdfRate: DEFAULT_RATE,
    updatedAt: null,
    updatedBy: '',
  };
}

function parseRowToView(
  row: CryptomusRow,
  activePayoutProvider: PayoutProviderChoice,
  activePayinProvider: PayinProviderChoice,
): CryptomusSettingsView {
  const rate = Number(row.usd_to_cdf_rate);
  const paymentKey = row.payment_api_key || process.env.CRYPTOMUS_PAYMENT_API_KEY?.trim() || '';
  const payoutKey = row.payout_api_key || process.env.CRYPTOMUS_PAYOUT_API_KEY?.trim() || '';
  return {
    activePayoutProvider,
    activePayinProvider,
    enabled: Boolean(row.enabled),
    merchantUuid: row.merchant_uuid || process.env.CRYPTOMUS_MERCHANT_UUID?.trim() || '',
    hasPaymentApiKey: Boolean(paymentKey),
    hasPayoutApiKey: Boolean(payoutKey),
    paymentApiKeyMask: maskCryptomusSecret(paymentKey),
    payoutApiKeyMask: maskCryptomusSecret(payoutKey),
    defaultPayoutCurrency: row.default_payout_currency || 'USDT',
    defaultPayoutNetwork: row.default_payout_network || 'TRON',
    payoutIsSubtract: Boolean(row.payout_is_subtract),
    autoPayoutEnabled: Boolean(row.auto_payout_enabled),
    payinEnabled: Boolean(row.payin_enabled),
    publicSupportPayinEnabled: Boolean(row.public_support_payin_enabled),
    usdToCdfRate: Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_RATE,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    updatedBy: row.updated_by || '',
  };
}

async function readActiveProviders(client: import('pg').PoolClient): Promise<{
  payout: PayoutProviderChoice;
  payin: PayinProviderChoice;
}> {
  try {
    const res = await client.query<{ active_payout_provider: string; active_payin_provider: string }>(
      `SELECT active_payout_provider, active_payin_provider FROM redaction_rh.saspay_settings WHERE id = true`,
    );
    return {
      payout: normalizePayoutProvider(res.rows[0]?.active_payout_provider),
      payin: normalizePayinProvider(res.rows[0]?.active_payin_provider),
    };
  } catch (err) {
    if (isMissingRelationOrColumn(err)) return { payout: 'saspay', payin: 'maishapay' };
    throw err;
  }
}

export async function resolveCryptomusSettings(): Promise<ResolvedCryptomusSettings | null> {
  return withRhClient(async (client) => {
    const active = await readActiveProviders(client);
    let row: CryptomusRow | undefined;
    try {
      const res = await client.query<CryptomusRow>(
        `SELECT enabled, merchant_uuid, payment_api_key, payout_api_key,
                default_payout_currency, default_payout_network, payout_is_subtract,
                auto_payout_enabled, payin_enabled, public_support_payin_enabled,
                usd_to_cdf_rate, updated_at, updated_by
         FROM redaction_rh.cryptomus_settings WHERE id = true`,
      );
      row = res.rows[0];
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return null;
      throw err;
    }

    const rate = Number(row?.usd_to_cdf_rate ?? DEFAULT_RATE);
    return {
      activePayoutProvider: active.payout,
      activePayinProvider: active.payin,
      enabled: Boolean(row?.enabled),
      merchantUuid: row?.merchant_uuid || process.env.CRYPTOMUS_MERCHANT_UUID?.trim() || '',
      paymentApiKey: row?.payment_api_key || process.env.CRYPTOMUS_PAYMENT_API_KEY?.trim() || '',
      payoutApiKey: row?.payout_api_key || process.env.CRYPTOMUS_PAYOUT_API_KEY?.trim() || '',
      defaultPayoutCurrency: row?.default_payout_currency || 'USDT',
      defaultPayoutNetwork: row?.default_payout_network || 'TRON',
      payoutIsSubtract: Boolean(row?.payout_is_subtract),
      autoPayoutEnabled: Boolean(row?.auto_payout_enabled),
      payinEnabled: row ? Boolean(row.payin_enabled) : true,
      publicSupportPayinEnabled: row ? Boolean(row.public_support_payin_enabled) : true,
      usdToCdfRate: Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_RATE,
    };
  });
}

export async function getCryptomusCredentials(): Promise<CryptomusCredentials | null> {
  const settings = await resolveCryptomusSettings();
  if (!settings || !settings.merchantUuid) return null;
  return {
    merchantUuid: settings.merchantUuid,
    paymentApiKey: settings.paymentApiKey,
    payoutApiKey: settings.payoutApiKey,
  };
}

export async function getCryptomusSettingsView(): Promise<CryptomusSettingsView> {
  return withRhClient(async (client) => {
    const active = await readActiveProviders(client);
    try {
      const res = await client.query<CryptomusRow>(
        `SELECT enabled, merchant_uuid, payment_api_key, payout_api_key,
                default_payout_currency, default_payout_network, payout_is_subtract,
                auto_payout_enabled, payin_enabled, public_support_payin_enabled,
                usd_to_cdf_rate, updated_at, updated_by
         FROM redaction_rh.cryptomus_settings WHERE id = true`,
      );
      if (!res.rows[0]) return defaultView(active.payout, active.payin);
      return parseRowToView(res.rows[0], active.payout, active.payin);
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return defaultView(active.payout, active.payin);
      throw err;
    }
  });
}

export async function saveCryptomusSettings(
  input: CryptomusSettingsInput,
  actor: string,
): Promise<CryptomusSettingsView> {
  return withRhClient(async (client) => {
    await client.query('BEGIN');
    try {
      const curRes = await client.query<CryptomusRow>(
        `SELECT merchant_uuid, payment_api_key, payout_api_key FROM redaction_rh.cryptomus_settings WHERE id = true`,
      );
      const cur = curRes.rows[0];
      const nextMerchant = input.merchantUuid !== undefined
        ? input.merchantUuid
        : (cur?.merchant_uuid ?? '');
      const nextPaymentKey = input.clearPaymentApiKey
        ? ''
        : (input.paymentApiKey ?? cur?.payment_api_key ?? '');
      const nextPayoutKey = input.clearPayoutApiKey
        ? ''
        : (input.payoutApiKey ?? cur?.payout_api_key ?? '');

      const res = await client.query<CryptomusRow>(
        `INSERT INTO redaction_rh.cryptomus_settings (
           id, enabled, merchant_uuid, payment_api_key, payout_api_key,
           default_payout_currency, default_payout_network, payout_is_subtract,
           auto_payout_enabled, payin_enabled, public_support_payin_enabled,
           usd_to_cdf_rate, updated_at, updated_by
         ) VALUES (true, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), $12)
         ON CONFLICT (id) DO UPDATE SET
           enabled = EXCLUDED.enabled,
           merchant_uuid = EXCLUDED.merchant_uuid,
           payment_api_key = EXCLUDED.payment_api_key,
           payout_api_key = EXCLUDED.payout_api_key,
           default_payout_currency = EXCLUDED.default_payout_currency,
           default_payout_network = EXCLUDED.default_payout_network,
           payout_is_subtract = EXCLUDED.payout_is_subtract,
           auto_payout_enabled = EXCLUDED.auto_payout_enabled,
           payin_enabled = EXCLUDED.payin_enabled,
           public_support_payin_enabled = EXCLUDED.public_support_payin_enabled,
           usd_to_cdf_rate = EXCLUDED.usd_to_cdf_rate,
           updated_at = now(),
           updated_by = EXCLUDED.updated_by
         RETURNING enabled, merchant_uuid, payment_api_key, payout_api_key,
                   default_payout_currency, default_payout_network, payout_is_subtract,
                   auto_payout_enabled, payin_enabled, public_support_payin_enabled,
                   usd_to_cdf_rate, updated_at, updated_by`,
        [
          input.enabled,
          nextMerchant,
          nextPaymentKey,
          nextPayoutKey,
          input.defaultPayoutCurrency,
          input.defaultPayoutNetwork,
          input.payoutIsSubtract,
          input.autoPayoutEnabled,
          input.payinEnabled,
          input.publicSupportPayinEnabled,
          input.usdToCdfRate,
          actor,
        ],
      );

      await client.query(
        `INSERT INTO redaction_rh.saspay_settings (
           id, active_payout_provider, active_payin_provider, updated_at, updated_by
         ) VALUES (true, $1, $2, now(), $3)
         ON CONFLICT (id) DO UPDATE SET
           active_payout_provider = EXCLUDED.active_payout_provider,
           active_payin_provider = EXCLUDED.active_payin_provider,
           updated_at = now(),
           updated_by = EXCLUDED.updated_by`,
        [input.activePayoutProvider, input.activePayinProvider, actor],
      );

      await client.query('COMMIT');
      return parseRowToView(res.rows[0], input.activePayoutProvider, input.activePayinProvider);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    }
  });
}
