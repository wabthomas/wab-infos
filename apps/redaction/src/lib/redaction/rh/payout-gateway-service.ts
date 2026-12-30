import 'server-only';
import { db } from './database';
import type { RhCurrency } from './money';
import {
  buildCollaboratorPayoutPolicy,
  type CollaboratorPayoutPolicy,
} from './saspay-settings';
import {
  adminPayViaSasPay,
  attemptAutoSasPayPayout,
  syncCollaboratorProcessingWithdrawals as syncSasPayBatch,
  syncSasPayPayout,
  type SasPayActionResult,
} from './saspay-payout-service';
import {
  adminPayViaMaishaPay,
  attemptAutoMaishaPayPayout,
  syncMaishaPayProcessingWithdrawals,
  syncMaishaPayWithdrawal,
} from './maishapay-payout-service';
import {
  adminPayViaPawaPay,
  attemptAutoPawaPayPayout,
  syncPawaPayProcessingWithdrawals,
  syncPawaPayWithdrawal,
} from './pawapay-payout-service';
import {
  adminPayViaCryptomus,
  attemptAutoCryptomusPayout,
  syncCryptomusProcessingWithdrawals,
  syncCryptomusWithdrawal,
} from './cryptomus-payout-service';
import {
  adminPayViaKotaniPay,
  attemptAutoKotaniPayPayout,
  syncKotaniPayProcessingWithdrawals,
  syncKotaniPayWithdrawal,
} from './kotanipay-payout-service';
import {
  resolveUnifiedPayoutGateway,
  type PaymentGatewayProvider,
} from './maishapay-settings';

export interface UnifiedCollaboratorPayoutPolicy extends CollaboratorPayoutPolicy {
  provider: PaymentGatewayProvider;
  enabled: boolean;
  supportsUsdNative: boolean;
}

export async function attemptAutoPayout(withdrawalId: string): Promise<SasPayActionResult> {
  const gateway = await resolveUnifiedPayoutGateway();
  if (gateway.provider === 'kotanipay') {
    return attemptAutoKotaniPayPayout(withdrawalId);
  }
  if (gateway.provider === 'cryptomus') {
    return attemptAutoCryptomusPayout(withdrawalId);
  }
  if (gateway.provider === 'pawapay') {
    return attemptAutoPawaPayPayout(withdrawalId);
  }
  if (gateway.provider === 'maishapay') {
    return attemptAutoMaishaPayPayout(withdrawalId);
  }
  return attemptAutoSasPayPayout(withdrawalId);
}

export async function adminPayViaActiveGateway(
  withdrawalId: string,
  expectedVersion: number,
  actorEmail: string,
  partialMinor?: string | null,
  note = '',
  payoutMethodId: string | null = null,
  overrideProvider?: PaymentGatewayProvider,
): Promise<SasPayActionResult> {
  const gateway = await resolveUnifiedPayoutGateway();
  const provider = overrideProvider ?? gateway.provider;
  if (provider === 'kotanipay') {
    return adminPayViaKotaniPay(withdrawalId, expectedVersion, actorEmail, partialMinor, note, payoutMethodId);
  }
  if (provider === 'cryptomus') {
    return adminPayViaCryptomus(withdrawalId, expectedVersion, actorEmail, partialMinor, note, payoutMethodId);
  }
  if (provider === 'pawapay') {
    return adminPayViaPawaPay(withdrawalId, expectedVersion, actorEmail, partialMinor, note, payoutMethodId);
  }
  if (provider === 'maishapay') {
    return adminPayViaMaishaPay(withdrawalId, expectedVersion, actorEmail, partialMinor, note, payoutMethodId);
  }
  return adminPayViaSasPay(withdrawalId, expectedVersion, actorEmail, partialMinor, note, payoutMethodId);
}

export async function syncWithdrawalPayoutStatus(
  withdrawalId: string,
  actorEmail: string,
): Promise<SasPayActionResult> {
  const client = await db().connect();
  let provider: string | null = null;
  try {
    const res = await client.query<{ payout_provider: string | null }>(
      `SELECT payout_provider FROM redaction_rh.withdrawals WHERE id = $1`,
      [withdrawalId],
    );
    provider = res.rows[0]?.payout_provider ?? null;
  } finally {
    client.release();
  }

  if (provider === 'kotanipay') {
    return syncKotaniPayWithdrawal(withdrawalId, actorEmail);
  }
  if (provider === 'cryptomus') {
    return syncCryptomusWithdrawal(withdrawalId, actorEmail);
  }
  if (provider === 'pawapay') {
    return syncPawaPayWithdrawal(withdrawalId, actorEmail);
  }
  if (provider === 'maishapay') {
    return syncMaishaPayWithdrawal(withdrawalId, actorEmail);
  }
  return syncSasPayPayout(withdrawalId, actorEmail);
}

export async function syncAllProcessingWithdrawals(withdrawalIds: string[]): Promise<boolean> {
  if (!withdrawalIds.length) return false;
  const client = await db().connect();
  const kpIds: string[] = [];
  const cmIds: string[] = [];
  const ppIds: string[] = [];
  const mpIds: string[] = [];
  const sasIds: string[] = [];
  try {
    const res = await client.query<{ id: string; payout_provider: string | null }>(
      `SELECT id, payout_provider FROM redaction_rh.withdrawals WHERE id = ANY($1::uuid[]) AND status = 'processing'`,
      [withdrawalIds],
    );
    for (const row of res.rows) {
      if (row.payout_provider === 'kotanipay') kpIds.push(row.id);
      else if (row.payout_provider === 'cryptomus') cmIds.push(row.id);
      else if (row.payout_provider === 'pawapay') ppIds.push(row.id);
      else if (row.payout_provider === 'maishapay') mpIds.push(row.id);
      else sasIds.push(row.id);
    }
  } finally {
    client.release();
  }

  const [kpChanged, cmChanged, ppChanged, mpChanged, sasChanged] = await Promise.all([
    syncKotaniPayProcessingWithdrawals(kpIds),
    syncCryptomusProcessingWithdrawals(cmIds),
    syncPawaPayProcessingWithdrawals(ppIds),
    syncMaishaPayProcessingWithdrawals(mpIds),
    syncSasPayBatch(sasIds),
  ]);
  return kpChanged || cmChanged || ppChanged || mpChanged || sasChanged;
}

export async function buildUnifiedCollaboratorPayoutPolicy(
  balances: Array<{ currency: RhCurrency; available: string | null }>,
  collaboratorCapCdf: bigint | null = null,
): Promise<UnifiedCollaboratorPayoutPolicy> {
  const gateway = await resolveUnifiedPayoutGateway();
  const basePolicy = buildCollaboratorPayoutPolicy(
    balances,
    gateway.saspay,
    collaboratorCapCdf,
  );

  if (
    gateway.provider === 'pawapay' ||
    gateway.provider === 'maishapay' ||
    gateway.provider === 'cryptomus' ||
    gateway.provider === 'kotanipay'
  ) {
    return {
      ...basePolicy,
      provider: gateway.provider,
      enabled: gateway.enabled,
      saspayEnabled: gateway.enabled,
      mode: gateway.mode,
      autoPayoutEnabled: gateway.autoPayoutEnabled,
      allowUsdToCdf: gateway.allowUsdToCdf,
      usdToCdfRate: gateway.usdToCdfRate,
      supportsUsdNative: true,
    };
  }

  return {
    ...basePolicy,
    provider: 'saspay',
    enabled: gateway.enabled,
    supportsUsdNative: false,
  };
}
