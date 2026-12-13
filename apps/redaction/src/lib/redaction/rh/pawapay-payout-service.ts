import 'server-only';
import { randomUUID } from 'node:crypto';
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
import {
  checkPawaPayPayout,
  initializePawaPayPayout,
  normalizeDrcPawaPayMsisdn,
  pawapayCorrespondentForProvider,
  sanitizePawaPayCustomerMessage,
} from './pawapay';
import {
  getPawaPayCredentialsForMode,
  resolvePawaPaySettings,
  type ResolvedPawaPaySettings,
} from './pawapay-settings';
import { settleGatewayWithdrawal } from './withdrawal-settlement';
import type { SasPayActionResult } from './saspay-payout-service';

async function resolveDisbursementAmount(
  amountMinor: bigint,
  currency: RhCurrency,
  settings: ResolvedPawaPaySettings,
): Promise<{
  ok: true;
  disbursedCurrency: RhCurrency;
  disbursedAmountMinor: bigint;
  fxRateUsed: number | null;
  cdfEquivalentMinor: bigint;
} | { ok: false; message: string }> {
  if (currency === 'CDF') {
    if (amountMinor < BigInt(10000)) {
      return { ok: false, message: 'Montant minimum pawaPay CDF : 100 CDF.' };
    }
    return {
      ok: true,
      disbursedCurrency: 'CDF',
      disbursedAmountMinor: amountMinor,
      fxRateUsed: null,
      cdfEquivalentMinor: amountMinor,
    };
  }

  if (settings.allowUsdToCdf) {
    const converted = convertToCdfMinor(amountMinor, 'USD', settings.usdToCdfRate);
    if (converted.cdfMinor < BigInt(10000)) {
      return { ok: false, message: 'Montant converti inférieur au minimum pawaPay (100 CDF).' };
    }
    return {
      ok: true,
      disbursedCurrency: 'CDF',
      disbursedAmountMinor: converted.cdfMinor,
      fxRateUsed: settings.usdToCdfRate,
      cdfEquivalentMinor: converted.cdfMinor,
    };
  }

  if (amountMinor < BigInt(50)) {
    return { ok: false, message: 'Montant minimum pawaPay USD : 0,50 USD.' };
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

export async function attemptAutoPawaPayPayout(withdrawalId: string): Promise<SasPayActionResult> {
  const [ppSettings, saspaySettings] = await Promise.all([
    resolvePawaPaySettings(),
    resolveSasPaySettings().catch(() => null),
  ]);
  if (!ppSettings || !ppSettings.enabled || !ppSettings.autoPayoutEnabled || !ppSettings.apiToken) {
    return { ok: false, status: 'skipped', message: 'Paiement automatique pawaPay désactivé.' };
  }

  let prepared: {
    withdrawalId: string;
    payoutId: string;
    disbursedCurrency: RhCurrency;
    disbursedAmountMinor: bigint;
    correspondent: ReturnType<typeof pawapayCorrespondentForProvider>;
    phoneMsisdn: string;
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
    if (!w || w.status !== 'pending' || w.method !== 'mobile_money' || !w.payout_method_id) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Retrait non éligible au paiement automatique.' };
    }

    const pmRes = await client.query<{
      kind: string;
      provider: string;
      account_number: string;
    }>(
      `SELECT kind, provider, account_number
       FROM redaction_rh.payout_methods
       WHERE id = $1 AND collaborator_id = $2`,
      [w.payout_method_id, w.collaborator_id],
    );
    const pm = pmRes.rows[0];
    const correspondent = pm && pm.kind === 'mobile_money' ? pawapayCorrespondentForProvider(pm.provider) : null;
    const phoneMsisdn = pm ? normalizeDrcPawaPayMsisdn(pm.account_number) : null;
    if (!pm || !correspondent || !phoneMsisdn) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Opérateur ou numéro Mobile Money non pris en charge par pawaPay.' };
    }

    const resolvedAmount = await resolveDisbursementAmount(BigInt(w.amount_minor), w.currency, ppSettings);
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

    const payoutId = randomUUID();
    const nextVersion = w.version + 1;
    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET status = 'processing',
           payout_provider = 'pawapay',
           provider_payout_id = $2,
           provider_status = 'ACCEPTED',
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
        payoutId,
        resolvedAmount.disbursedCurrency,
        resolvedAmount.disbursedAmountMinor.toString(),
        resolvedAmount.fxRateUsed,
        nextVersion,
      ],
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
       VALUES ($1, $2, $3, $4)`,
      ['system@pawapay', 'withdrawal_pp_auto_init', w.collaborator_id, w.id],
    );
    await client.query('COMMIT');

    prepared = {
      withdrawalId: w.id,
      payoutId,
      disbursedCurrency: resolvedAmount.disbursedCurrency,
      disbursedAmountMinor: resolvedAmount.disbursedAmountMinor,
      correspondent,
      phoneMsisdn,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const apiRes = await initializePawaPayPayout(
    { mode: ppSettings.mode, apiToken: ppSettings.apiToken },
    {
      payoutId: prepared!.payoutId,
      amountMinor: prepared!.disbursedAmountMinor,
      currency: prepared!.disbursedCurrency,
      correspondent: prepared!.correspondent!,
      phoneMsisdn: prepared!.phoneMsisdn,
      customerMessage: sanitizePawaPayCustomerMessage(
        `Retrait ${formatMinorToDecimalString(prepared!.disbursedAmountMinor)} ${prepared!.disbursedCurrency}`,
        'Retrait Wab infos',
      ),
    },
  );

  const settleClient = await db().connect();
  try {
    await settleClient.query('BEGIN');
    if (apiRes.normalizedStatus === 'paid') {
      await settleGatewayWithdrawal(settleClient, prepared!.withdrawalId, 'paid', {
        provider: 'pawapay',
        actorEmail: 'system@pawapay',
        providerPayoutId: apiRes.transactionId || prepared!.payoutId,
        providerStatus: apiRes.rawStatus,
        decidedNote: 'Payé automatiquement via pawaPay Mobile Money',
      });
      await settleClient.query('COMMIT');
      return { ok: true, status: 'paid', message: 'Retrait payé automatiquement via pawaPay.' };
    }
    if (apiRes.normalizedStatus === 'failed') {
      await settleGatewayWithdrawal(settleClient, prepared!.withdrawalId, 'failed', {
        provider: 'pawapay',
        actorEmail: 'system@pawapay',
        providerPayoutId: prepared!.payoutId,
        providerStatus: apiRes.rawStatus,
        providerError: apiRes.message,
        reopenPending: true,
      });
      await settleClient.query('COMMIT');
      return { ok: false, status: 'pending', message: apiRes.message };
    }

    await settleClient.query(
      `UPDATE redaction_rh.withdrawals
       SET provider_status = $2, updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [prepared!.withdrawalId, apiRes.rawStatus],
    );
    await settleClient.query('COMMIT');
    return { ok: true, status: 'processing', message: 'Transfert pawaPay en cours de traitement.' };
  } catch (err) {
    await settleClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    settleClient.release();
  }
}

export async function adminPayViaPawaPay(
  withdrawalId: string,
  expectedVersion: number,
  actorEmail: string,
  partialAmountMinorStr?: string | null,
  note = '',
  overridePayoutMethodId?: string | null,
): Promise<SasPayActionResult> {
  const approvedAmountMinor = partialAmountMinorStr ? BigInt(partialAmountMinorStr) : null;
  const ppSettings = await resolvePawaPaySettings();
  if (!ppSettings || !ppSettings.enabled || !ppSettings.apiToken) {
    return { ok: false, status: 'error', message: 'pawaPay n’est pas activé ou configuré dans Paramètres RH.' };
  }

  let prepared: {
    withdrawalId: string;
    payoutId: string;
    disbursedCurrency: RhCurrency;
    disbursedAmountMinor: bigint;
    correspondent: ReturnType<typeof pawapayCorrespondentForProvider>;
    phoneMsisdn: string;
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
    if (w.method !== 'mobile_money') {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'pawaPay s’applique uniquement aux retraits Mobile Money.' };
    }

    const effectiveMethodId = overridePayoutMethodId || w.payout_method_id;
    let pm: { provider: string; account_number: string } | undefined;
    if (effectiveMethodId) {
      const pmRes = await client.query<{ provider: string; account_number: string }>(
        `SELECT provider, account_number FROM redaction_rh.payout_methods WHERE id = $1 AND collaborator_id = $2`,
        [effectiveMethodId, w.collaborator_id],
      );
      pm = pmRes.rows[0];
    } else {
      const fallbackRes = await client.query<{ provider: string; account_number: string }>(
        `SELECT provider, account_number
         FROM redaction_rh.payout_methods
         WHERE collaborator_id = $1 AND kind = 'mobile_money' AND active = true
         ORDER BY is_default DESC, updated_at DESC
         LIMIT 1`,
        [w.collaborator_id],
      );
      pm = fallbackRes.rows[0];
    }

    const correspondent = pm ? pawapayCorrespondentForProvider(pm.provider) : null;
    const phoneMsisdn = pm ? normalizeDrcPawaPayMsisdn(pm.account_number) : null;
    if (!pm || !correspondent || !phoneMsisdn) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        status: 'error',
        message: 'Opérateur non supporté par pawaPay (Airtel, M-Pesa, Orange) ou numéro congolais invalide.',
      };
    }

    const currentAmountMinor = BigInt(w.amount_minor);
    const targetAmountMinor = approvedAmountMinor && approvedAmountMinor > BigInt(0) && approvedAmountMinor <= currentAmountMinor
      ? approvedAmountMinor
      : currentAmountMinor;

    const resolvedAmount = await resolveDisbursementAmount(targetAmountMinor, w.currency, ppSettings);
    if (!resolvedAmount.ok) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: resolvedAmount.message };
    }

    const payoutId = randomUUID();
    const nextVersion = w.version + 1;
    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET requested_amount_minor = COALESCE(requested_amount_minor, amount_minor),
           amount_minor = $2,
           payout_method_id = COALESCE($9::uuid, payout_method_id),
           status = 'processing',
           payout_provider = 'pawapay',
           provider_payout_id = $3::varchar,
           provider_status = 'ACCEPTED',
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
        payoutId,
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
      [actorEmail, 'withdrawal_pp_init', w.collaborator_id, w.id],
    );
    await client.query('COMMIT');

    prepared = {
      withdrawalId: w.id,
      payoutId,
      disbursedCurrency: resolvedAmount.disbursedCurrency,
      disbursedAmountMinor: resolvedAmount.disbursedAmountMinor,
      correspondent,
      phoneMsisdn,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const apiRes = await initializePawaPayPayout(
    { mode: ppSettings.mode, apiToken: ppSettings.apiToken },
    {
      payoutId: prepared!.payoutId,
      amountMinor: prepared!.disbursedAmountMinor,
      currency: prepared!.disbursedCurrency,
      correspondent: prepared!.correspondent!,
      phoneMsisdn: prepared!.phoneMsisdn,
      customerMessage: sanitizePawaPayCustomerMessage(
        `Retrait ${formatMinorToDecimalString(prepared!.disbursedAmountMinor)} ${prepared!.disbursedCurrency}`,
        'Retrait Wab infos',
      ),
    },
  );

  const settleClient = await db().connect();
  try {
    await settleClient.query('BEGIN');
    if (apiRes.normalizedStatus === 'paid') {
      await settleGatewayWithdrawal(settleClient, prepared!.withdrawalId, 'paid', {
        provider: 'pawapay',
        actorEmail,
        providerPayoutId: prepared!.payoutId,
        providerStatus: apiRes.rawStatus,
        decidedNote: note || `Payé via pawaPay (${providerLabel('mobile_money', prepared!.correspondent!.split('_')[0].toLowerCase())} ${maskAccount(prepared!.phoneMsisdn)})`,
      });
      await settleClient.query('COMMIT');
      return { ok: true, status: 'paid', message: 'Retrait exécuté et confirmé par pawaPay.' };
    }
    if (apiRes.normalizedStatus === 'failed') {
      await settleGatewayWithdrawal(settleClient, prepared!.withdrawalId, 'failed', {
        provider: 'pawapay',
        actorEmail,
        providerPayoutId: prepared!.payoutId,
        providerStatus: apiRes.rawStatus,
        providerError: apiRes.message,
        reopenPending: true,
      });
      await settleClient.query('COMMIT');
      return { ok: false, status: 'error', message: `pawaPay : ${apiRes.message}` };
    }

    await settleClient.query(
      `UPDATE redaction_rh.withdrawals
       SET provider_status = $2, updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [prepared!.withdrawalId, apiRes.rawStatus],
    );
    await settleClient.query('COMMIT');
    return { ok: true, status: 'processing', message: 'Transfert envoyé à pawaPay (en attente de confirmation).' };
  } catch (err) {
    await settleClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    settleClient.release();
  }
}

export async function syncPawaPayWithdrawal(
  withdrawalId: string,
  actorEmail = 'system@pawapay',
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
    if (!row.provider_payout_id) {
      return { ok: false, status: 'processing', message: 'ID payout pawaPay absent.' };
    }

    const ppSettings = await resolvePawaPaySettings();
    const creds = await getPawaPayCredentialsForMode(ppSettings?.mode);
    if (!creds) return { ok: false, status: 'processing', message: 'Token pawaPay non configuré.' };

    const check = await checkPawaPayPayout(creds, row.provider_payout_id);
    if (check.normalizedStatus === 'pending') {
      return { ok: true, status: 'processing', message: 'Toujours en cours chez pawaPay.' };
    }

    await client.query('BEGIN');
    const settled = await settleGatewayWithdrawal(
      client,
      row.id,
      check.normalizedStatus === 'paid' ? 'paid' : 'failed',
      {
        provider: 'pawapay',
        actorEmail,
        providerPayoutId: row.provider_payout_id,
        providerStatus: check.rawStatus,
        providerError: check.normalizedStatus === 'failed' ? check.message : null,
        reopenPending: check.normalizedStatus === 'failed',
      },
    );
    await client.query('COMMIT');
    return {
      ok: true,
      status: settled.status === 'paid' ? 'paid' : 'pending',
      message: settled.status === 'paid' ? 'Retrait confirmé payé par pawaPay.' : `Échec pawaPay : ${check.message}`,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function processPawaPayPayoutWebhook(
  body: unknown,
): Promise<{ status: number; ok: boolean; handled: boolean }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 200, ok: true, handled: false };
  }
  const payload = body as Record<string, unknown>;
  const payoutId = payload.payoutId ? String(payload.payoutId).trim() : '';
  if (!payoutId) return { status: 200, ok: true, handled: false };

  const client = await db().connect();
  try {
    const res = await client.query<{ id: string; status: string }>(
      `SELECT id, status
       FROM redaction_rh.withdrawals
       WHERE payout_provider = 'pawapay' AND provider_payout_id = $1
       LIMIT 1`,
      [payoutId],
    );
    const row = res.rows[0];
    if (!row) return { status: 200, ok: true, handled: false };
    if (row.status === 'paid' || row.status === 'rejected' || row.status === 'cancelled') {
      return { status: 200, ok: true, handled: true };
    }

    const creds = await getPawaPayCredentialsForMode();
    if (!creds) return { status: 503, ok: false, handled: false };

    // Vérification serveur-à-serveur auprès de l'API pawaPay
    const check = await checkPawaPayPayout(creds, payoutId);
    if (check.normalizedStatus === 'pending') {
      return { status: 200, ok: true, handled: false };
    }

    await client.query('BEGIN');
    await settleGatewayWithdrawal(
      client,
      row.id,
      check.normalizedStatus === 'paid' ? 'paid' : 'failed',
      {
        provider: 'pawapay',
        actorEmail: 'webhook@pawapay',
        providerPayoutId: payoutId,
        providerStatus: check.rawStatus,
        providerError: check.normalizedStatus === 'failed' ? check.message : null,
        reopenPending: check.normalizedStatus === 'failed',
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

export async function syncPawaPayProcessingWithdrawals(withdrawalIds: string[]): Promise<boolean> {
  if (!withdrawalIds.length) return false;
  let changed = false;
  for (const id of withdrawalIds.slice(0, 5)) {
    const res = await syncPawaPayWithdrawal(id).catch(() => null);
    if (res && res.status !== 'processing') changed = true;
  }
  return changed;
}
