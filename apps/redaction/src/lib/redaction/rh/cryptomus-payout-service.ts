import 'server-only';
import type { PoolClient } from 'pg';
import { db } from './database';
import type { RhCurrency } from './money';
import { maskAccount, providerLabel } from './payouts';
import { mayReviewWithdrawal } from './withdrawals';
import {
  computeCollaboratorTreasuryState,
  resolveSasPaySettings,
  type ResolvedSasPaySettings,
} from './saspay-settings';
import { convertToCdfMinor } from './saspay';
import {
  checkCryptomusPayout,
  createCryptomusPayout,
  cryptomusCallbackBaseUrl,
  cryptomusCurrencyAndNetworkForProvider,
  formatUsdDecimalFromMinor,
  validateCryptoAddress,
  verifyCryptomusWebhookSignature,
} from './cryptomus';
import { resolveCryptomusSettings, type ResolvedCryptomusSettings } from './cryptomus-settings';
import { settleGatewayWithdrawal } from './withdrawal-settlement';
import type { SasPayActionResult } from './saspay-payout-service';

function buildOrderId(withdrawalId: string): string {
  return `WAB-CM-OUT-${withdrawalId.replace(/[^0-9A-Za-z]/g, '').slice(0, 20)}`;
}

async function resolveDisbursementUsd(
  amountMinor: bigint,
  currency: RhCurrency,
  settings: ResolvedCryptomusSettings,
): Promise<{
  ok: true;
  usdAmountDecimal: string;
  disbursedUsdMinor: bigint;
  fxRateUsed: number | null;
  cdfEquivalentMinor: bigint;
} | { ok: false; message: string }> {
  const usdDecimalStr = formatUsdDecimalFromMinor(amountMinor, currency, settings.usdToCdfRate);
  const usdNum = Number(usdDecimalStr);
  if (!Number.isFinite(usdNum) || usdNum < 1) {
    return {
      ok: false,
      message: 'Montant minimum Cryptomus : 1,00 USD (ou équivalent CDF).',
    };
  }
  const disbursedUsdMinor = BigInt(Math.round(usdNum * 100));
  const cdfEquivalentMinor = currency === 'CDF'
    ? amountMinor
    : convertToCdfMinor(disbursedUsdMinor, 'USD', settings.usdToCdfRate).cdfMinor;

  return {
    ok: true,
    usdAmountDecimal: usdDecimalStr,
    disbursedUsdMinor,
    fxRateUsed: currency === 'CDF' ? settings.usdToCdfRate : null,
    cdfEquivalentMinor,
  };
}

async function checkLimits(
  client: PoolClient,
  cdfEquivalentMinor: bigint,
  saspaySettings: ResolvedSasPaySettings | null,
): Promise<string | null> {
  if (!saspaySettings) return null;
  if (
    saspaySettings.autoMaxPerWithdrawalCdfMinor !== null
    && cdfEquivalentMinor > saspaySettings.autoMaxPerWithdrawalCdfMinor
  ) {
    return 'Montant supérieur au plafond unitaire configuré pour les retraits automatiques.';
  }
  if (saspaySettings.autoMaxDailyCdfMinor !== null) {
    const dailyRes = await client.query<{ total: string | null }>(
      `SELECT COALESCE(SUM(
         CASE
           WHEN COALESCE(disbursed_currency, currency) = 'CDF' THEN COALESCE(disbursed_amount_minor, amount_minor)
           ELSE ROUND(COALESCE(disbursed_amount_minor, amount_minor) * $1::numeric)
         END
       ), 0)::text AS total
       FROM redaction_rh.withdrawals
       WHERE auto_disbursed = true
         AND status IN ('processing', 'paid')
         AND created_at >= date_trunc('day', now() AT TIME ZONE 'Africa/Kinshasa') AT TIME ZONE 'Africa/Kinshasa'`,
      [saspaySettings.usdToCdfRate],
    );
    const usedToday = BigInt(dailyRes.rows[0]?.total ?? '0');
    if (usedToday + cdfEquivalentMinor > saspaySettings.autoMaxDailyCdfMinor) {
      return 'Plafond journalier de décaissement automatique atteint.';
    }
  }
  return null;
}

export async function attemptAutoCryptomusPayout(withdrawalId: string): Promise<SasPayActionResult> {
  const [cmSettings, saspaySettings] = await Promise.all([
    resolveCryptomusSettings(),
    resolveSasPaySettings().catch(() => null),
  ]);
  if (
    !cmSettings
    || !cmSettings.enabled
    || !cmSettings.autoPayoutEnabled
    || !cmSettings.merchantUuid
    || !cmSettings.payoutApiKey
  ) {
    return { ok: false, status: 'skipped', message: 'Paiement automatique Cryptomus désactivé.' };
  }

  let prepared: {
    withdrawalId: string;
    orderId: string;
    usdAmountDecimal: string;
    cryptoCurrency: string;
    cryptoNetwork: string;
    address: string;
    providerSlug: string;
  } | null = null;

  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const wRes = await client.query<{
      id: string;
      collaborator_id: string;
      currency: RhCurrency;
      amount_minor: string;
      method: string;
      status: string;
      version: number;
      payout_method_id: string | null;
    }>(
      `SELECT id, collaborator_id, currency, amount_minor::text, method, status, version, payout_method_id
       FROM redaction_rh.withdrawals
       WHERE id = $1
       FOR UPDATE`,
      [withdrawalId],
    );
    const w = wRes.rows[0];
    if (!w || w.status !== 'pending' || w.method !== 'crypto' || !w.payout_method_id) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Retrait non éligible au paiement crypto automatique.' };
    }

    const pmRes = await client.query<{ kind: string; provider: string; account_number: string }>(
      `SELECT kind, provider, account_number
       FROM redaction_rh.payout_methods
       WHERE id = $1 AND collaborator_id = $2`,
      [w.payout_method_id, w.collaborator_id],
    );
    const pm = pmRes.rows[0];
    if (!pm || pm.kind !== 'crypto' || !validateCryptoAddress(pm.provider, pm.account_number)) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Adresse wallet crypto invalide ou absente.' };
    }

    const resolvedAmount = await resolveDisbursementUsd(BigInt(w.amount_minor), w.currency, cmSettings);
    if (!resolvedAmount.ok) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: resolvedAmount.message };
    }

    const limitErr = await checkLimits(client, resolvedAmount.cdfEquivalentMinor, saspaySettings);
    if (limitErr) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: limitErr };
    }

    if (saspaySettings && saspaySettings.treasuryCapCdfMinor !== null) {
      const treasury = await computeCollaboratorTreasuryState(client, w.collaborator_id, saspaySettings);
      if (treasury.collaboratorMaxCdfMinor !== null && resolvedAmount.cdfEquivalentMinor > treasury.collaboratorMaxCdfMinor) {
        await client.query('ROLLBACK');
        return { ok: false, status: 'skipped', message: 'Enveloppe disponible insuffisante pour ce retrait.' };
      }
    }

    const pair = cryptomusCurrencyAndNetworkForProvider(
      pm.provider,
      cmSettings.defaultPayoutCurrency,
      cmSettings.defaultPayoutNetwork,
    );
    const orderId = buildOrderId(w.id);
    const nextVersion = w.version + 1;

    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET status = 'processing',
           payout_provider = 'cryptomus',
           provider_payout_id = $2,
           provider_status = 'PROCESS',
           provider_error = NULL,
           disbursed_currency = 'USD',
           disbursed_amount_minor = $3,
           fx_rate_used = $4,
           auto_disbursed = true,
           version = $5,
           updated_at = now()
       WHERE id = $1`,
      [
        w.id,
        orderId,
        resolvedAmount.disbursedUsdMinor.toString(),
        resolvedAmount.fxRateUsed,
        nextVersion,
      ],
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
       VALUES ($1, $2, $3, $4)`,
      ['system@cryptomus', 'withdrawal_cm_auto_init', w.collaborator_id, w.id],
    );
    await client.query('COMMIT');

    prepared = {
      withdrawalId: w.id,
      orderId,
      usdAmountDecimal: resolvedAmount.usdAmountDecimal,
      cryptoCurrency: pair.currency,
      cryptoNetwork: pair.network,
      address: pm.account_number.trim(),
      providerSlug: pm.provider,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const callbackUrl = `${cryptomusCallbackBaseUrl()}/api/redaction/rh/retraits/webhook/cryptomus`;
  const apiRes = await createCryptomusPayout(
    { merchantUuid: cmSettings.merchantUuid, payoutApiKey: cmSettings.payoutApiKey },
    {
      orderId: prepared.orderId,
      amountDecimal: prepared.usdAmountDecimal,
      currency: prepared.cryptoCurrency,
      network: prepared.cryptoNetwork,
      address: prepared.address,
      isSubtract: cmSettings.payoutIsSubtract,
      callbackUrl,
    },
  );

  const settleClient = await db().connect();
  try {
    await settleClient.query('BEGIN');
    if (apiRes.normalizedStatus === 'paid') {
      await settleGatewayWithdrawal(settleClient, prepared.withdrawalId, 'paid', {
        provider: 'cryptomus',
        actorEmail: 'system@cryptomus',
        providerPayoutId: apiRes.uuid || prepared.orderId,
        providerStatus: apiRes.rawStatus,
        decidedNote: `Paiement Crypto exécuté (${providerLabel('crypto', prepared.providerSlug)} ${maskAccount(prepared.address)})`,
      });
      await settleClient.query('COMMIT');
      return { ok: true, status: 'paid', message: 'Retrait crypto payé automatiquement via Cryptomus.' };
    }
    if (apiRes.normalizedStatus === 'failed') {
      await settleGatewayWithdrawal(settleClient, prepared.withdrawalId, 'failed', {
        provider: 'cryptomus',
        actorEmail: 'system@cryptomus',
        providerPayoutId: apiRes.uuid || prepared.orderId,
        providerStatus: apiRes.rawStatus,
        providerError: apiRes.message,
        reopenPending: true,
      });
      await settleClient.query('COMMIT');
      return { ok: false, status: 'pending', message: apiRes.message };
    }

    await settleClient.query(
      `UPDATE redaction_rh.withdrawals
       SET provider_payout_id = COALESCE($2::varchar, provider_payout_id),
           provider_status = $3,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [prepared.withdrawalId, apiRes.uuid, apiRes.rawStatus],
    );
    await settleClient.query('COMMIT');
    return { ok: true, status: 'processing', message: 'Transfert Cryptomus en cours de traitement.' };
  } catch (err) {
    await settleClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    settleClient.release();
  }
}

export async function adminPayViaCryptomus(
  withdrawalId: string,
  expectedVersion: number,
  actorEmail: string,
  partialAmountMinorStr?: string | null,
  note = '',
  overridePayoutMethodId?: string | null,
): Promise<SasPayActionResult> {
  const approvedAmountMinor = partialAmountMinorStr ? BigInt(partialAmountMinorStr) : null;
  const cmSettings = await resolveCryptomusSettings();
  if (!cmSettings || !cmSettings.enabled || !cmSettings.merchantUuid || !cmSettings.payoutApiKey) {
    return { ok: false, status: 'error', message: 'Cryptomus n’est pas activé ou configuré dans Paramètres RH.' };
  }

  let prepared: {
    withdrawalId: string;
    orderId: string;
    usdAmountDecimal: string;
    cryptoCurrency: string;
    cryptoNetwork: string;
    address: string;
    providerSlug: string;
  } | null = null;

  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const wRes = await client.query<{
      id: string;
      collaborator_id: string;
      requester_email: string;
      currency: RhCurrency;
      amount_minor: string;
      method: string;
      status: string;
      version: number;
      payout_method_id: string | null;
    }>(
      `SELECT id, collaborator_id, requester_email, currency, amount_minor::text, method, status, version, payout_method_id
       FROM redaction_rh.withdrawals
       WHERE id = $1
       FOR UPDATE`,
      [withdrawalId],
    );
    const w = wRes.rows[0];
    if (!w) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Retrait introuvable.' };
    }
    if (w.version !== expectedVersion) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Ce retrait vient d’être modifié, rechargez la liste.' };
    }
    if (!mayReviewWithdrawal(w.status as Parameters<typeof mayReviewWithdrawal>[0], actorEmail, w.requester_email)) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Ce retrait ne peut pas être traité (déjà finalisé ou auto-validation interdite).' };
    }
    if (w.method !== 'crypto') {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Cryptomus s’applique uniquement aux retraits en portefeuille Crypto.' };
    }

    const effectiveMethodId = overridePayoutMethodId || w.payout_method_id;
    let pm: { kind: string; provider: string; account_number: string } | undefined;
    if (effectiveMethodId) {
      const pmRes = await client.query<{ kind: string; provider: string; account_number: string }>(
        `SELECT kind, provider, account_number FROM redaction_rh.payout_methods WHERE id = $1 AND collaborator_id = $2`,
        [effectiveMethodId, w.collaborator_id],
      );
      pm = pmRes.rows[0];
    } else {
      const fallbackRes = await client.query<{ kind: string; provider: string; account_number: string }>(
        `SELECT kind, provider, account_number
         FROM redaction_rh.payout_methods
         WHERE collaborator_id = $1 AND kind = 'crypto' AND active = true
         ORDER BY is_default DESC, updated_at DESC
         LIMIT 1`,
        [w.collaborator_id],
      );
      pm = fallbackRes.rows[0];
    }

    if (!pm || pm.kind !== 'crypto' || !validateCryptoAddress(pm.provider, pm.account_number)) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        status: 'error',
        message: 'Aucun portefeuille Crypto actif ou adresse wallet invalide pour ce collaborateur.',
      };
    }

    const currentAmountMinor = BigInt(w.amount_minor);
    const targetAmountMinor = approvedAmountMinor && approvedAmountMinor > BigInt(0) && approvedAmountMinor <= currentAmountMinor
      ? approvedAmountMinor
      : currentAmountMinor;

    const resolvedAmount = await resolveDisbursementUsd(targetAmountMinor, w.currency, cmSettings);
    if (!resolvedAmount.ok) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: resolvedAmount.message };
    }

    const pair = cryptomusCurrencyAndNetworkForProvider(
      pm.provider,
      cmSettings.defaultPayoutCurrency,
      cmSettings.defaultPayoutNetwork,
    );
    const orderId = buildOrderId(w.id);
    const nextVersion = w.version + 1;

    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET requested_amount_minor = COALESCE(requested_amount_minor, amount_minor),
           amount_minor = $2,
           payout_method_id = COALESCE($9::uuid, payout_method_id),
           status = 'processing',
           payout_provider = 'cryptomus',
           provider_payout_id = $3::varchar,
           provider_status = 'PROCESS',
           provider_error = NULL,
           disbursed_currency = 'USD',
           disbursed_amount_minor = $4::bigint,
           fx_rate_used = $5::numeric,
           decision_note = COALESCE(NULLIF($6::text, ''), decision_note),
           version = $7,
           updated_at = now()
       WHERE id = $1`,
      [
        w.id,
        targetAmountMinor.toString(),
        orderId,
        resolvedAmount.disbursedUsdMinor.toString(),
        resolvedAmount.fxRateUsed,
        note.trim().slice(0, 480),
        nextVersion,
        overridePayoutMethodId ?? null,
      ],
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
       VALUES ($1, $2, $3, $4)`,
      [actorEmail, 'withdrawal_cm_init', w.collaborator_id, w.id],
    );
    await client.query('COMMIT');

    prepared = {
      withdrawalId: w.id,
      orderId,
      usdAmountDecimal: resolvedAmount.usdAmountDecimal,
      cryptoCurrency: pair.currency,
      cryptoNetwork: pair.network,
      address: pm.account_number.trim(),
      providerSlug: pm.provider,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const callbackUrl = `${cryptomusCallbackBaseUrl()}/api/redaction/rh/retraits/webhook/cryptomus`;
  const apiRes = await createCryptomusPayout(
    { merchantUuid: cmSettings.merchantUuid, payoutApiKey: cmSettings.payoutApiKey },
    {
      orderId: prepared.orderId,
      amountDecimal: prepared.usdAmountDecimal,
      currency: prepared.cryptoCurrency,
      network: prepared.cryptoNetwork,
      address: prepared.address,
      isSubtract: cmSettings.payoutIsSubtract,
      callbackUrl,
    },
  );

  const settleClient = await db().connect();
  try {
    await settleClient.query('BEGIN');
    if (apiRes.normalizedStatus === 'paid') {
      await settleGatewayWithdrawal(settleClient, prepared.withdrawalId, 'paid', {
        provider: 'cryptomus',
        actorEmail,
        providerPayoutId: apiRes.uuid || prepared.orderId,
        providerStatus: apiRes.rawStatus,
        decidedNote: note || `Paiement Crypto exécuté (${providerLabel('crypto', prepared.providerSlug)} ${maskAccount(prepared.address)})`,
      });
      await settleClient.query('COMMIT');
      return { ok: true, status: 'paid', message: 'Retrait crypto exécuté et confirmé par Cryptomus.' };
    }
    if (apiRes.normalizedStatus === 'failed') {
      await settleGatewayWithdrawal(settleClient, prepared.withdrawalId, 'failed', {
        provider: 'cryptomus',
        actorEmail,
        providerPayoutId: apiRes.uuid || prepared.orderId,
        providerStatus: apiRes.rawStatus,
        providerError: apiRes.message,
        reopenPending: true,
      });
      await settleClient.query('COMMIT');
      return { ok: false, status: 'error', message: `Cryptomus : ${apiRes.message}` };
    }

    await settleClient.query(
      `UPDATE redaction_rh.withdrawals
       SET provider_payout_id = COALESCE($2::varchar, provider_payout_id),
           provider_status = $3,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [prepared.withdrawalId, apiRes.uuid, apiRes.rawStatus],
    );
    await settleClient.query('COMMIT');
    return { ok: true, status: 'processing', message: 'Transfert crypto envoyé à Cryptomus (confirmation blockchain en cours).' };
  } catch (err) {
    await settleClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    settleClient.release();
  }
}

export async function syncCryptomusWithdrawal(
  withdrawalId: string,
  actorEmail = 'system@cryptomus',
): Promise<SasPayActionResult> {
  const client = await db().connect();
  try {
    const res = await client.query<{
      id: string;
      status: string;
      provider_payout_id: string | null;
    }>(
      `SELECT id, status, provider_payout_id
       FROM redaction_rh.withdrawals
       WHERE id = $1`,
      [withdrawalId],
    );
    const row = res.rows[0];
    if (!row) return { ok: false, status: 'error', message: 'Retrait introuvable.' };
    if (row.status !== 'processing') {
      return {
        ok: true,
        status: row.status === 'paid' ? 'paid' : row.status === 'approved' ? 'approved' : 'pending',
        message: 'Déjà finalisé.',
      };
    }

    const cmSettings = await resolveCryptomusSettings();
    if (!cmSettings?.merchantUuid || !cmSettings?.payoutApiKey) {
      return { ok: false, status: 'processing', message: 'Clés Cryptomus Payout non configurées.' };
    }

    const orderId = buildOrderId(row.id);
    const check = await checkCryptomusPayout(
      { merchantUuid: cmSettings.merchantUuid, payoutApiKey: cmSettings.payoutApiKey },
      row.provider_payout_id && row.provider_payout_id !== orderId
        ? { uuid: row.provider_payout_id }
        : { orderId },
    );
    if (check.normalizedStatus === 'pending') {
      return { ok: true, status: 'processing', message: 'Toujours en cours chez Cryptomus.' };
    }

    await client.query('BEGIN');
    const settled = await settleGatewayWithdrawal(
      client,
      row.id,
      check.normalizedStatus === 'paid' ? 'paid' : 'failed',
      {
        provider: 'cryptomus',
        actorEmail,
        providerPayoutId: check.uuid || row.provider_payout_id || orderId,
        providerStatus: check.rawStatus,
        providerError: check.normalizedStatus === 'failed' ? check.message : null,
        reopenPending: check.normalizedStatus === 'failed',
      },
    );
    await client.query('COMMIT');
    return {
      ok: true,
      status: settled.status === 'paid' ? 'paid' : 'pending',
      message: settled.status === 'paid' ? 'Retrait crypto confirmé payé par Cryptomus.' : `Échec Cryptomus : ${check.message}`,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function processCryptomusPayoutWebhook(
  body: unknown,
): Promise<{ status: number; ok: boolean; handled: boolean }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 400, ok: false, handled: false };
  }
  const payload = body as Record<string, unknown>;
  const cmSettings = await resolveCryptomusSettings();
  if (!cmSettings || !cmSettings.payoutApiKey) {
    return { status: 503, ok: false, handled: false };
  }

  if (!verifyCryptomusWebhookSignature(payload, cmSettings.payoutApiKey)) {
    return { status: 403, ok: false, handled: false };
  }

  const orderId = payload.order_id ? String(payload.order_id).trim() : '';
  const uuid = payload.uuid ? String(payload.uuid).trim() : '';
  if (!orderId && !uuid) {
    return { status: 200, ok: true, handled: false };
  }

  const client = await db().connect();
  try {
    const res = await client.query<{ id: string; status: string }>(
      `SELECT id, status
       FROM redaction_rh.withdrawals
       WHERE payout_provider = 'cryptomus'
         AND (($1 <> '' AND provider_payout_id = $1) OR ($2 <> '' AND provider_payout_id = $2))
       LIMIT 1`,
      [uuid, orderId],
    );
    let row = res.rows[0];
    if (!row && orderId.startsWith('WAB-CM-OUT-')) {
      const hexPrefix = orderId.slice('WAB-CM-OUT-'.length).toLowerCase();
      if (/^[a-f0-9]{12,20}$/.test(hexPrefix)) {
        const byPrefix = await client.query<{ id: string; status: string }>(
          `SELECT id, status FROM redaction_rh.withdrawals
           WHERE payout_provider = 'cryptomus' AND replace(id::text, '-', '') LIKE $1
           LIMIT 1`,
          [`${hexPrefix}%`],
        );
        row = byPrefix.rows[0];
      }
    }

    if (!row) return { status: 200, ok: true, handled: false };
    if (row.status === 'paid' || row.status === 'rejected' || row.status === 'cancelled') {
      return { status: 200, ok: true, handled: true };
    }

    const rawStatus = payload.status ? String(payload.status) : 'process';
    const check = await checkCryptomusPayout(
      { merchantUuid: cmSettings.merchantUuid, payoutApiKey: cmSettings.payoutApiKey },
      uuid ? { uuid } : { orderId },
    );
    const outcome = check.ok ? check.normalizedStatus : (rawStatus.toLowerCase() === 'paid' ? 'paid' : ['fail', 'cancel', 'system_fail'].includes(rawStatus.toLowerCase()) ? 'failed' : 'pending');
    if (outcome === 'pending') {
      return { status: 200, ok: true, handled: false };
    }

    await client.query('BEGIN');
    await settleGatewayWithdrawal(
      client,
      row.id,
      outcome === 'paid' ? 'paid' : 'failed',
      {
        provider: 'cryptomus',
        actorEmail: 'webhook@cryptomus',
        providerPayoutId: uuid || orderId,
        providerStatus: check.ok ? check.rawStatus : rawStatus,
        providerError: outcome === 'failed' ? (check.message || rawStatus) : null,
        reopenPending: outcome === 'failed',
      },
    );
    await client.query('COMMIT');
    return { status: 200, ok: true, handled: true };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function syncCryptomusProcessingWithdrawals(withdrawalIds: string[]): Promise<boolean> {
  if (!withdrawalIds.length) return false;
  let changed = false;
  for (const id of withdrawalIds.slice(0, 5)) {
    const res = await syncCryptomusWithdrawal(id).catch(() => null);
    if (res && res.status !== 'processing') changed = true;
  }
  return changed;
}
