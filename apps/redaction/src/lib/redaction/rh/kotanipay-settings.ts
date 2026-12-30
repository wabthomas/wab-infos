import { db } from './database';
import { maskKotaniPaySecret, type KotaniPayCredentials, type KotaniPayMode } from './kotanipay';
import type { PayinProviderChoice, PayoutProviderChoice } from './pawapay-settings';

export interface KotaniPaySettingsView {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  mode: KotaniPayMode;
  hasSandboxApiKey: boolean;
  hasLiveApiKey: boolean;
  sandboxApiKeyMask: string;
  liveApiKeyMask: string;
  sandboxWalletId: string;
  liveWalletId: string;
  hasWebhookSecret: boolean;
  webhookSecretMask: string;
  defaultCountryCode: string;
  defaultCurrency: 'CDF' | 'USD';
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  updatedAt: string | null;
  updatedBy: string;
}

export interface ResolvedKotaniPaySettings {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  mode: KotaniPayMode;
  apiKey: string;
  walletId: string;
  webhookSecret: string;
  defaultCountryCode: string;
  defaultCurrency: 'CDF' | 'USD';
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
}

export interface KotaniPaySettingsInput {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  mode: KotaniPayMode;
  sandboxApiKey?: string;
  liveApiKey?: string;
  clearSandboxApiKey?: boolean;
  clearLiveApiKey?: boolean;
  sandboxWalletId?: string;
  liveWalletId?: string;
  webhookSecret?: string;
  clearWebhookSecret?: boolean;
  defaultCountryCode: string;
  defaultCurrency: 'CDF' | 'USD';
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
}

const DEFAULT_RATE = 2800;

interface KotaniPayRow {
  enabled: boolean;
  mode: string;
  sandbox_api_key: string;
  live_api_key: string;
  sandbox_wallet_id: string;
  live_wallet_id: string;
  webhook_secret: string;
  default_country_code: string;
  default_currency: string;
  auto_payout_enabled: boolean;
  payin_enabled: boolean;
  public_support_payin_enabled: boolean;
  allow_usd_to_cdf: boolean;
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
  const trimmed = raw.replace(/^bearer\s+/i, '').trim();
  if (!trimmed || /•/.test(trimmed)) return undefined;
  if (/[\u0000-\u001f\u007f]/.test(trimmed) || trimmed.length > 2000) return undefined;
  return trimmed;
}

function cleanIdInput(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (/[\u0000-\u001f\u007f]/.test(trimmed) || trimmed.length > 160) return undefined;
  return trimmed;
}

function cleanCountryCode(raw: unknown): string {
  if (typeof raw !== 'string') return 'CD';
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z]/g, '');
  return cleaned.length >= 2 ? cleaned.slice(0, 4) : 'CD';
}

function normalizePayoutProvider(raw: unknown): PayoutProviderChoice {
  if (raw === 'maishapay' || raw === 'pawapay' || raw === 'cryptomus' || raw === 'kotanipay') {
    return raw;
  }
  return 'saspay';
}

function normalizePayinProvider(raw: unknown): PayinProviderChoice {
  if (raw === 'pawapay' || raw === 'cryptomus' || raw === 'kotanipay') return raw;
  return 'maishapay';
}

export function validateKotaniPaySettings(body: unknown): KotaniPaySettingsInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const raw = body as Record<string, unknown>;
  if (raw.mode !== 'sandbox' && raw.mode !== 'live') return null;
  const mode: KotaniPayMode = raw.mode;
  const rate = Number(raw.usdToCdfRate ?? DEFAULT_RATE);
  if (!Number.isFinite(rate) || rate < 100 || rate > 100_000) return null;

  return {
    activePayoutProvider: normalizePayoutProvider(raw.activePayoutProvider),
    activePayinProvider: normalizePayinProvider(raw.activePayinProvider),
    enabled: Boolean(raw.enabled),
    mode,
    sandboxApiKey: cleanSecretInput(raw.sandboxApiKey),
    liveApiKey: cleanSecretInput(raw.liveApiKey),
    clearSandboxApiKey: raw.clearSandboxApiKey === true,
    clearLiveApiKey: raw.clearLiveApiKey === true,
    sandboxWalletId: cleanIdInput(raw.sandboxWalletId),
    liveWalletId: cleanIdInput(raw.liveWalletId),
    webhookSecret: cleanSecretInput(raw.webhookSecret),
    clearWebhookSecret: raw.clearWebhookSecret === true,
    defaultCountryCode: cleanCountryCode(raw.defaultCountryCode),
    defaultCurrency: raw.defaultCurrency === 'USD' ? 'USD' : 'CDF',
    autoPayoutEnabled: Boolean(raw.autoPayoutEnabled),
    payinEnabled: raw.payinEnabled === undefined ? true : Boolean(raw.payinEnabled),
    publicSupportPayinEnabled:
      raw.publicSupportPayinEnabled === undefined ? true : Boolean(raw.publicSupportPayinEnabled),
    allowUsdToCdf: raw.allowUsdToCdf === undefined ? true : Boolean(raw.allowUsdToCdf),
    usdToCdfRate: Math.round(rate * 100) / 100,
  };
}

function defaultView(
  activePayoutProvider: PayoutProviderChoice = 'saspay',
  activePayinProvider: PayinProviderChoice = 'maishapay',
): KotaniPaySettingsView {
  const sbKey = process.env.KOTANIPAY_SANDBOX_API_KEY?.trim() || '';
  const lvKey = process.env.KOTANIPAY_LIVE_API_KEY?.trim() || '';
  const wh = process.env.KOTANIPAY_WEBHOOK_SECRET?.trim() || '';
  return {
    activePayoutProvider,
    activePayinProvider,
    enabled: false,
    mode: 'sandbox',
    hasSandboxApiKey: Boolean(sbKey),
    hasLiveApiKey: Boolean(lvKey),
    sandboxApiKeyMask: maskKotaniPaySecret(sbKey),
    liveApiKeyMask: maskKotaniPaySecret(lvKey),
    sandboxWalletId: process.env.KOTANIPAY_SANDBOX_WALLET_ID?.trim() || '',
    liveWalletId: process.env.KOTANIPAY_LIVE_WALLET_ID?.trim() || '',
    hasWebhookSecret: Boolean(wh),
    webhookSecretMask: maskKotaniPaySecret(wh),
    defaultCountryCode: 'CD',
    defaultCurrency: 'CDF',
    autoPayoutEnabled: false,
    payinEnabled: true,
    publicSupportPayinEnabled: true,
    allowUsdToCdf: true,
    usdToCdfRate: DEFAULT_RATE,
    updatedAt: null,
    updatedBy: '',
  };
}

function parseRowToView(
  row: KotaniPayRow,
  activePayoutProvider: PayoutProviderChoice,
  activePayinProvider: PayinProviderChoice,
): KotaniPaySettingsView {
  const rate = Number(row.usd_to_cdf_rate);
  const sbKey = row.sandbox_api_key || process.env.KOTANIPAY_SANDBOX_API_KEY?.trim() || '';
  const lvKey = row.live_api_key || process.env.KOTANIPAY_LIVE_API_KEY?.trim() || '';
  const sbWallet = row.sandbox_wallet_id || process.env.KOTANIPAY_SANDBOX_WALLET_ID?.trim() || '';
  const lvWallet = row.live_wallet_id || process.env.KOTANIPAY_LIVE_WALLET_ID?.trim() || '';
  const wh = row.webhook_secret || process.env.KOTANIPAY_WEBHOOK_SECRET?.trim() || '';
  return {
    activePayoutProvider,
    activePayinProvider,
    enabled: Boolean(row.enabled),
    mode: row.mode === 'live' ? 'live' : 'sandbox',
    hasSandboxApiKey: Boolean(sbKey),
    hasLiveApiKey: Boolean(lvKey),
    sandboxApiKeyMask: maskKotaniPaySecret(sbKey),
    liveApiKeyMask: maskKotaniPaySecret(lvKey),
    sandboxWalletId: sbWallet,
    liveWalletId: lvWallet,
    hasWebhookSecret: Boolean(wh),
    webhookSecretMask: maskKotaniPaySecret(wh),
    defaultCountryCode: row.default_country_code || 'CD',
    defaultCurrency: row.default_currency === 'USD' ? 'USD' : 'CDF',
    autoPayoutEnabled: Boolean(row.auto_payout_enabled),
    payinEnabled: Boolean(row.payin_enabled),
    publicSupportPayinEnabled: Boolean(row.public_support_payin_enabled),
    allowUsdToCdf: Boolean(row.allow_usd_to_cdf),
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

export async function getKotaniPaySettingsView(): Promise<KotaniPaySettingsView> {
  return withRhClient(async (client) => {
    const active = await readActiveProviders(client);
    try {
      const res = await client.query<KotaniPayRow>(
        `SELECT enabled, mode, sandbox_api_key, live_api_key, sandbox_wallet_id, live_wallet_id,
                webhook_secret, default_country_code, default_currency, auto_payout_enabled,
                payin_enabled, public_support_payin_enabled, allow_usd_to_cdf, usd_to_cdf_rate,
                updated_at, updated_by
         FROM redaction_rh.kotanipay_settings WHERE id = true`,
      );
      if (!res.rows[0]) return defaultView(active.payout, active.payin);
      return parseRowToView(res.rows[0], active.payout, active.payin);
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return defaultView(active.payout, active.payin);
      throw err;
    }
  });
}

export async function resolveKotaniPaySettings(): Promise<ResolvedKotaniPaySettings | null> {
  return withRhClient(async (client) => {
    const active = await readActiveProviders(client);
    let row: KotaniPayRow | undefined;
    try {
      const res = await client.query<KotaniPayRow>(
        `SELECT enabled, mode, sandbox_api_key, live_api_key, sandbox_wallet_id, live_wallet_id,
                webhook_secret, default_country_code, default_currency, auto_payout_enabled,
                payin_enabled, public_support_payin_enabled, allow_usd_to_cdf, usd_to_cdf_rate,
                updated_at, updated_by
         FROM redaction_rh.kotanipay_settings WHERE id = true`,
      );
      row = res.rows[0];
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return null;
      throw err;
    }

    const mode: KotaniPayMode = row?.mode === 'live' ? 'live' : 'sandbox';
    const apiKey = mode === 'live'
      ? (row?.live_api_key || process.env.KOTANIPAY_LIVE_API_KEY?.trim() || '')
      : (row?.sandbox_api_key || process.env.KOTANIPAY_SANDBOX_API_KEY?.trim() || '');
    const walletId = mode === 'live'
      ? (row?.live_wallet_id || process.env.KOTANIPAY_LIVE_WALLET_ID?.trim() || '')
      : (row?.sandbox_wallet_id || process.env.KOTANIPAY_SANDBOX_WALLET_ID?.trim() || '');
    const webhookSecret = row?.webhook_secret || process.env.KOTANIPAY_WEBHOOK_SECRET?.trim() || '';
    const rate = Number(row?.usd_to_cdf_rate ?? DEFAULT_RATE);

    return {
      activePayoutProvider: active.payout,
      activePayinProvider: active.payin,
      enabled: Boolean(row?.enabled),
      mode,
      apiKey,
      walletId,
      webhookSecret,
      defaultCountryCode: row?.default_country_code || 'CD',
      defaultCurrency: row?.default_currency === 'USD' ? 'USD' : 'CDF',
      autoPayoutEnabled: Boolean(row?.auto_payout_enabled),
      payinEnabled: row ? Boolean(row.payin_enabled) : true,
      publicSupportPayinEnabled: row ? Boolean(row.public_support_payin_enabled) : true,
      allowUsdToCdf: row ? Boolean(row.allow_usd_to_cdf) : true,
      usdToCdfRate: Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_RATE,
    };
  });
}

export async function getKotaniPayCredentialsForMode(
  mode: KotaniPayMode,
): Promise<KotaniPayCredentials | null> {
  return withRhClient(async (client) => {
    let row: KotaniPayRow | undefined;
    try {
      const res = await client.query<KotaniPayRow>(
        `SELECT sandbox_api_key, live_api_key, sandbox_wallet_id, live_wallet_id, webhook_secret
         FROM redaction_rh.kotanipay_settings WHERE id = true`,
      );
      row = res.rows[0];
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return null;
      throw err;
    }

    const apiKey = mode === 'live'
      ? (row?.live_api_key || process.env.KOTANIPAY_LIVE_API_KEY?.trim() || '')
      : (row?.sandbox_api_key || process.env.KOTANIPAY_SANDBOX_API_KEY?.trim() || '');
    const walletId = mode === 'live'
      ? (row?.live_wallet_id || process.env.KOTANIPAY_LIVE_WALLET_ID?.trim() || '')
      : (row?.sandbox_wallet_id || process.env.KOTANIPAY_SANDBOX_WALLET_ID?.trim() || '');
    const webhookSecret = row?.webhook_secret || process.env.KOTANIPAY_WEBHOOK_SECRET?.trim() || '';
    if (!apiKey) return null;
    return { mode, apiKey, walletId, webhookSecret };
  });
}

export async function saveKotaniPaySettings(
  input: KotaniPaySettingsInput,
  actorEmail: string,
): Promise<KotaniPaySettingsView> {
  return withRhClient(async (client) => {
    await client.query('BEGIN');
    try {
      const existing = await client.query<KotaniPayRow>(
        `SELECT sandbox_api_key, live_api_key, sandbox_wallet_id, live_wallet_id, webhook_secret
         FROM redaction_rh.kotanipay_settings WHERE id = true FOR UPDATE`,
      );
      const prev = existing.rows[0];

      const nextSandboxKey = input.clearSandboxApiKey
        ? ''
        : (input.sandboxApiKey ?? prev?.sandbox_api_key ?? '');
      const nextLiveKey = input.clearLiveApiKey
        ? ''
        : (input.liveApiKey ?? prev?.live_api_key ?? '');
      const nextSandboxWallet =
        input.sandboxWalletId !== undefined ? input.sandboxWalletId : (prev?.sandbox_wallet_id ?? '');
      const nextLiveWallet =
        input.liveWalletId !== undefined ? input.liveWalletId : (prev?.live_wallet_id ?? '');
      const nextWebhookSecret = input.clearWebhookSecret
        ? ''
        : (input.webhookSecret ?? prev?.webhook_secret ?? '');

      const res = await client.query<KotaniPayRow>(
        `INSERT INTO redaction_rh.kotanipay_settings (
           id, enabled, mode, sandbox_api_key, live_api_key, sandbox_wallet_id, live_wallet_id,
           webhook_secret, default_country_code, default_currency, auto_payout_enabled,
           payin_enabled, public_support_payin_enabled, allow_usd_to_cdf, usd_to_cdf_rate,
           updated_at, updated_by
         ) VALUES (true, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, now(), $15)
         ON CONFLICT (id) DO UPDATE SET
           enabled = EXCLUDED.enabled,
           mode = EXCLUDED.mode,
           sandbox_api_key = EXCLUDED.sandbox_api_key,
           live_api_key = EXCLUDED.live_api_key,
           sandbox_wallet_id = EXCLUDED.sandbox_wallet_id,
           live_wallet_id = EXCLUDED.live_wallet_id,
           webhook_secret = EXCLUDED.webhook_secret,
           default_country_code = EXCLUDED.default_country_code,
           default_currency = EXCLUDED.default_currency,
           auto_payout_enabled = EXCLUDED.auto_payout_enabled,
           payin_enabled = EXCLUDED.payin_enabled,
           public_support_payin_enabled = EXCLUDED.public_support_payin_enabled,
           allow_usd_to_cdf = EXCLUDED.allow_usd_to_cdf,
           usd_to_cdf_rate = EXCLUDED.usd_to_cdf_rate,
           updated_at = now(),
           updated_by = EXCLUDED.updated_by
         RETURNING *`,
        [
          input.enabled,
          input.mode,
          nextSandboxKey,
          nextLiveKey,
          nextSandboxWallet,
          nextLiveWallet,
          nextWebhookSecret,
          input.defaultCountryCode,
          input.defaultCurrency,
          input.autoPayoutEnabled,
          input.payinEnabled,
          input.publicSupportPayinEnabled,
          input.allowUsdToCdf,
          input.usdToCdfRate,
          actorEmail,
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
        [input.activePayoutProvider, input.activePayinProvider, actorEmail],
      );

      await client.query(
        `INSERT INTO redaction_rh.audit_log (actor_email, action) VALUES ($1, 'kotanipay_settings_update')`,
        [actorEmail],
      );
      await client.query('COMMIT');
      return parseRowToView(res.rows[0], input.activePayoutProvider, input.activePayinProvider);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    }
  });
}
