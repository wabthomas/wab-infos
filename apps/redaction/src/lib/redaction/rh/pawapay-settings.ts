import { db } from './database';
import { maskPawaPayToken, type PawaPayCredentials, type PawaPayMode } from './pawapay';

export type PayoutProviderChoice = 'saspay' | 'maishapay' | 'pawapay' | 'cryptomus' | 'kotanipay';
export type PayinProviderChoice = 'maishapay' | 'pawapay' | 'cryptomus' | 'kotanipay';

export interface PawaPaySettingsView {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  mode: PawaPayMode;
  hasSandboxToken: boolean;
  hasLiveToken: boolean;
  sandboxTokenMask: string;
  liveTokenMask: string;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  updatedAt: string | null;
  updatedBy: string;
}

export interface ResolvedPawaPaySettings {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  mode: PawaPayMode;
  apiToken: string;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
}

export interface PawaPaySettingsInput {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  mode: PawaPayMode;
  sandboxToken?: string;
  liveToken?: string;
  clearSandboxToken?: boolean;
  clearLiveToken?: boolean;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
}

const DEFAULT_RATE = 2800;

interface PawaPayRow {
  enabled: boolean;
  mode: string;
  sandbox_api_token: string;
  live_api_token: string;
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

function cleanTokenInput(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.replace(/^bearer\s+/i, '').trim();
  if (!trimmed || /•/.test(trimmed)) return undefined;
  if (/[\u0000-\u001f\u007f]/.test(trimmed) || trimmed.length > 2000) return undefined;
  return trimmed;
}

function normalizePayoutProvider(raw: unknown): PayoutProviderChoice {
  if (raw === 'maishapay' || raw === 'pawapay' || raw === 'cryptomus' || raw === 'kotanipay') return raw;
  return 'saspay';
}

function normalizePayinProvider(raw: unknown): PayinProviderChoice {
  if (raw === 'pawapay' || raw === 'cryptomus' || raw === 'kotanipay') return raw;
  return 'maishapay';
}

export function validatePawaPaySettings(body: unknown): PawaPaySettingsInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const raw = body as Record<string, unknown>;
  if (raw.mode !== 'sandbox' && raw.mode !== 'live') return null;
  const mode: PawaPayMode = raw.mode;
  const rate = Number(raw.usdToCdfRate ?? DEFAULT_RATE);
  if (!Number.isFinite(rate) || rate < 100 || rate > 100_000) return null;

  return {
    activePayoutProvider: normalizePayoutProvider(raw.activePayoutProvider),
    activePayinProvider: normalizePayinProvider(raw.activePayinProvider),
    enabled: Boolean(raw.enabled),
    mode,
    sandboxToken: cleanTokenInput(raw.sandboxToken),
    liveToken: cleanTokenInput(raw.liveToken),
    clearSandboxToken: raw.clearSandboxToken === true,
    clearLiveToken: raw.clearLiveToken === true,
    autoPayoutEnabled: Boolean(raw.autoPayoutEnabled),
    payinEnabled: raw.payinEnabled === undefined ? true : Boolean(raw.payinEnabled),
    publicSupportPayinEnabled:
      raw.publicSupportPayinEnabled === undefined ? true : Boolean(raw.publicSupportPayinEnabled),
    allowUsdToCdf: Boolean(raw.allowUsdToCdf),
    usdToCdfRate: Math.round(rate * 100) / 100,
  };
}

function defaultView(
  activePayoutProvider: PayoutProviderChoice = 'saspay',
  activePayinProvider: PayinProviderChoice = 'maishapay',
): PawaPaySettingsView {
  return {
    activePayoutProvider,
    activePayinProvider,
    enabled: false,
    mode: 'sandbox',
    hasSandboxToken: false,
    hasLiveToken: false,
    sandboxTokenMask: '',
    liveTokenMask: '',
    autoPayoutEnabled: false,
    payinEnabled: true,
    publicSupportPayinEnabled: true,
    allowUsdToCdf: false,
    usdToCdfRate: DEFAULT_RATE,
    updatedAt: null,
    updatedBy: '',
  };
}

function parseRowToView(
  row: PawaPayRow,
  activePayoutProvider: PayoutProviderChoice,
  activePayinProvider: PayinProviderChoice,
): PawaPaySettingsView {
  const mode: PawaPayMode = row.mode === 'live' ? 'live' : 'sandbox';
  const rate = Number(row.usd_to_cdf_rate);
  return {
    activePayoutProvider,
    activePayinProvider,
    enabled: Boolean(row.enabled),
    mode,
    hasSandboxToken: Boolean(row.sandbox_api_token),
    hasLiveToken: Boolean(row.live_api_token),
    sandboxTokenMask: maskPawaPayToken(row.sandbox_api_token),
    liveTokenMask: maskPawaPayToken(row.live_api_token),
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
    if (!isMissingRelationOrColumn(err)) throw err;
    try {
      const fallback = await client.query<{ active_payout_provider: string }>(
        `SELECT active_payout_provider FROM redaction_rh.saspay_settings WHERE id = true`,
      );
      return {
        payout: normalizePayoutProvider(fallback.rows[0]?.active_payout_provider),
        payin: 'maishapay',
      };
    } catch (innerErr) {
      if (isMissingRelationOrColumn(innerErr)) return { payout: 'saspay', payin: 'maishapay' };
      throw innerErr;
    }
  }
}

export async function getActivePayinProvider(): Promise<PayinProviderChoice> {
  return withRhClient(async (client) => (await readActiveProviders(client)).payin);
}

export async function resolvePawaPaySettings(): Promise<ResolvedPawaPaySettings | null> {
  return withRhClient(async (client) => {
    const active = await readActiveProviders(client);
    let row: PawaPayRow | undefined;
    try {
      const res = await client.query<PawaPayRow>(
        `SELECT enabled, mode, sandbox_api_token, live_api_token,
                auto_payout_enabled, payin_enabled, public_support_payin_enabled,
                allow_usd_to_cdf, usd_to_cdf_rate, updated_at, updated_by
         FROM redaction_rh.pawapay_settings WHERE id = true`,
      );
      row = res.rows[0];
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return null;
      throw err;
    }

    const mode: PawaPayMode = row?.mode === 'live' ? 'live' : 'sandbox';
    const envToken = mode === 'live'
      ? process.env.PAWAPAY_LIVE_API_TOKEN?.trim() || ''
      : process.env.PAWAPAY_SANDBOX_API_TOKEN?.trim() || '';
    const dbToken = mode === 'live'
      ? (row?.live_api_token || '')
      : (row?.sandbox_api_token || '');
    const rate = Number(row?.usd_to_cdf_rate ?? DEFAULT_RATE);

    return {
      activePayoutProvider: active.payout,
      activePayinProvider: active.payin,
      enabled: Boolean(row?.enabled),
      mode,
      apiToken: dbToken || envToken,
      autoPayoutEnabled: Boolean(row?.auto_payout_enabled),
      payinEnabled: row ? Boolean(row.payin_enabled) : true,
      publicSupportPayinEnabled: row ? Boolean(row.public_support_payin_enabled) : true,
      allowUsdToCdf: Boolean(row?.allow_usd_to_cdf),
      usdToCdfRate: Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_RATE,
    };
  });
}

export async function getPawaPayCredentialsForMode(
  mode?: PawaPayMode,
): Promise<PawaPayCredentials | null> {
  return withRhClient(async (client) => {
    try {
      const res = await client.query<PawaPayRow>(
        `SELECT mode, sandbox_api_token, live_api_token FROM redaction_rh.pawapay_settings WHERE id = true`,
      );
      const row = res.rows[0];
      const resolvedMode: PawaPayMode = mode ?? (row?.mode === 'live' ? 'live' : 'sandbox');
      const apiToken = resolvedMode === 'live'
        ? (row?.live_api_token || process.env.PAWAPAY_LIVE_API_TOKEN?.trim() || '')
        : (row?.sandbox_api_token || process.env.PAWAPAY_SANDBOX_API_TOKEN?.trim() || '');
      if (!apiToken) return null;
      return { mode: resolvedMode, apiToken };
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return null;
      throw err;
    }
  });
}

export async function getPawaPaySettingsView(): Promise<PawaPaySettingsView> {
  return withRhClient(async (client) => {
    const active = await readActiveProviders(client);
    try {
      const res = await client.query<PawaPayRow>(
        `SELECT enabled, mode, sandbox_api_token, live_api_token,
                auto_payout_enabled, payin_enabled, public_support_payin_enabled,
                allow_usd_to_cdf, usd_to_cdf_rate, updated_at, updated_by
         FROM redaction_rh.pawapay_settings WHERE id = true`,
      );
      if (!res.rows[0]) return defaultView(active.payout, active.payin);
      return parseRowToView(res.rows[0], active.payout, active.payin);
    } catch (err) {
      if (isMissingRelationOrColumn(err)) return defaultView(active.payout, active.payin);
      throw err;
    }
  });
}

export async function savePawaPaySettings(
  input: PawaPaySettingsInput,
  actor: string,
): Promise<PawaPaySettingsView> {
  return withRhClient(async (client) => {
    await client.query('BEGIN');
    try {
      const curRes = await client.query<PawaPayRow>(
        `SELECT sandbox_api_token, live_api_token FROM redaction_rh.pawapay_settings WHERE id = true`,
      );
      const cur = curRes.rows[0];
      const nextSandbox = input.clearSandboxToken
        ? ''
        : (input.sandboxToken ?? cur?.sandbox_api_token ?? '');
      const nextLive = input.clearLiveToken
        ? ''
        : (input.liveToken ?? cur?.live_api_token ?? '');

      const res = await client.query<PawaPayRow>(
        `INSERT INTO redaction_rh.pawapay_settings (
           id, enabled, mode, sandbox_api_token, live_api_token,
           auto_payout_enabled, payin_enabled, public_support_payin_enabled,
           allow_usd_to_cdf, usd_to_cdf_rate, updated_at, updated_by
         ) VALUES (true, $1, $2, $3, $4, $5, $6, $7, $8, $9, now(), $10)
         ON CONFLICT (id) DO UPDATE SET
           enabled = EXCLUDED.enabled,
           mode = EXCLUDED.mode,
           sandbox_api_token = EXCLUDED.sandbox_api_token,
           live_api_token = EXCLUDED.live_api_token,
           auto_payout_enabled = EXCLUDED.auto_payout_enabled,
           payin_enabled = EXCLUDED.payin_enabled,
           public_support_payin_enabled = EXCLUDED.public_support_payin_enabled,
           allow_usd_to_cdf = EXCLUDED.allow_usd_to_cdf,
           usd_to_cdf_rate = EXCLUDED.usd_to_cdf_rate,
           updated_at = now(),
           updated_by = EXCLUDED.updated_by
         RETURNING enabled, mode, sandbox_api_token, live_api_token,
                   auto_payout_enabled, payin_enabled, public_support_payin_enabled,
                   allow_usd_to_cdf, usd_to_cdf_rate, updated_at, updated_by`,
        [
          input.enabled,
          input.mode,
          nextSandbox,
          nextLive,
          input.autoPayoutEnabled,
          input.payinEnabled,
          input.publicSupportPayinEnabled,
          input.allowUsdToCdf,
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
