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
import { convertToCdfMinor, formatMinorToDecimalString } from './saspay';
import { maishapayCallbackBaseUrl } from './maishapay';
import {
  checkKotaniPayWithdrawal,
  initializeKotaniPayWithdrawal,
  kotanipayNetworkForProvider,
  mapKotaniPayStatus,
  normalizeDrcKotaniPhone,
  verifyKotaniPayWebhookSignature,
} from './kotanipay';
import {
  getKotaniPayCredentialsForMode,
  resolveKotaniPaySettings,
  type ResolvedKotaniPaySettings,
} from './kotanipay-settings';
import { settleGatewayWithdrawal } from './withdrawal-settlement';
import type { SasPayActionResult } from './saspay-payout-service';

function buildReferenceId(withdrawalId: string): string {
  return `WAB-KP-OUT-${withdrawalId.replace(/[^0-9A-Za-z]/g, '').slice(0, 20).toUpperCase()}`;
}

async function resolveDisbursementAmount(
  amountMinor: bigint,
  currency: RhCurrency,
  settings: ResolvedKotaniPaySettings,
): Promise<{
  ok: true;
  disbursedCurrency: RhCurrency;
  disbursedAmountMinor: bigint;
  fxRateUsed: number | null;
  cdfEquivalentMinor: bigint;
} | { ok: false; message: string }> {
  if (currency === 'CDF') {
    if (amountMinor < BigInt(10000)) {
      return { ok: false, message: 'Montant minimum Kotani Pay CDF : 100 CDF.' };
    }
    return {
      ok: true,
      disbursedCurrency: 'CDF',
      disbursedAmountMinor: amountMinor,
      fxRateUsed: null,
      cdfEquivalentMinor: amountMinor,
    };
  }

  if (settings.allowUsdToCdf || settings.defaultCurrency === 'CDF') {
    const converted = convertToCdfMinor(amountMinor, 'USD', settings.usdToCdfRate);
    if (converted.cdfMinor < BigInt(10000)) {
      return { ok: false, message: 'Montant converti inférieur au minimum Kotani Pay (100 CDF).' };
    }
    return {
      ok: true,
      disbursedCurrency: 'CDF',
      disbursedAmountMinor: converted.cdfMinor,
      fxRateUsed: settings.usdToCdfRate,
      cdfEquivalentMinor: converted.cdfMinor,
    };
  }

  if (amountMinor < BigInt(100)) {
    return { ok: false, message: 'Montant minimum Kotani Pay USD : 1,00 USD.' };
  }
  const equiv = convertToCdfMinor(amountMinor, 'USD', settings.usdToCdfRate);
  return {
    ok: true,
    disbursedCurrency: 'USD',
    disbursedAmountMinor: amountMinor,
    fxRateUsed: null,
    cdfEquivalentMinor: equiv.cdfMinor,
  };
}

async function checkLimits(
  client: PoolClient,
  cdfEquivalentMinor: bigint,
  saspaySettings: ResolvedSasPaySettings | null,
): Promise<string | null> {
  if (!saspaySettings) return null;
  if (
    saspaySettings.autoMaxPerWithdrawalCdfMinor !== null &&
    cdfEquivalentMinor > saspaySettings.autoMaxPerWithdrawalCdfMinor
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

export async function attemptAutoKotaniPayPayout(withdrawalId: string): Promise<SasPayActionResult> {
  const [kpSettings, saspaySettings] = await Promise.all([
    resolveKotaniPaySettings(),
    resolveSasPaySettings().catch(() => null),
  ]);
  if (!kpSettings || !kpSettings.enabled || !kpSettings.autoPayoutEnabled || !kpSettings.apiKey || !kpSettings.walletId) {
    return { ok: false, status: 'skipped', message: 'Paiement automatique Kotani Pay désactivé.' };
  }

  let prepared: {
    withdrawalId: string;
    referenceId: string;
    phoneNumber: string;
    network: string;
    accountName: string;
    amountDecimal: string;
    disbursedCurrency: RhCurrency;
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
      first_name: string;
      last_name: string;
    }>(
      `SELECT w.id, w.collaborator_id, w.currency, w.amount_minor::text, w.method, w.status, w.version, w.payout_method_id,
              c.first_name, c.last_name
       FROM redaction_rh.withdrawals w
       JOIN redaction_rh.collaborators c ON c.id = w.collaborator_id
       WHERE w.id = $1
       FOR UPDATE OF w`,
      [withdrawalId],
    );
    const w = wRes.rows[0];
    if (!w || w.status !== 'pending' || w.method !== 'mobile_money' || !w.payout_method_id) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Retrait non éligible au paiement Mobile Money automatique.' };
    }

    const pmRes = await client.query<{ kind: string; provider: string; account_number: string; holder_name: string | null }>(
      `SELECT kind, provider, account_number, holder_name
       FROM redaction_rh.payout_methods
       WHERE id = $1 AND collaborator_id = $2`,
      [w.payout_method_id, w.collaborator_id],
    );
    const pm = pmRes.rows[0];
    const phone = pm ? normalizeDrcKotaniPhone(pm.account_number) : null;
    if (!pm || pm.kind !== 'mobile_money' || !phone) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Numéro Mobile Money incompatible avec Kotani Pay.' };
    }

    const resolvedAmount = await resolveDisbursementAmount(BigInt(w.amount_minor), w.currency, kpSettings);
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

    const referenceId = buildReferenceId(w.id);
    const nextVersion = w.version + 1;

    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET status = 'processing',
           payout_provider = 'kotanipay',
           provider_payout_id = $2,
           provider_status = 'PENDING',
           provider_error = NULL,
           disbursed_currency = $3,
           disbursed_amount_minor = $4,
           fx_rate_used = $5,
           auto_disbursed = true,
           version = $6,
           updated_at = now()
       WHERE id = $1`,
      [
        w.id,
        referenceId,
        resolvedAmount.disbursedCurrency,
        resolvedAmount.disbursedAmountMinor.toString(),
        resolvedAmount.fxRateUsed,
        nextVersion,
      ],
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
       VALUES ($1, $2, $3, $4)`,
      ['system@kotanipay', 'withdrawal_kp_auto_init', w.collaborator_id, w.id],
    );
    await client.query('COMMIT');

    prepared = {
      withdrawalId: w.id,
      referenceId,
      phoneNumber: phone,
      network: kotanipayNetworkForProvider(pm.provider),
      accountName: (pm.holder_name || `${w.first_name} ${w.last_name}`).trim() || 'Collaborateur RH',
      amountDecimal: formatMinorToDecimalString(resolvedAmount.disbursedAmountMinor),
      disbursedCurrency: resolvedAmount.disbursedCurrency,
      providerSlug: pm.provider,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const callbackUrl = `${maishapayCallbackBaseUrl()}/api/redaction/rh/retraits/webhook/kotanipay`;
  const apiRes = await initializeKotaniPayWithdrawal(
    {
      mode: kpSettings.mode,
      apiKey: kpSettings.apiKey,
      walletId: kpSettings.walletId,
      webhookSecret: kpSettings.webhookSecret,
    },
    {
      phoneNumber: prepared.phoneNumber,
      countryCode: kpSettings.defaultCountryCode,
      network: prepared.network,
      accountName: prepared.accountName,
      amountDecimal: prepared.amountDecimal,
      currency: prepared.disbursedCurrency,
      referenceId: prepared.referenceId,
      callbackUrl,
    },
  );

  const settleClient = await db().connect();
  try {
    await settleClient.query('BEGIN');
    if (apiRes.normalizedStatus === 'paid') {
      await settleGatewayWithdrawal(settleClient, prepared.withdrawalId, 'paid', {
        provider: 'kotanipay',
        actorEmail: 'system@kotanipay',
        providerPayoutId: prepared.referenceId,
        providerStatus: apiRes.rawStatus,
        decidedNote: `Paiement Kotani Pay exécuté (${providerLabel('mobile_money', prepared.providerSlug)} ${maskAccount(prepared.phoneNumber)})`,
      });
      await settleClient.query('COMMIT');
      return { ok: true, status: 'paid', message: 'Retrait payé automatiquement via Kotani Pay.' };
    }
    if (apiRes.normalizedStatus === 'failed') {
      await settleGatewayWithdrawal(settleClient, prepared.withdrawalId, 'failed', {
        provider: 'kotanipay',
        actorEmail: 'system@kotanipay',
        providerPayoutId: prepared.referenceId,
        providerStatus: apiRes.rawStatus,
        providerError: apiRes.error || apiRes.rawStatus,
        reopenPending: true,
      });
      await settleClient.query('COMMIT');
      return { ok: false, status: 'pending', message: apiRes.error || 'Échec Kotani Pay' };
    }

    await settleClient.query(
      `UPDATE redaction_rh.withdrawals
       SET provider_status = $2,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [prepared.withdrawalId, apiRes.rawStatus],
    );
    await settleClient.query('COMMIT');
    return { ok: true, status: 'processing', message: 'Transfert Kotani Pay en cours de traitement.' };
  } catch (err) {
    await settleClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    settleClient.release();
  }
}

export async function adminPayViaKotaniPay(
  withdrawalId: string,
  expectedVersion: number,
  actorEmail: string,
  partialAmountMinorStr?: string | null,
  note = '',
  overridePayoutMethodId?: string | null,
): Promise<SasPayActionResult> {
  const approvedAmountMinor = partialAmountMinorStr ? BigInt(partialAmountMinorStr) : null;
  const kpSettings = await resolveKotaniPaySettings();
  if (!kpSettings || !kpSettings.enabled || !kpSettings.apiKey || !kpSettings.walletId) {
    return {
      ok: false,
      status: 'error',
      message: 'Kotani Pay n’est pas activé ou configuré dans Paramètres RH.',
    };
  }

  let prepared: {
    withdrawalId: string;
    referenceId: string;
    phoneNumber: string;
    network: string;
    accountName: string;
    amountDecimal: string;
    disbursedCurrency: RhCurrency;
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
      first_name: string;
      last_name: string;
    }>(
      `SELECT w.id, w.collaborator_id, w.requester_email, w.currency, w.amount_minor::text, w.method, w.status, w.version, w.payout_method_id,
              c.first_name, c.last_name
       FROM redaction_rh.withdrawals w
       JOIN redaction_rh.collaborators c ON c.id = w.collaborator_id
       WHERE w.id = $1
       FOR UPDATE OF w`,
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
    if (w.method !== 'mobile_money') {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Kotani Pay s’applique uniquement aux retraits Mobile Money.' };
    }

    const effectiveMethodId = overridePayoutMethodId || w.payout_method_id;
    let pm: { kind: string; provider: string; account_number: string; holder_name: string | null } | undefined;
    if (effectiveMethodId) {
      const pmRes = await client.query<{ kind: string; provider: string; account_number: string; holder_name: string | null }>(
        `SELECT kind, provider, account_number, holder_name
         FROM redaction_rh.payout_methods
         WHERE id = $1 AND collaborator_id = $2`,
        [effectiveMethodId, w.collaborator_id],
      );
      pm = pmRes.rows[0];
    } else {
      const fallbackRes = await client.query<{ kind: string; provider: string; account_number: string; holder_name: string | null }>(
        `SELECT kind, provider, account_number, holder_name
         FROM redaction_rh.payout_methods
         WHERE collaborator_id = $1 AND kind = 'mobile_money' AND active = true
         ORDER BY is_default DESC, updated_at DESC
         LIMIT 1`,
        [w.collaborator_id],
      );
      pm = fallbackRes.rows[0];
    }

    const phone = pm ? normalizeDrcKotaniPhone(pm.account_number) : null;
    if (!pm || pm.kind !== 'mobile_money' || !phone) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        status: 'error',
        message: 'Aucun compte Mobile Money valide trouvé pour ce collaborateur.',
      };
    }

    const currentAmountMinor = BigInt(w.amount_minor);
    const targetAmountMinor =
      approvedAmountMinor && approvedAmountMinor > BigInt(0) && approvedAmountMinor <= currentAmountMinor
        ? approvedAmountMinor
        : currentAmountMinor;

    const resolvedAmount = await resolveDisbursementAmount(targetAmountMinor, w.currency, kpSettings);
    if (!resolvedAmount.ok) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: resolvedAmount.message };
    }

    const referenceId = buildReferenceId(w.id);
    const nextVersion = w.version + 1;

    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET requested_amount_minor = COALESCE(requested_amount_minor, amount_minor),
           amount_minor = $2,
           payout_method_id = COALESCE($9::uuid, payout_method_id),
           status = 'processing',
           payout_provider = 'kotanipay',
           provider_payout_id = $3::varchar,
           provider_status = 'PENDING',
           provider_error = NULL,
           disbursed_currency = $4::varchar,
           disbursed_amount_minor = $5::bigint,
           fx_rate_used = $6::numeric,
           decision_note = COALESCE(NULLIF($7::text, ''), decision_note),
           version = $8,
           updated_at = now()
       WHERE id = $1`,
      [
        w.id,
        targetAmountMinor.toString(),
        referenceId,
        resolvedAmount.disbursedCurrency,
        resolvedAmount.disbursedAmountMinor.toString(),
        resolvedAmount.fxRateUsed,
        note.trim().slice(0, 480),
        nextVersion,
        overridePayoutMethodId ?? null,
      ],
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
       VALUES ($1, $2, $3, $4)`,
      [actorEmail, 'withdrawal_kp_init', w.collaborator_id, w.id],
    );
    await client.query('COMMIT');

    prepared = {
      withdrawalId: w.id,
      referenceId,
      phoneNumber: phone,
      network: kotanipayNetworkForProvider(pm.provider),
      accountName: (pm.holder_name || `${w.first_name} ${w.last_name}`).trim() || 'Collaborateur RH',
      amountDecimal: formatMinorToDecimalString(resolvedAmount.disbursedAmountMinor),
      disbursedCurrency: resolvedAmount.disbursedCurrency,
      providerSlug: pm.provider,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const callbackUrl = `${maishapayCallbackBaseUrl()}/api/redaction/rh/retraits/webhook/kotanipay`;
  const apiRes = await initializeKotaniPayWithdrawal(
    {
      mode: kpSettings.mode,
      apiKey: kpSettings.apiKey,
      walletId: kpSettings.walletId,
      webhookSecret: kpSettings.webhookSecret,
    },
    {
      phoneNumber: prepared.phoneNumber,
      countryCode: kpSettings.defaultCountryCode,
      network: prepared.network,
      accountName: prepared.accountName,
      amountDecimal: prepared.amountDecimal,
      currency: prepared.disbursedCurrency,
      referenceId: prepared.referenceId,
      callbackUrl,
    },
  );

  const settleClient = await db().connect();
  try {
    await settleClient.query('BEGIN');
    if (apiRes.normalizedStatus === 'paid') {
      await settleGatewayWithdrawal(settleClient, prepared.withdrawalId, 'paid', {
        provider: 'kotanipay',
        actorEmail,
        providerPayoutId: prepared.referenceId,
        providerStatus: apiRes.rawStatus,
        decidedNote: note || `Paiement Kotani Pay exécuté (${providerLabel('mobile_money', prepared.providerSlug)} ${maskAccount(prepared.phoneNumber)})`,
      });
      await settleClient.query('COMMIT');
      return { ok: true, status: 'paid', message: 'Retrait payé et confirmé par Kotani Pay.' };
    }
    if (apiRes.normalizedStatus === 'failed') {
      await settleGatewayWithdrawal(settleClient, prepared.withdrawalId, 'failed', {
        provider: 'kotanipay',
        actorEmail,
        providerPayoutId: prepared.referenceId,
        providerStatus: apiRes.rawStatus,
        providerError: apiRes.error || apiRes.rawStatus,
        reopenPending: true,
      });
      await settleClient.query('COMMIT');
      return { ok: false, status: 'error', message: `Kotani Pay : ${apiRes.error || apiRes.rawStatus}` };
    }

    await settleClient.query(
      `UPDATE redaction_rh.withdrawals
       SET provider_status = $2,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [prepared.withdrawalId, apiRes.rawStatus],
    );
    await settleClient.query('COMMIT');
    return {
      ok: true,
      status: 'processing',
      message: 'Transfert envoyé à Kotani Pay (confirmation Mobile Money en cours).',
    };
  } catch (err) {
    await settleClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    settleClient.release();
  }
}

export async function syncKotaniPayWithdrawal(
  withdrawalId: string,
  actorEmail = 'system@kotanipay',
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

    const kpSettings = await resolveKotaniPaySettings();
    const creds = kpSettings?.apiKey
      ? { mode: kpSettings.mode, apiKey: kpSettings.apiKey }
      : await getKotaniPayCredentialsForMode('live');
    if (!creds?.apiKey) {
      return { ok: false, status: 'processing', message: 'Clé API Kotani Pay non configurée.' };
    }

    const referenceId = row.provider_payout_id || buildReferenceId(row.id);
    const check = await checkKotaniPayWithdrawal(creds, referenceId);
    if (check.normalizedStatus === 'pending') {
      return { ok: true, status: 'processing', message: 'Toujours en cours chez Kotani Pay.' };
    }

    await client.query('BEGIN');
    const settled = await settleGatewayWithdrawal(
      client,
      row.id,
      check.normalizedStatus === 'paid' ? 'paid' : 'failed',
      {
        provider: 'kotanipay',
        actorEmail,
        providerPayoutId: referenceId,
        providerStatus: check.rawStatus,
        providerError: check.normalizedStatus === 'failed' ? (check.error || check.rawStatus) : null,
        reopenPending: check.normalizedStatus === 'failed',
      },
    );
    await client.query('COMMIT');
    return {
      ok: true,
      status: settled.status === 'paid' ? 'paid' : 'pending',
      message:
        settled.status === 'paid'
          ? 'Retrait confirmé payé par Kotani Pay.'
          : `Échec Kotani Pay : ${check.error || check.rawStatus}`,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function processKotaniPayPayoutWebhook(
  rawBody: string,
  signatureHeader: string | null | undefined,
): Promise<{ status: number; ok: boolean; handled: boolean }> {
  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { status: 400, ok: false, handled: false };
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return { status: 400, ok: false, handled: false };
  }

  const kpSettings = await resolveKotaniPaySettings();
  if (kpSettings?.webhookSecret && !verifyKotaniPayWebhookSignature(rawBody, signatureHeader, kpSettings.webhookSecret)) {
    return { status: 403, ok: false, handled: false };
  }

  const data = (payload.data && typeof payload.data === 'object' ? payload.data : payload) as Record<string, unknown>;
  const referenceId = String(
    data.referenceId ?? data.reference_id ?? payload.referenceId ?? payload.reference_id ?? '',
  ).trim();
  if (!referenceId) {
    return { status: 200, ok: true, handled: false };
  }

  const client = await db().connect();
  try {
    const res = await client.query<{ id: string; status: string }>(
      `SELECT id, status
       FROM redaction_rh.withdrawals
       WHERE payout_provider = 'kotanipay' AND provider_payout_id = $1
       LIMIT 1`,
      [referenceId],
    );
    const row = res.rows[0];
    if (!row) return { status: 200, ok: true, handled: false };
    if (row.status === 'paid' || row.status === 'rejected' || row.status === 'cancelled') {
      return { status: 200, ok: true, handled: true };
    }

    const rawStatus = String(data.status ?? data.transactionStatus ?? payload.status ?? 'PENDING');
    let outcome = mapKotaniPayStatus(rawStatus);
    let finalRawStatus = rawStatus;
    let finalError: string | undefined;

    if (kpSettings?.apiKey) {
      const check = await checkKotaniPayWithdrawal(
        { mode: kpSettings.mode, apiKey: kpSettings.apiKey },
        referenceId,
      );
      if (check.ok) {
        outcome = check.normalizedStatus;
        finalRawStatus = check.rawStatus;
        finalError = check.error;
      }
    }

    if (outcome === 'pending') {
      return { status: 200, ok: true, handled: false };
    }

    await client.query('BEGIN');
    await settleGatewayWithdrawal(client, row.id, outcome === 'paid' ? 'paid' : 'failed', {
      provider: 'kotanipay',
      actorEmail: 'webhook@kotanipay',
      providerPayoutId: referenceId,
      providerStatus: finalRawStatus,
      providerError: outcome === 'failed' ? (finalError || finalRawStatus) : null,
      reopenPending: outcome === 'failed',
    });
    await client.query('COMMIT');
    return { status: 200, ok: true, handled: true };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function syncKotaniPayProcessingWithdrawals(withdrawalIds: string[]): Promise<boolean> {
  if (!withdrawalIds.length) return false;
  let changed = false;
  for (const id of withdrawalIds.slice(0, 5)) {
    const res = await syncKotaniPayWithdrawal(id).catch(() => null);
    if (res && res.status !== 'processing') changed = true;
  }
  return changed;
}
