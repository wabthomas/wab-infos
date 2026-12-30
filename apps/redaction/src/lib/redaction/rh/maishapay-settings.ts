import { db } from './database';
import { maskMaishaPayKey, type MaishaPayCredentials, type MaishaPayMode } from './maishapay';
import type { RhCurrency } from './money';
import {
  resolvePawaPaySettings,
  type PayinProviderChoice,
  type PayoutProviderChoice,
  type ResolvedPawaPaySettings,
} from './pawapay-settings';
import { resolveCryptomusSettings, type ResolvedCryptomusSettings } from './cryptomus-settings';
import { resolveKotaniPaySettings, type ResolvedKotaniPaySettings } from './kotanipay-settings';
import { resolveSasPaySettings, type ResolvedSasPaySettings } from './saspay-settings';

async function withRhClient<T>(fn: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export type PaymentGatewayProvider = PayoutProviderChoice;
export type PayinGatewayProvider = PayinProviderChoice;

export interface MaishaPaySettingsView {
  activeProvider: PaymentGatewayProvider;
  enabled: boolean;
  mode: MaishaPayMode;
  hasSandboxPublicKey: boolean;
  hasSandboxSecretKey: boolean;
  hasLivePublicKey: boolean;
  hasLiveSecretKey: boolean;
  sandboxPublicKeyMask: string;
  sandboxSecretKeyMask: string;
  livePublicKeyMask: string;
  liveSecretKeyMask: string;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  updatedAt: string | null;
  updatedBy: string;
}

export interface ResolvedMaishaPaySettings {
  activeProvider: PaymentGatewayProvider;
  enabled: boolean;
  mode: MaishaPayMode;
  publicApiKey: string;
  secretApiKey: string;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
}

export interface MaishaPaySettingsInput {
  activeProvider: PaymentGatewayProvider;
  enabled: boolean;
  mode: MaishaPayMode;
  sandboxPublicKey?: string;
  sandboxSecretKey?: string;
  livePublicKey?: string;
  liveSecretKey?: string;
  clearSandboxKeys?: boolean;
  clearLiveKeys?: boolean;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
}

export interface UnifiedPayoutGatewayConfig {
  provider: PaymentGatewayProvider;
  payinProvider: PayinGatewayProvider;
  enabled: boolean;
  mode: MaishaPayMode;
  autoPayoutEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  supportsUsdNative: boolean;
  supportedCurrencies: RhCurrency[];
  saspay: ResolvedSasPaySettings | null;
  maishapay: ResolvedMaishaPaySettings | null;
  pawapay: ResolvedPawaPaySettings | null;
  cryptomus: ResolvedCryptomusSettings | null;
  kotanipay: ResolvedKotaniPaySettings | null;
}

const DEFAULT_RATE = 2800;

interface MaishaPayRow {
  enabled: boolean;
  mode: string;
  sandbox_public_key: string;
  sandbox_secret_key: string;
  live_public_key: string;
  live_secret_key: string;
  auto_payout_enabled: boolean;
  payin_enabled: boolean;
  public_support_payin_enabled: boolean;
  allow_usd_to_cdf: boolean;
  usd_to_cdf_rate: string | number;
  updated_at: string | Date | null;
  updated_by: string;
}

function cleanSecretInput(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /•/.test(trimmed)) return undefined;
  if (/[\u0000-\u001f\u007f]/.test(trimmed) || trimmed.length > 500) return undefined;
  return trimmed;
}

export function validateMaishaPaySettings(body: unknown): MaishaPaySettingsInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const raw = body as Record<string, unknown>;
  const activeProvider: PaymentGatewayProvider =
    raw.activeProvider === 'pawapay'
      ? 'pawapay'
      : raw.activeProvider === 'maishapay'
        ? 'maishapay'
        : raw.activeProvider === 'cryptomus'
          ? 'cryptomus'
          : raw.activeProvider === 'kotanipay'
            ? 'kotanipay'
            : 'saspay';
  const mode: MaishaPayMode = raw.mode === 'live' ? 'live' : 'sandbox';
  if (raw.mode !== 'sandbox' && raw.mode !== 'live') return null;

  const rate = Number(raw.usdToCdfRate ?? DEFAULT_RATE);
  if (!Number.isFinite(rate) || rate < 100 || rate > 100_000) return null;

  return {
    activeProvider,
    enabled: Boolean(raw.enabled),
    mode,
    sandboxPublicKey: cleanSecretInput(raw.sandboxPublicKey),
    sandboxSecretKey: cleanSecretInput(raw.sandboxSecretKey),
    livePublicKey: cleanSecretInput(raw.livePublicKey),
    liveSecretKey: cleanSecretInput(raw.liveSecretKey),
    clearSandboxKeys: raw.clearSandboxKeys === true,
    clearLiveKeys: raw.clearLiveKeys === true,
    autoPayoutEnabled: Boolean(raw.autoPayoutEnabled),
    payinEnabled: raw.payinEnabled === undefined ? true : Boolean(raw.payinEnabled),
    publicSupportPayinEnabled:
      raw.publicSupportPayinEnabled === undefined ? true : Boolean(raw.publicSupportPayinEnabled),
    allowUsdToCdf: Boolean(raw.allowUsdToCdf),
    usdToCdfRate: Math.round(rate * 100) / 100,
  };
}

function defaultView(): MaishaPaySettingsView {
  return {
    activeProvider: 'saspay',
    enabled: false,
    mode: 'sandbox',
    hasSandboxPublicKey: false,
    hasSandboxSecretKey: false,
    hasLivePublicKey: false,
    hasLiveSecretKey: false,
    sandboxPublicKeyMask: '',
    sandboxSecretKeyMask: '',
    livePublicKeyMask: '',
    liveSecretKeyMask: '',
    autoPayoutEnabled: false,
    payinEnabled: true,
    publicSupportPayinEnabled: true,
    allowUsdToCdf: false,
    usdToCdfRate: DEFAULT_RATE,
    updatedAt: null,
    updatedBy: '',
  };
}

function parseRowToView(row: MaishaPayRow, activeProvider: PaymentGatewayProvider): MaishaPaySettingsView {
  const mode: MaishaPayMode = row.mode === 'live' ? 'live' : 'sandbox';
  const rate = Number(row.usd_to_cdf_rate);
  return {
    activeProvider,
    enabled: Boolean(row.enabled),
    mode,
    hasSandboxPublicKey: Boolean(row.sandbox_public_key),
    hasSandboxSecretKey: Boolean(row.sandbox_secret_key),
    hasLivePublicKey: Boolean(row.live_public_key),
    hasLiveSecretKey: Boolean(row.live_secret_key),
    sandboxPublicKeyMask: maskMaishaPayKey(row.sandbox_public_key),
    sandboxSecretKeyMask: maskMaishaPayKey(row.sandbox_secret_key),
    livePublicKeyMask: maskMaishaPayKey(row.live_public_key),
    liveSecretKeyMask: maskMaishaPayKey(row.live_secret_key),
    autoPayoutEnabled: Boolean(row.auto_payout_enabled),
    payinEnabled: Boolean(row.payin_enabled),
    publicSupportPayinEnabled: Boolean(row.public_support_payin_enabled),
    allowUsdToCdf: Boolean(row.allow_usd_to_cdf),
    usdToCdfRate: Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_RATE,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    updatedBy: row.updated_by || '',
  };
}

function isMissingRelationOrColumn(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === '42P01' || code === '42703';
}

export async function getActivePayoutProvider(): Promise<PaymentGatewayProvider> {
  return withRhClient(async (client) => {
    try {
      const res = await client.query<{ active_payout_provider: string }>(
        `SELECT active_payout_provider FROM redaction_rh.saspay_settings WHERE id = true`,
      );
      const val = res.rows[0]?.active_payout_provider;
      return val === 'pawapay'
        ? 'pawapay'
        : val === 'maishapay'
          ? 'maishapay'
          : val === 'cryptomus'
            ? 'cryptomus'
            : val === 'kotanipay'
              ? 'kotanipay'
              : 'saspay';
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return 'saspay';
      throw err;
    }
  });
}

export async function resolveMaishaPaySettings(): Promise<ResolvedMaishaPaySettings | null> {
  return withRhClient(async (client) => {
    let activeProvider: PaymentGatewayProvider = 'saspay';
    try {
      const pRes = await client.query<{ active_payout_provider: string }>(
        `SELECT active_payout_provider FROM redaction_rh.saspay_settings WHERE id = true`,
      );
      if (pRes.rows[0]?.active_payout_provider === 'pawapay') activeProvider = 'pawapay';
      else if (pRes.rows[0]?.active_payout_provider === 'maishapay') activeProvider = 'maishapay';
      else if (pRes.rows[0]?.active_payout_provider === 'cryptomus') activeProvider = 'cryptomus';
      else if (pRes.rows[0]?.active_payout_provider === 'kotanipay') activeProvider = 'kotanipay';
    } catch (err) {
      if (!isMissingRelationOrColumn(err)) throw err;
    }

    let row: MaishaPayRow | undefined;
    try {
      const res = await client.query<MaishaPayRow>(
        `SELECT enabled, mode, sandbox_public_key, sandbox_secret_key, live_public_key, live_secret_key,
                auto_payout_enabled, payin_enabled, public_support_payin_enabled, allow_usd_to_cdf,
                usd_to_cdf_rate, updated_at, updated_by
         FROM redaction_rh.maishapay_settings WHERE id = true`,
      );
      row = res.rows[0];
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return null;
      throw err;
    }

    const mode: MaishaPayMode = row?.mode === 'live' ? 'live' : 'sandbox';
    const envPublic = mode === 'live'
      ? process.env.MAISHAPAY_LIVE_PUBLIC_KEY?.trim() || ''
      : process.env.MAISHAPAY_SANDBOX_PUBLIC_KEY?.trim() || '';
    const envSecret = mode === 'live'
      ? process.env.MAISHAPAY_LIVE_SECRET_KEY?.trim() || ''
      : process.env.MAISHAPAY_SANDBOX_SECRET_KEY?.trim() || '';

    const dbPublic = mode === 'live'
      ? (row?.live_public_key || '')
      : (row?.sandbox_public_key || '');
    const dbSecret = mode === 'live'
      ? (row?.live_secret_key || '')
      : (row?.sandbox_secret_key || '');

    const rate = Number(row?.usd_to_cdf_rate ?? DEFAULT_RATE);
    return {
      activeProvider,
      enabled: Boolean(row?.enabled),
      mode,
      publicApiKey: dbPublic || envPublic,
      secretApiKey: dbSecret || envSecret,
      autoPayoutEnabled: Boolean(row?.auto_payout_enabled),
      payinEnabled: row ? Boolean(row.payin_enabled) : true,
      publicSupportPayinEnabled: row ? Boolean(row.public_support_payin_enabled) : true,
      allowUsdToCdf: Boolean(row?.allow_usd_to_cdf),
      usdToCdfRate: Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_RATE,
    };
  });
}

export async function getMaishaPayCredentialsForMode(
  mode?: MaishaPayMode,
): Promise<MaishaPayCredentials | null> {
  return withRhClient(async (client) => {
    try {
      const res = await client.query<MaishaPayRow>(
        `SELECT enabled, mode, sandbox_public_key, sandbox_secret_key, live_public_key, live_secret_key,
                auto_payout_enabled, payin_enabled, public_support_payin_enabled, allow_usd_to_cdf,
                usd_to_cdf_rate, updated_at, updated_by
         FROM redaction_rh.maishapay_settings WHERE id = true`,
      );
      const row = res.rows[0];
      const resolvedMode: MaishaPayMode = mode ?? (row?.mode === 'live' ? 'live' : 'sandbox');
      const publicApiKey = resolvedMode === 'live'
        ? (row?.live_public_key || process.env.MAISHAPAY_LIVE_PUBLIC_KEY?.trim() || '')
        : (row?.sandbox_public_key || process.env.MAISHAPAY_SANDBOX_PUBLIC_KEY?.trim() || '');
      const secretApiKey = resolvedMode === 'live'
        ? (row?.live_secret_key || process.env.MAISHAPAY_LIVE_SECRET_KEY?.trim() || '')
        : (row?.sandbox_secret_key || process.env.MAISHAPAY_SANDBOX_SECRET_KEY?.trim() || '');
      if (!publicApiKey || !secretApiKey) return null;
      return { mode: resolvedMode, publicApiKey, secretApiKey };
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return null;
      throw err;
    }
  });
}

export async function getMaishaPaySettingsView(): Promise<MaishaPaySettingsView> {
  return withRhClient(async (client) => {
    const activeProvider = await getActivePayoutProvider();
    try {
      const res = await client.query<MaishaPayRow>(
        `SELECT enabled, mode, sandbox_public_key, sandbox_secret_key, live_public_key, live_secret_key,
                auto_payout_enabled, payin_enabled, public_support_payin_enabled, allow_usd_to_cdf,
                usd_to_cdf_rate, updated_at, updated_by
         FROM redaction_rh.maishapay_settings WHERE id = true`,
      );
      if (!res.rows[0]) {
        return { ...defaultView(), activeProvider };
      }
      return parseRowToView(res.rows[0], activeProvider);
    } catch (err) {
      if (isMissingRelationOrColumn(err)) {
        return { ...defaultView(), activeProvider };
      }
      throw err;
    }
  });
}

export async function saveMaishaPaySettings(
  input: MaishaPaySettingsInput,
  actor: string,
): Promise<MaishaPaySettingsView> {
  return withRhClient(async (client) => {
    await client.query('BEGIN');
    try {
      const currentRes = await client.query<MaishaPayRow>(
        `SELECT enabled, mode, sandbox_public_key, sandbox_secret_key, live_public_key, live_secret_key,
                auto_payout_enabled, payin_enabled, public_support_payin_enabled, allow_usd_to_cdf,
                usd_to_cdf_rate, updated_at, updated_by
         FROM redaction_rh.maishapay_settings WHERE id = true`,
      );
      const cur = currentRes.rows[0];
      const nextSandboxPub = input.clearSandboxKeys
        ? ''
        : (input.sandboxPublicKey ?? cur?.sandbox_public_key ?? '');
      const nextSandboxSec = input.clearSandboxKeys
        ? ''
        : (input.sandboxSecretKey ?? cur?.sandbox_secret_key ?? '');
      const nextLivePub = input.clearLiveKeys
        ? ''
        : (input.livePublicKey ?? cur?.live_public_key ?? '');
      const nextLiveSec = input.clearLiveKeys
        ? ''
        : (input.liveSecretKey ?? cur?.live_secret_key ?? '');

      const res = await client.query<MaishaPayRow>(
        `INSERT INTO redaction_rh.maishapay_settings (
           id, enabled, mode, sandbox_public_key, sandbox_secret_key,
           live_public_key, live_secret_key, auto_payout_enabled,
           payin_enabled, public_support_payin_enabled, allow_usd_to_cdf, usd_to_cdf_rate,
           updated_at, updated_by
         ) VALUES (true, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), $12)
         ON CONFLICT (id) DO UPDATE SET
           enabled = EXCLUDED.enabled,
           mode = EXCLUDED.mode,
           sandbox_public_key = EXCLUDED.sandbox_public_key,
           sandbox_secret_key = EXCLUDED.sandbox_secret_key,
           live_public_key = EXCLUDED.live_public_key,
           live_secret_key = EXCLUDED.live_secret_key,
           auto_payout_enabled = EXCLUDED.auto_payout_enabled,
           payin_enabled = EXCLUDED.payin_enabled,
           public_support_payin_enabled = EXCLUDED.public_support_payin_enabled,
           allow_usd_to_cdf = EXCLUDED.allow_usd_to_cdf,
           usd_to_cdf_rate = EXCLUDED.usd_to_cdf_rate,
           updated_at = now(),
           updated_by = EXCLUDED.updated_by
         RETURNING enabled, mode, sandbox_public_key, sandbox_secret_key, live_public_key, live_secret_key,
                   auto_payout_enabled, payin_enabled, public_support_payin_enabled, allow_usd_to_cdf,
                   usd_to_cdf_rate, updated_at, updated_by`,
        [
          input.enabled,
          input.mode,
          nextSandboxPub,
          nextSandboxSec,
          nextLivePub,
          nextLiveSec,
          input.autoPayoutEnabled,
          input.payinEnabled,
          input.publicSupportPayinEnabled,
          input.allowUsdToCdf,
          input.usdToCdfRate,
          actor,
        ],
      );

      await client.query(
        `INSERT INTO redaction_rh.saspay_settings (id, active_payout_provider, updated_at, updated_by)
         VALUES (true, $1, now(), $2)
         ON CONFLICT (id) DO UPDATE SET
           active_payout_provider = EXCLUDED.active_payout_provider,
           updated_at = now(),
           updated_by = EXCLUDED.updated_by`,
        [input.activeProvider, actor],
      );

      await client.query('COMMIT');
      return parseRowToView(res.rows[0], input.activeProvider);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    }
  });
}

export async function resolveUnifiedPayoutGateway(): Promise<UnifiedPayoutGatewayConfig> {
  const [saspay, maishapay, pawapay, cryptomus, kotanipay] = await Promise.all([
    resolveSasPaySettings().catch(() => null),
    resolveMaishaPaySettings().catch(() => null),
    resolvePawaPaySettings().catch(() => null),
    resolveCryptomusSettings().catch(() => null),
    resolveKotaniPaySettings().catch(() => null),
  ]);

  const rawProvider =
    pawapay?.activePayoutProvider ??
    kotanipay?.activePayoutProvider ??
    cryptomus?.activePayoutProvider ??
    maishapay?.activeProvider ??
    'saspay';
  const provider: PaymentGatewayProvider =
    rawProvider === 'pawapay' ||
    rawProvider === 'maishapay' ||
    rawProvider === 'cryptomus' ||
    rawProvider === 'kotanipay'
      ? rawProvider
      : 'saspay';
  const rawPayin =
    pawapay?.activePayinProvider ??
    kotanipay?.activePayinProvider ??
    cryptomus?.activePayinProvider ??
    'maishapay';
  const payinProvider: PayinGatewayProvider =
    rawPayin === 'pawapay' || rawPayin === 'cryptomus' || rawPayin === 'kotanipay'
      ? rawPayin
      : 'maishapay';

  if (provider === 'kotanipay') {
    const enabled = Boolean(kotanipay?.enabled && kotanipay.apiKey && kotanipay.walletId);
    return {
      provider: 'kotanipay',
      payinProvider,
      enabled,
      mode: kotanipay?.mode ?? 'sandbox',
      autoPayoutEnabled: enabled && Boolean(kotanipay?.autoPayoutEnabled),
      allowUsdToCdf: Boolean(kotanipay?.allowUsdToCdf),
      usdToCdfRate: kotanipay?.usdToCdfRate ?? DEFAULT_RATE,
      supportsUsdNative: true,
      supportedCurrencies: ['CDF', 'USD'],
      saspay,
      maishapay,
      pawapay,
      cryptomus,
      kotanipay,
    };
  }

  if (provider === 'cryptomus') {
    const enabled = Boolean(
      cryptomus?.enabled && cryptomus.merchantUuid && cryptomus.payoutApiKey,
    );
    return {
      provider: 'cryptomus',
      payinProvider,
      enabled,
      mode: 'live',
      autoPayoutEnabled: enabled && Boolean(cryptomus?.autoPayoutEnabled),
      allowUsdToCdf: true,
      usdToCdfRate: cryptomus?.usdToCdfRate ?? DEFAULT_RATE,
      supportsUsdNative: true,
      supportedCurrencies: ['CDF', 'USD'],
      saspay,
      maishapay,
      pawapay,
      cryptomus,
      kotanipay,
    };
  }

  if (provider === 'pawapay') {
    const enabled = Boolean(pawapay?.enabled && pawapay.apiToken);
    return {
      provider: 'pawapay',
      payinProvider,
      enabled,
      mode: pawapay?.mode ?? 'sandbox',
      autoPayoutEnabled: enabled && Boolean(pawapay?.autoPayoutEnabled),
      allowUsdToCdf: Boolean(pawapay?.allowUsdToCdf),
      usdToCdfRate: pawapay?.usdToCdfRate ?? DEFAULT_RATE,
      supportsUsdNative: true,
      supportedCurrencies: ['CDF', 'USD'],
      saspay,
      maishapay,
      pawapay,
      cryptomus,
      kotanipay,
    };
  }

  if (provider === 'maishapay') {
    const enabled = Boolean(
      maishapay?.enabled && maishapay.publicApiKey && maishapay.secretApiKey,
    );
    return {
      provider: 'maishapay',
      payinProvider,
      enabled,
      mode: maishapay?.mode ?? 'sandbox',
      autoPayoutEnabled: enabled && Boolean(maishapay?.autoPayoutEnabled),
      allowUsdToCdf: Boolean(maishapay?.allowUsdToCdf),
      usdToCdfRate: maishapay?.usdToCdfRate ?? DEFAULT_RATE,
      supportsUsdNative: true,
      supportedCurrencies: ['CDF', 'USD'],
      saspay,
      maishapay,
      pawapay,
      cryptomus,
      kotanipay,
    };
  }

  const enabled = Boolean(saspay?.enabled && saspay.secretKey);
  return {
    provider: 'saspay',
    payinProvider,
    enabled,
    mode: saspay?.mode ?? 'sandbox',
    autoPayoutEnabled: enabled && Boolean(saspay?.autoPayoutEnabled),
    allowUsdToCdf: Boolean(saspay?.allowUsdToCdf),
    usdToCdfRate: saspay?.usdToCdfRate ?? DEFAULT_RATE,
    supportsUsdNative: false,
    supportedCurrencies: saspay?.allowUsdToCdf ? ['CDF', 'USD'] : ['CDF'],
    saspay,
    maishapay,
    pawapay,
    cryptomus,
    kotanipay,
  };
}
