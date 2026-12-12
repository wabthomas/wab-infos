import 'server-only';
import type { PoolClient } from 'pg';
import { db } from './database';
import { parseMonthlyAmount, type RhCurrency } from './money';
import {
  computeProRataQuotasCdf,
  convertCdfCapToCurrencyMinor,
  convertToCdfMinor,
  type ProRataCollaboratorInput,
  type SasPayAllocationMode,
  type SasPayMode,
} from './saspay';

export interface CollaboratorTreasuryAllocationRow {
  collaboratorId: string;
  fullName: string;
  cycleNeedCdfMinor: string;
  quotaCdfMinor: string;
  consumedCdfMinor: string;
  remainingCdfMinor: string;
}

export interface TreasuryAllocationPreview {
  allocationMode: SasPayAllocationMode;
  totalNeedCdfMinor: string;
  capCdfMinor: string | null;
  remainingGlobalCdfMinor: string | null;
  rows: CollaboratorTreasuryAllocationRow[];
}

export interface SasPaySettingsView {
  enabled: boolean;
  mode: SasPayMode;
  source: 'database' | 'environment' | 'none';
  sandboxKeySet: boolean;
  sandboxWebhookSecretSet: boolean;
  liveKeySet: boolean;
  liveWebhookSecretSet: boolean;
  autoPayoutEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  autoMaxPerWithdrawalCdf: string;
  autoMaxDailyCdf: string;
  treasuryCapCdf: string;
  allocationMode: SasPayAllocationMode;
  treasuryRemainingCdf: string | null;
  treasuryCapUpdatedAt: string | null;
  updatedAt: string | null;
}

export interface ResolvedSasPaySettings {
  enabled: boolean;
  mode: SasPayMode;
  source: 'database' | 'environment';
  secretKey: string;
  webhookSecret: string;
  sandboxSecretKey: string;
  sandboxWebhookSecret: string;
  liveSecretKey: string;
  liveWebhookSecret: string;
  autoPayoutEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  autoMaxPerWithdrawalCdfMinor: bigint | null;
  autoMaxDailyCdfMinor: bigint | null;
  treasuryCapCdfMinor: bigint | null;
  allocationMode: SasPayAllocationMode;
  treasuryCapUpdatedAt: Date | null;
}

export interface SasPaySettingsInput {
  enabled: boolean;
  mode: SasPayMode;
  sandboxSecretKey?: string;
  sandboxWebhookSecret?: string;
  liveSecretKey?: string;
  liveWebhookSecret?: string;
  autoPayoutEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  autoMaxPerWithdrawalCdfMinor: string | null;
  autoMaxDailyCdfMinor: string | null;
  treasuryCapCdfMinor: string | null;
  allocationMode: SasPayAllocationMode;
  resetTreasuryCycle?: boolean;
}

export interface CollaboratorPayoutPolicy {
  saspayEnabled: boolean;
  mode: SasPayMode;
  autoPayoutEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number | null;
  allocationMode: SasPayAllocationMode;
  treasuryRemainingCdfMinor: string | null;
  maxWithdrawableMinor: { CDF: string | null; USD: string | null };
  treasuryLimited: { CDF: boolean; USD: boolean };
}

interface StoredSasPayRow {
  enabled: boolean;
  mode: SasPayMode;
  sandbox_secret_key: string;
  sandbox_webhook_secret: string;
  live_secret_key: string;
  live_webhook_secret: string;
  auto_payout_enabled: boolean;
  allow_usd_to_cdf: boolean;
  usd_to_cdf_rate: string;
  auto_max_per_withdrawal_cdf_minor: string | null;
  auto_max_daily_cdf_minor: string | null;
  treasury_cap_cdf_minor: string | null;
  allocation_mode: string | null;
  treasury_cap_updated_at: Date | null;
  updated_at: Date | null;
}

function missingSchema(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null ? (error as { code?: string }).code : undefined;
  return code === '42P01' || code === '42703';
}

function minorToInputString(minor: string | null): string {
  if (minor === null || minor === undefined) return '';
  const value = BigInt(minor);
  const units = value / BigInt(100);
  const cents = value % BigInt(100);
  return cents === BigInt(0) ? units.toString() : `${units}.${cents.toString().padStart(2, '0')}`;
}

function parseOptionalMinor(raw: unknown, allowZero = false): string | null | undefined {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = parseMonthlyAmount(trimmed);
  if (parsed === null) return undefined;
  if (!allowZero && parsed <= BigInt(0)) return undefined;
  return parsed.toString();
}

export function validateSasPaySettings(body: unknown): SasPaySettingsInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const obj = ((body as Record<string, unknown>).settings ?? body) as Record<string, unknown>;
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const mode = obj.mode === 'live' ? 'live' : obj.mode === 'sandbox' ? 'sandbox' : null;
  if (!mode) return null;

  const rateRaw = Number(String(obj.usdToCdfRate ?? '').replace(',', '.'));
  if (!Number.isFinite(rateRaw) || rateRaw <= 0 || rateRaw > 1_000_000) return null;

  const maxPer = parseOptionalMinor(obj.autoMaxPerWithdrawalCdf, false);
  const maxDaily = parseOptionalMinor(obj.autoMaxDailyCdf, false);
  const treasuryCap = parseOptionalMinor(obj.treasuryCapCdf, true);
  if (maxPer === undefined || maxDaily === undefined || treasuryCap === undefined) return null;
  const allocationMode: SasPayAllocationMode = obj.allocationMode === 'fifo' ? 'fifo' : 'prorata';

  const keyStr = (value: unknown) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (trimmed.length > 500 || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
    return trimmed;
  };
  const sandboxSecretKey = keyStr(obj.sandboxSecretKey);
  const sandboxWebhookSecret = keyStr(obj.sandboxWebhookSecret);
  const liveSecretKey = keyStr(obj.liveSecretKey);
  const liveWebhookSecret = keyStr(obj.liveWebhookSecret);
  if (sandboxSecretKey === null || sandboxWebhookSecret === null || liveSecretKey === null || liveWebhookSecret === null) {
    return null;
  }

  return {
    enabled: obj.enabled === true,
    mode,
    ...(sandboxSecretKey ? { sandboxSecretKey } : {}),
    ...(sandboxWebhookSecret ? { sandboxWebhookSecret } : {}),
    ...(liveSecretKey ? { liveSecretKey } : {}),
    ...(liveWebhookSecret ? { liveWebhookSecret } : {}),
    autoPayoutEnabled: obj.autoPayoutEnabled === true,
    allowUsdToCdf: obj.allowUsdToCdf === true,
    usdToCdfRate: Number(rateRaw.toFixed(4)),
    autoMaxPerWithdrawalCdfMinor: maxPer,
    autoMaxDailyCdfMinor: maxDaily,
    treasuryCapCdfMinor: treasuryCap,
    allocationMode,
    resetTreasuryCycle: obj.resetTreasuryCycle === true,
  };
}

async function readRow(): Promise<StoredSasPayRow | null> {
  try {
    const result = await db().query<StoredSasPayRow>(
      `SELECT enabled,mode,sandbox_secret_key,sandbox_webhook_secret,live_secret_key,live_webhook_secret,
        auto_payout_enabled,allow_usd_to_cdf,usd_to_cdf_rate::text,
        auto_max_per_withdrawal_cdf_minor::text,auto_max_daily_cdf_minor::text,
        treasury_cap_cdf_minor::text,allocation_mode,treasury_cap_updated_at,updated_at
       FROM redaction_rh.saspay_settings WHERE id=true`
    );
    return result.rows[0] ?? null;
  } catch (error) {
    if (missingSchema(error)) return null;
    throw error;
  }
}

function fromEnvironment(): ResolvedSasPaySettings | null {
  const sandboxSecretKey = process.env.REDACTION_SASPAY_SANDBOX_SECRET_KEY?.trim() ?? '';
  const liveSecretKey = process.env.REDACTION_SASPAY_LIVE_SECRET_KEY?.trim() ?? '';
  if (!sandboxSecretKey && !liveSecretKey) return null;
  const mode: SasPayMode = process.env.REDACTION_SASPAY_MODE === 'live' ? 'live' : 'sandbox';
  const rate = Number(process.env.REDACTION_SASPAY_USD_TO_CDF_RATE ?? '2800');
  const usdToCdfRate = Number.isFinite(rate) && rate > 0 ? rate : 2800;
  const sandboxWebhookSecret = process.env.REDACTION_SASPAY_SANDBOX_WEBHOOK_SECRET?.trim() ?? '';
  const liveWebhookSecret = process.env.REDACTION_SASPAY_LIVE_WEBHOOK_SECRET?.trim() ?? '';
  return {
    enabled: process.env.REDACTION_SASPAY_ENABLED === 'true',
    mode,
    source: 'environment',
    secretKey: mode === 'live' ? liveSecretKey : sandboxSecretKey,
    webhookSecret: mode === 'live' ? liveWebhookSecret : sandboxWebhookSecret,
    sandboxSecretKey,
    sandboxWebhookSecret,
    liveSecretKey,
    liveWebhookSecret,
    autoPayoutEnabled: process.env.REDACTION_SASPAY_AUTO_PAYOUT === 'true',
    allowUsdToCdf: process.env.REDACTION_SASPAY_ALLOW_USD_TO_CDF === 'true',
    usdToCdfRate,
    autoMaxPerWithdrawalCdfMinor: null,
    autoMaxDailyCdfMinor: null,
    treasuryCapCdfMinor: null,
    allocationMode: 'prorata',
    treasuryCapUpdatedAt: null,
  };
}

export async function resolveSasPaySettings(): Promise<ResolvedSasPaySettings | null> {
  const row = await readRow();
  if (row) {
    const mode: SasPayMode = row.mode === 'live' ? 'live' : 'sandbox';
    const secretKey = mode === 'live' ? row.live_secret_key : row.sandbox_secret_key;
    const webhookSecret = mode === 'live' ? row.live_webhook_secret : row.sandbox_webhook_secret;
    return {
      enabled: row.enabled,
      mode,
      source: 'database',
      secretKey,
      webhookSecret,
      sandboxSecretKey: row.sandbox_secret_key,
      sandboxWebhookSecret: row.sandbox_webhook_secret,
      liveSecretKey: row.live_secret_key,
      liveWebhookSecret: row.live_webhook_secret,
      autoPayoutEnabled: row.auto_payout_enabled,
      allowUsdToCdf: row.allow_usd_to_cdf,
      usdToCdfRate: Number(row.usd_to_cdf_rate) > 0 ? Number(row.usd_to_cdf_rate) : 2800,
      autoMaxPerWithdrawalCdfMinor: row.auto_max_per_withdrawal_cdf_minor ? BigInt(row.auto_max_per_withdrawal_cdf_minor) : null,
      autoMaxDailyCdfMinor: row.auto_max_daily_cdf_minor ? BigInt(row.auto_max_daily_cdf_minor) : null,
      treasuryCapCdfMinor: row.treasury_cap_cdf_minor !== null ? BigInt(row.treasury_cap_cdf_minor) : null,
      allocationMode: row.allocation_mode === 'fifo' ? 'fifo' : 'prorata',
      treasuryCapUpdatedAt: row.treasury_cap_updated_at ? new Date(row.treasury_cap_updated_at) : null,
    };
  }
  return fromEnvironment();
}

/** Calcule ce qu'il reste de l'enveloppe de trésorerie depuis sa dernière définition. */
export async function computeRemainingTreasuryCdfMinor(
  client: PoolClient,
  settings: ResolvedSasPaySettings | null
): Promise<bigint | null> {
  if (!settings || settings.treasuryCapCdfMinor === null || !settings.treasuryCapUpdatedAt) return null;
  try {
    const result = await client.query<{ currency: RhCurrency; total: string }>(
      `SELECT currency, COALESCE(SUM(amount_minor), 0)::text AS total
       FROM redaction_rh.withdrawals
       WHERE created_at >= $1
         AND status IN ('pending', 'approved', 'processing', 'paid')
       GROUP BY currency`,
      [settings.treasuryCapUpdatedAt.toISOString()]
    );
    let consumedCdf = BigInt(0);
    for (const row of result.rows) {
      const amount = BigInt(row.total);
      if (row.currency === 'CDF') consumedCdf += amount;
      else if (row.currency === 'USD') {
        consumedCdf += convertToCdfMinor(amount, 'USD', settings.usdToCdfRate).cdfMinor;
      }
    }
    const remaining = settings.treasuryCapCdfMinor - consumedCdf;
    return remaining > BigInt(0) ? remaining : BigInt(0);
  } catch (error) {
    if (missingSchema(error)) return settings.treasuryCapCdfMinor;
    throw error;
  }
}

/** Charge les soldes actifs et consommations de cycle par collaborateur (en centimes CDF). */
async function loadTeamTreasuryInputs(
  client: PoolClient,
  usdToCdfRate: number,
  since: Date | null
): Promise<Array<ProRataCollaboratorInput & { fullName: string }>> {
  const balancesRes = await client.query<{
    collaborator_id: string;
    first_name: string;
    last_name: string;
    currency: RhCurrency;
    available_minor: string;
  }>(
    `SELECT c.id AS collaborator_id, c.first_name, c.last_name, o.currency,
      (
        o.amount_minor
        + COALESCE((SELECT SUM(r.amount_minor) FROM redaction_rh.remunerations r WHERE r.collaborator_id=c.id AND r.currency=o.currency AND r.status='validated' AND r.period>o.through_month), 0)
        + COALESCE((SELECT SUM(a.amount_minor) FROM redaction_rh.balance_adjustments a WHERE a.collaborator_id=c.id AND a.currency=o.currency AND a.status='validated' AND a.direction='credit'), 0)
        - COALESCE((SELECT SUM(a.amount_minor) FROM redaction_rh.balance_adjustments a WHERE a.collaborator_id=c.id AND a.currency=o.currency AND a.status='validated' AND a.direction='debit'), 0)
        - COALESCE((SELECT SUM(w.amount_minor) FROM redaction_rh.withdrawals w WHERE w.collaborator_id=c.id AND w.currency=o.currency AND w.status IN ('pending','approved','processing','paid')), 0)
      )::text AS available_minor
     FROM redaction_rh.collaborators c
     JOIN redaction_rh.opening_balances o ON o.collaborator_id=c.id
     WHERE NOT c.archived
     ORDER BY c.last_name ASC, c.first_name ASC`
  );

  const byCollab = new Map<string, { fullName: string; availableCdfMinor: bigint; consumedSinceCapCdfMinor: bigint }>();
  for (const row of balancesRes.rows) {
    const raw = BigInt(row.available_minor);
    const positive = raw > BigInt(0) ? raw : BigInt(0);
    const cdf = positive > BigInt(0) ? convertToCdfMinor(positive, row.currency, usdToCdfRate).cdfMinor : BigInt(0);
    const existing = byCollab.get(row.collaborator_id) ?? {
      fullName: `${row.first_name} ${row.last_name}`.trim(),
      availableCdfMinor: BigInt(0),
      consumedSinceCapCdfMinor: BigInt(0),
    };
    existing.availableCdfMinor += cdf;
    byCollab.set(row.collaborator_id, existing);
  }

  if (since) {
    const consumedRes = await client.query<{
      collaborator_id: string;
      first_name: string;
      last_name: string;
      currency: RhCurrency;
      consumed_minor: string;
    }>(
      `SELECT w.collaborator_id, c.first_name, c.last_name, w.currency, COALESCE(SUM(w.amount_minor), 0)::text AS consumed_minor
       FROM redaction_rh.withdrawals w
       JOIN redaction_rh.collaborators c ON c.id=w.collaborator_id
       WHERE NOT c.archived
         AND w.created_at >= $1
         AND w.status IN ('pending', 'approved', 'processing', 'paid')
       GROUP BY w.collaborator_id, c.first_name, c.last_name, w.currency`,
      [since.toISOString()]
    );
    for (const row of consumedRes.rows) {
      const amount = BigInt(row.consumed_minor);
      if (amount <= BigInt(0)) continue;
      const cdf = convertToCdfMinor(amount, row.currency, usdToCdfRate).cdfMinor;
      const existing = byCollab.get(row.collaborator_id) ?? {
        fullName: `${row.first_name} ${row.last_name}`.trim(),
        availableCdfMinor: BigInt(0),
        consumedSinceCapCdfMinor: BigInt(0),
      };
      existing.consumedSinceCapCdfMinor += cdf;
      byCollab.set(row.collaborator_id, existing);
    }
  }

  return Array.from(byCollab.entries()).map(([collaboratorId, value]) => ({
    collaboratorId,
    fullName: value.fullName,
    availableCdfMinor: value.availableCdfMinor,
    consumedSinceCapCdfMinor: value.consumedSinceCapCdfMinor,
  }));
}

/**
 * Calcule le reste global de l'enveloppe ainsi que le plafond exact retirable pour un collaborateur
 * (soit au prorata des droits dus, soit en caisse commune FIFO).
 */
export async function computeCollaboratorTreasuryState(
  client: PoolClient,
  collaboratorId: string,
  settings: ResolvedSasPaySettings | null
): Promise<{ remainingGlobalCdfMinor: bigint | null; collaboratorMaxCdfMinor: bigint | null }> {
  const remainingGlobal = await computeRemainingTreasuryCdfMinor(client, settings);
  if (remainingGlobal === null || !settings || settings.treasuryCapCdfMinor === null) {
    return { remainingGlobalCdfMinor: null, collaboratorMaxCdfMinor: null };
  }
  if (settings.allocationMode !== 'prorata') {
    return { remainingGlobalCdfMinor: remainingGlobal, collaboratorMaxCdfMinor: remainingGlobal };
  }
  try {
    const teamInputs = await loadTeamTreasuryInputs(client, settings.usdToCdfRate, settings.treasuryCapUpdatedAt);
    const quotas = computeProRataQuotasCdf(settings.treasuryCapCdfMinor, teamInputs);
    const entry = quotas.get(collaboratorId);
    const quotaRemaining = entry ? entry.remainingQuotaCdfMinor : BigInt(0);
    const capped = quotaRemaining < remainingGlobal ? quotaRemaining : remainingGlobal;
    return { remainingGlobalCdfMinor: remainingGlobal, collaboratorMaxCdfMinor: capped };
  } catch (error) {
    if (missingSchema(error)) {
      return { remainingGlobalCdfMinor: remainingGlobal, collaboratorMaxCdfMinor: remainingGlobal };
    }
    throw error;
  }
}

/** Prévisualisation pour Finance de la répartition des fonds par collaborateur. */
export async function getTreasuryAllocationPreview(
  resolved: ResolvedSasPaySettings | null
): Promise<TreasuryAllocationPreview> {
  const mode: SasPayAllocationMode = resolved?.allocationMode ?? 'prorata';
  const rate = resolved?.usdToCdfRate ?? 2800;
  const client = await db().connect();
  try {
    const [inputs, remainingGlobal] = await Promise.all([
      loadTeamTreasuryInputs(client, rate, resolved?.treasuryCapUpdatedAt ?? null).catch(() => []),
      resolved ? computeRemainingTreasuryCdfMinor(client, resolved) : Promise.resolve(null),
    ]);
    const totalNeed = inputs.reduce((acc, item) => acc + item.availableCdfMinor + item.consumedSinceCapCdfMinor, BigInt(0));
    const cap = resolved?.treasuryCapCdfMinor ?? null;
    const effectiveCap = cap ?? totalNeed;
    const quotas = computeProRataQuotasCdf(effectiveCap, inputs);

    const rows: CollaboratorTreasuryAllocationRow[] = [];
    for (const item of inputs) {
      const cycleNeed = item.availableCdfMinor + item.consumedSinceCapCdfMinor;
      if (cycleNeed <= BigInt(0)) continue;
      if (mode === 'fifo' && cap !== null) {
        const remGlobal = remainingGlobal ?? cap;
        const maxNow = item.availableCdfMinor < remGlobal ? item.availableCdfMinor : remGlobal;
        rows.push({
          collaboratorId: item.collaboratorId,
          fullName: item.fullName,
          cycleNeedCdfMinor: cycleNeed.toString(),
          quotaCdfMinor: cycleNeed.toString(),
          consumedCdfMinor: item.consumedSinceCapCdfMinor.toString(),
          remainingCdfMinor: maxNow.toString(),
        });
      } else {
        const q = quotas.get(item.collaboratorId);
        if (!q) continue;
        const rem = remainingGlobal !== null && q.remainingQuotaCdfMinor > remainingGlobal ? remainingGlobal : q.remainingQuotaCdfMinor;
        rows.push({
          collaboratorId: item.collaboratorId,
          fullName: item.fullName,
          cycleNeedCdfMinor: q.cycleNeedCdfMinor.toString(),
          quotaCdfMinor: q.quotaCdfMinor.toString(),
          consumedCdfMinor: q.consumedSinceCapCdfMinor.toString(),
          remainingCdfMinor: rem.toString(),
        });
      }
    }

    return {
      allocationMode: mode,
      totalNeedCdfMinor: totalNeed.toString(),
      capCdfMinor: cap !== null ? cap.toString() : null,
      remainingGlobalCdfMinor: remainingGlobal !== null ? remainingGlobal.toString() : null,
      rows,
    };
  } finally {
    client.release();
  }
}

export async function getSasPaySettingsView(): Promise<SasPaySettingsView> {
  const resolved = await resolveSasPaySettings();
  const row = await readRow().catch(() => null);
  let remainingCdf: string | null = null;
  if (resolved && resolved.treasuryCapCdfMinor !== null) {
    const client = await db().connect();
    try {
      const remaining = await computeRemainingTreasuryCdfMinor(client, resolved);
      remainingCdf = remaining !== null ? minorToInputString(remaining.toString()) : null;
    } finally {
      client.release();
    }
  }
  if (!resolved) {
    return {
      enabled: false,
      mode: 'sandbox',
      source: 'none',
      sandboxKeySet: false,
      sandboxWebhookSecretSet: false,
      liveKeySet: false,
      liveWebhookSecretSet: false,
      autoPayoutEnabled: false,
      allowUsdToCdf: false,
      usdToCdfRate: 2800,
      autoMaxPerWithdrawalCdf: '',
      autoMaxDailyCdf: '',
      treasuryCapCdf: '',
      allocationMode: 'prorata',
      treasuryRemainingCdf: null,
      treasuryCapUpdatedAt: null,
      updatedAt: null,
    };
  }
  return {
    enabled: resolved.enabled,
    mode: resolved.mode,
    source: resolved.source,
    sandboxKeySet: !!resolved.sandboxSecretKey,
    sandboxWebhookSecretSet: !!resolved.sandboxWebhookSecret,
    liveKeySet: !!resolved.liveSecretKey,
    liveWebhookSecretSet: !!resolved.liveWebhookSecret,
    autoPayoutEnabled: resolved.autoPayoutEnabled,
    allowUsdToCdf: resolved.allowUsdToCdf,
    usdToCdfRate: resolved.usdToCdfRate,
    autoMaxPerWithdrawalCdf: minorToInputString(resolved.autoMaxPerWithdrawalCdfMinor?.toString() ?? null),
    autoMaxDailyCdf: minorToInputString(resolved.autoMaxDailyCdfMinor?.toString() ?? null),
    treasuryCapCdf: minorToInputString(resolved.treasuryCapCdfMinor?.toString() ?? null),
    allocationMode: resolved.allocationMode,
    treasuryRemainingCdf: remainingCdf,
    treasuryCapUpdatedAt: resolved.treasuryCapUpdatedAt ? resolved.treasuryCapUpdatedAt.toISOString() : null,
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export async function saveSasPaySettings(input: SasPaySettingsInput, actor: string): Promise<SasPaySettingsView> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query<{
      sandbox_secret_key: string;
      sandbox_webhook_secret: string;
      live_secret_key: string;
      live_webhook_secret: string;
      treasury_cap_cdf_minor: string | null;
      allocation_mode: string | null;
      treasury_cap_updated_at: Date | null;
    }>(
      `SELECT sandbox_secret_key,sandbox_webhook_secret,live_secret_key,live_webhook_secret,
        treasury_cap_cdf_minor::text,allocation_mode,treasury_cap_updated_at
       FROM redaction_rh.saspay_settings WHERE id=true FOR UPDATE`
    );
    const cur = existing.rows[0];
    const sandboxKey = input.sandboxSecretKey || cur?.sandbox_secret_key || '';
    const sandboxWebhook = input.sandboxWebhookSecret || cur?.sandbox_webhook_secret || '';
    const liveKey = input.liveSecretKey || cur?.live_secret_key || '';
    const liveWebhook = input.liveWebhookSecret || cur?.live_webhook_secret || '';
    const capChanged = (cur?.treasury_cap_cdf_minor ?? null) !== input.treasuryCapCdfMinor;
    const modeChanged = (cur?.allocation_mode ?? 'prorata') !== input.allocationMode;
    const capUpdatedAt =
      input.treasuryCapCdfMinor === null
        ? null
        : capChanged || modeChanged || input.resetTreasuryCycle || !cur?.treasury_cap_updated_at
          ? new Date()
          : cur.treasury_cap_updated_at;

    await client.query(
      `INSERT INTO redaction_rh.saspay_settings (
        id,enabled,mode,sandbox_secret_key,sandbox_webhook_secret,live_secret_key,live_webhook_secret,
        auto_payout_enabled,allow_usd_to_cdf,usd_to_cdf_rate,auto_max_per_withdrawal_cdf_minor,
        auto_max_daily_cdf_minor,treasury_cap_cdf_minor,allocation_mode,treasury_cap_updated_at,updated_at,updated_by
      ) VALUES (true,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now(),$15)
      ON CONFLICT (id) DO UPDATE SET
        enabled=EXCLUDED.enabled, mode=EXCLUDED.mode,
        sandbox_secret_key=EXCLUDED.sandbox_secret_key, sandbox_webhook_secret=EXCLUDED.sandbox_webhook_secret,
        live_secret_key=EXCLUDED.live_secret_key, live_webhook_secret=EXCLUDED.live_webhook_secret,
        auto_payout_enabled=EXCLUDED.auto_payout_enabled, allow_usd_to_cdf=EXCLUDED.allow_usd_to_cdf,
        usd_to_cdf_rate=EXCLUDED.usd_to_cdf_rate,
        auto_max_per_withdrawal_cdf_minor=EXCLUDED.auto_max_per_withdrawal_cdf_minor,
        auto_max_daily_cdf_minor=EXCLUDED.auto_max_daily_cdf_minor,
        treasury_cap_cdf_minor=EXCLUDED.treasury_cap_cdf_minor,
        allocation_mode=EXCLUDED.allocation_mode,
        treasury_cap_updated_at=EXCLUDED.treasury_cap_updated_at,
        updated_at=now(), updated_by=EXCLUDED.updated_by`,
      [
        input.enabled,
        input.mode,
        sandboxKey,
        sandboxWebhook,
        liveKey,
        liveWebhook,
        input.autoPayoutEnabled,
        input.allowUsdToCdf,
        input.usdToCdfRate,
        input.autoMaxPerWithdrawalCdfMinor,
        input.autoMaxDailyCdfMinor,
        input.treasuryCapCdfMinor,
        input.allocationMode,
        capUpdatedAt,
        actor,
      ]
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id)
       SELECT $1::varchar,$2::varchar,l.collaborator_id FROM redaction_rh.account_links l WHERE lower(l.account_email)=lower($3::varchar) LIMIT 1`,
      [actor, 'saspay_settings_update', actor]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return getSasPaySettingsView();
}

export function buildCollaboratorPayoutPolicy(
  balances: Array<{ currency: RhCurrency; available: string | null }>,
  settings: ResolvedSasPaySettings | null,
  treasuryCapForCollaboratorCdfMinor: bigint | null
): CollaboratorPayoutPolicy {
  const maxFor = (currency: RhCurrency): { max: string | null; limited: boolean } => {
    const rawAvail = balances.find((item) => item.currency === currency)?.available ?? null;
    if (rawAvail === null) return { max: null, limited: false };
    const avail = BigInt(rawAvail);
    if (treasuryCapForCollaboratorCdfMinor === null || !settings) return { max: avail.toString(), limited: false };
    const capInCurrency = convertCdfCapToCurrencyMinor(treasuryCapForCollaboratorCdfMinor, currency, settings.usdToCdfRate);
    if (capInCurrency === null) return { max: avail.toString(), limited: false };
    if (capInCurrency < avail) return { max: capInCurrency.toString(), limited: true };
    return { max: avail.toString(), limited: false };
  };
  const cdf = maxFor('CDF');
  const usd = maxFor('USD');
  return {
    saspayEnabled: settings?.enabled ?? false,
    mode: settings?.mode ?? 'sandbox',
    autoPayoutEnabled: (settings?.enabled && settings?.autoPayoutEnabled) ?? false,
    allowUsdToCdf: settings?.allowUsdToCdf ?? false,
    usdToCdfRate: settings?.usdToCdfRate ?? null,
    allocationMode: settings?.allocationMode ?? 'prorata',
    treasuryRemainingCdfMinor: treasuryCapForCollaboratorCdfMinor !== null ? treasuryCapForCollaboratorCdfMinor.toString() : null,
    maxWithdrawableMinor: { CDF: cdf.max, USD: usd.max },
    treasuryLimited: { CDF: cdf.limited, USD: usd.limited },
  };
}
