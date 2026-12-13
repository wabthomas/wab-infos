import 'server-only';
import type { PoolClient } from 'pg';
import { db, queueRhNotification } from './database';
import { kinshasaToday } from './activities';
import type { RhCurrency } from './money';
import { maskAccount, providerLabel } from './payouts';
import { mayReviewWithdrawal } from './withdrawals';
import {
  computeCollaboratorTreasuryState,
  resolveSasPaySettings,
  type ResolvedSasPaySettings,
} from './saspay-settings';
import {
  convertToCdfMinor,
  formatMinorToDecimalString,
} from './saspay';
import {
  checkMaishaPayTransaction,
  initializeMaishaPayPayout,
  maishapayCallbackBaseUrl,
  maishapayNetworkForProvider,
  normalizeDrcE164Msisdn,
} from './maishapay';
import {
  getMaishaPayCredentialsForMode,
  resolveMaishaPaySettings,
  type ResolvedMaishaPaySettings,
} from './maishapay-settings';
import type { SasPayActionResult } from './saspay-payout-service';

function isTerminalStatus(status: string): boolean {
  return status === 'paid' || status === 'rejected' || status === 'cancelled';
}

function buildPaymentReference(transactionId: string | null, withdrawalId: string): string {
  const clean = (transactionId || withdrawalId).replace(/[^0-9A-Za-z_-]/g, '').slice(0, 60);
  return `MAISHAPAY-${clean}`;
}

export async function finalizeMaishaPayWithdrawal(
  client: PoolClient,
  withdrawalId: string,
  outcome: 'paid' | 'failed',
  opts: {
    actorEmail: string;
    providerPayoutId?: string | null;
    providerStatus: string;
    providerError?: string | null;
    decidedNote?: string | null;
    reopenPending?: boolean;
  },
): Promise<{ ok: boolean; status: string; version?: number }> {
  const current = await client.query<{
    id: string;
    collaborator_id: string;
    currency: RhCurrency;
    status: string;
    version: number;
    decision_note: string;
    provider_payout_id: string | null;
  }>(
    `SELECT id, collaborator_id, currency, status, version, decision_note, provider_payout_id
     FROM redaction_rh.withdrawals
     WHERE id = $1
     FOR UPDATE`,
    [withdrawalId],
  );
  if (!current.rowCount) return { ok: false, status: 'not_found' };
  const row = current.rows[0];
  if (isTerminalStatus(row.status)) {
    return { ok: true, status: row.status, version: row.version };
  }

  const nextVersion = row.version + 1;
  const txId = opts.providerPayoutId || row.provider_payout_id || withdrawalId;

  if (outcome === 'paid') {
    const ref = buildPaymentReference(txId, row.id);
    const today = kinshasaToday();
    const note = (opts.decidedNote ?? row.decision_note ?? 'Payé automatiquement via MaishaPay Mobile Money').slice(0, 500);
    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET status = 'paid',
           payment_date = $2,
           payment_reference = COALESCE(NULLIF(payment_reference, ''), $3::varchar),
           provider_payout_id = COALESCE(provider_payout_id, $4::varchar),
           provider_status = $5::varchar,
           provider_error = NULL,
           decision_note = $6::varchar,
           version = $7,
           updated_at = now()
       WHERE id = $1`,
      [row.id, today, ref, txId, opts.providerStatus, note, nextVersion],
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
       VALUES ($1, $2, $3, $4)`,
      [opts.actorEmail, 'withdrawal_mp_paid', row.collaborator_id, row.id],
    );
    await queueRhNotification(client, row.collaborator_id, 'retrait_reussi', row.id, nextVersion);
    return { ok: true, status: 'paid', version: nextVersion };
  }

  const nextStatus = opts.reopenPending ? 'pending' : 'rejected';
  const errText = (opts.providerError || 'Échec du transfert Mobile Money MaishaPay').slice(0, 490);
  await client.query(
    `UPDATE redaction_rh.withdrawals
     SET status = $2::varchar,
         provider_status = $3::varchar,
         provider_error = $4::varchar,
         decision_note = COALESCE(NULLIF($5::text, ''), decision_note),
         version = $6,
         updated_at = now()
     WHERE id = $1`,
    [row.id, nextStatus, opts.providerStatus, errText, opts.decidedNote ?? '', nextVersion],
  );
  await client.query(
    `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
     VALUES ($1, $2, $3, $4)`,
    [opts.actorEmail, nextStatus === 'pending' ? 'withdrawal_mp_pend' : 'withdrawal_mp_reject', row.collaborator_id, row.id],
  );
  if (!opts.reopenPending) {
    await queueRhNotification(client, row.collaborator_id, 'retrait_echoue', row.id, nextVersion);
  }
  return { ok: true, status: nextStatus, version: nextVersion };
}

async function resolveDisbursementAmount(
  amountMinor: bigint,
  currency: RhCurrency,
  settings: ResolvedMaishaPaySettings,
): Promise<{
  ok: true;
  disbursedCurrency: RhCurrency;
  disbursedAmountMinor: bigint;
  fxRateUsed: number | null;
  cdfEquivalentMinor: bigint;
} | { ok: false; message: string }> {
  if (currency === 'CDF') {
    if (amountMinor < BigInt(10100)) {
      return { ok: false, message: 'Montant minimum MaishaPay CDF : 101 CDF.' };
    }
    return {
      ok: true,
      disbursedCurrency: 'CDF',
      disbursedAmountMinor: amountMinor,
      fxRateUsed: null,
      cdfEquivalentMinor: amountMinor,
    };
  }

  // USD
  if (settings.allowUsdToCdf) {
    const converted = convertToCdfMinor(amountMinor, 'USD', settings.usdToCdfRate);
    if (converted.cdfMinor < BigInt(10100)) {
      return { ok: false, message: 'Montant converti inférieur au minimum MaishaPay (101 CDF).' };
    }
    return {
      ok: true,
      disbursedCurrency: 'CDF',
      disbursedAmountMinor: converted.cdfMinor,
      fxRateUsed: settings.usdToCdfRate,
      cdfEquivalentMinor: converted.cdfMinor,
    };
  }

  // MaishaPay supporte USD nativement en B2C Transfer !
  if (amountMinor < BigInt(50)) {
    return { ok: false, message: 'Montant minimum MaishaPay USD : 0,50 USD.' };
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

async function checkDailyAndPerTxLimits(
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

export async function attemptAutoMaishaPayPayout(withdrawalId: string): Promise<SasPayActionResult> {
  const [mpSettings, saspaySettings] = await Promise.all([
    resolveMaishaPaySettings(),
    resolveSasPaySettings().catch(() => null),
  ]);
  if (!mpSettings || !mpSettings.enabled || !mpSettings.autoPayoutEnabled || !mpSettings.publicApiKey || !mpSettings.secretApiKey) {
    return { ok: false, status: 'skipped', message: 'Paiement automatique MaishaPay désactivé.' };
  }

  let prepared: {
    withdrawalId: string;
    collaboratorId: string;
    reference: string;
    disbursedCurrency: RhCurrency;
    disbursedAmountMinor: bigint;
    fxRateUsed: number | null;
    network: ReturnType<typeof maishapayNetworkForProvider>;
    phoneE164: string;
    customerFullName: string;
    customerEmail: string;
    lockedVersion: number;
  } | null = null;
  let skipMessage = '';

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
      full_name: string;
      email: string;
    }>(
      `SELECT w.id, w.collaborator_id, w.currency, w.amount_minor::text, w.method, w.status, w.version,
              w.payout_method_id, trim(concat_ws(' ', c.first_name, c.last_name)) AS full_name,
              w.requester_email AS email
       FROM redaction_rh.withdrawals w
       JOIN redaction_rh.collaborators c ON c.id = w.collaborator_id
       WHERE w.id = $1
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
      account_name: string;
    }>(
      `SELECT kind, provider, account_number, account_name
       FROM redaction_rh.payout_methods
       WHERE id = $1 AND collaborator_id = $2`,
      [w.payout_method_id, w.collaborator_id],
    );
    const pm = pmRes.rows[0];
    const network = pm && pm.kind === 'mobile_money' ? maishapayNetworkForProvider(pm.provider) : null;
    const phoneE164 = pm ? normalizeDrcE164Msisdn(pm.account_number) : null;
    if (!pm || !network || !phoneE164) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Numéro ou opérateur Mobile Money non pris en charge par MaishaPay.' };
    }

    const amountMinor = BigInt(w.amount_minor);
    const resolvedAmount = await resolveDisbursementAmount(amountMinor, w.currency, mpSettings);
    if (!resolvedAmount.ok) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: resolvedAmount.message };
    }

    const limitErr = await checkDailyAndPerTxLimits(client, resolvedAmount.cdfEquivalentMinor, saspaySettings);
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

    const reference = `WAB-MP-${w.id.replace(/-/g, '').slice(0, 12).toUpperCase()}-V${w.version}`;
    const nextVersion = w.version + 1;
    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET status = 'processing',
           payout_provider = 'maishapay',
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
        reference,
        resolvedAmount.disbursedCurrency,
        resolvedAmount.disbursedAmountMinor.toString(),
        resolvedAmount.fxRateUsed,
        nextVersion,
      ],
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
       VALUES ($1, $2, $3, $4)`,
      ['system@maishapay', 'withdrawal_mp_auto_init', w.collaborator_id, w.id],
    );
    await client.query('COMMIT');

    prepared = {
      withdrawalId: w.id,
      collaboratorId: w.collaborator_id,
      reference,
      disbursedCurrency: resolvedAmount.disbursedCurrency,
      disbursedAmountMinor: resolvedAmount.disbursedAmountMinor,
      fxRateUsed: resolvedAmount.fxRateUsed,
      network,
      phoneE164,
      customerFullName: pm.account_name || w.full_name,
      customerEmail: w.email || 'rh@wab-infos.com',
      lockedVersion: nextVersion,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  if (!prepared) {
    return { ok: false, status: 'skipped', message: skipMessage || 'Retrait ignoré.' };
  }

  const callbackUrl = `${maishapayCallbackBaseUrl()}/api/redaction/rh/retraits/webhook/maishapay`;
  const apiRes = await initializeMaishaPayPayout(
    {
      mode: mpSettings.mode,
      publicApiKey: mpSettings.publicApiKey,
      secretApiKey: mpSettings.secretApiKey,
    },
    {
      reference: prepared.reference,
      amountMinor: prepared.disbursedAmountMinor,
      currency: prepared.disbursedCurrency,
      network: prepared.network!,
      phoneE164: prepared.phoneE164,
      customerFullName: prepared.customerFullName,
      customerEmail: prepared.customerEmail,
      motif: `Retrait RH Wab-infos (${formatMinorToDecimalString(prepared.disbursedAmountMinor)} ${prepared.disbursedCurrency})`,
      callbackUrl,
    },
  );

  const settleClient = await db().connect();
  try {
    await settleClient.query('BEGIN');
    if (apiRes.normalizedStatus === 'paid') {
      await finalizeMaishaPayWithdrawal(settleClient, prepared.withdrawalId, 'paid', {
        actorEmail: 'system@maishapay',
        providerPayoutId: apiRes.transactionId || prepared.reference,
        providerStatus: apiRes.rawStatus,
        decidedNote: 'Payé automatiquement via MaishaPay Mobile Money',
      });
      await settleClient.query('COMMIT');
      return { ok: true, status: 'paid', message: 'Retrait payé automatiquement via MaishaPay.' };
    }
    if (apiRes.normalizedStatus === 'failed') {
      // Ne pas bloquer/rejeter le solde du collaborateur sur une erreur prestataire : repasser en pending pour validation admin.
      await finalizeMaishaPayWithdrawal(settleClient, prepared.withdrawalId, 'failed', {
        actorEmail: 'system@maishapay',
        providerPayoutId: apiRes.transactionId || prepared.reference,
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
           provider_status = $3::varchar,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [prepared.withdrawalId, apiRes.transactionId || prepared.reference, apiRes.rawStatus],
    );
    await settleClient.query('COMMIT');
    return { ok: true, status: 'processing', message: 'Transfert MaishaPay en cours de traitement.' };
  } catch (err) {
    await settleClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    settleClient.release();
  }
}

export async function adminPayViaMaishaPay(
  withdrawalId: string,
  expectedVersion: number,
  actorEmail: string,
  partialAmountMinorStr?: string | null,
  note = '',
  overridePayoutMethodId?: string | null,
): Promise<SasPayActionResult> {
  const approvedAmountMinor = partialAmountMinorStr ? BigInt(partialAmountMinorStr) : null;
  const mpSettings = await resolveMaishaPaySettings();
  if (!mpSettings || !mpSettings.enabled || !mpSettings.publicApiKey || !mpSettings.secretApiKey) {
    return { ok: false, status: 'error', message: 'MaishaPay n’est pas activé ou configuré dans Paramètres RH.' };
  }

  let prepared: {
    withdrawalId: string;
    reference: string;
    disbursedCurrency: RhCurrency;
    disbursedAmountMinor: bigint;
    network: ReturnType<typeof maishapayNetworkForProvider>;
    phoneE164: string;
    customerFullName: string;
    customerEmail: string;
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
      requested_amount_minor: string | null;
      method: string;
      status: string;
      version: number;
      payout_method_id: string | null;
      full_name: string;
      email: string;
    }>(
      `SELECT w.id, w.collaborator_id, w.requester_email, w.currency, w.amount_minor::text, w.requested_amount_minor::text,
              w.method, w.status, w.version, w.payout_method_id,
              trim(concat_ws(' ', c.first_name, c.last_name)) AS full_name,
              w.requester_email AS email
       FROM redaction_rh.withdrawals w
       JOIN redaction_rh.collaborators c ON c.id = w.collaborator_id
       WHERE w.id = $1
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
      return { ok: false, status: 'error', message: 'MaishaPay s’applique uniquement aux retraits Mobile Money.' };
    }

    let pm: { provider: string; account_number: string; account_name: string } | undefined;
    const effectivePayoutMethodId = overridePayoutMethodId || w.payout_method_id;
    if (effectivePayoutMethodId) {
      const pmRes = await client.query<{ provider: string; account_number: string; account_name: string }>(
        `SELECT provider, account_number, account_name FROM redaction_rh.payout_methods WHERE id = $1 AND collaborator_id = $2`,
        [effectivePayoutMethodId, w.collaborator_id],
      );
      pm = pmRes.rows[0];
    } else {
      const fallbackRes = await client.query<{ provider: string; account_number: string; account_name: string }>(
        `SELECT provider, account_number, account_name
         FROM redaction_rh.payout_methods
         WHERE collaborator_id = $1 AND kind = 'mobile_money' AND active = true
         ORDER BY is_default DESC, updated_at DESC
         LIMIT 1`,
        [w.collaborator_id],
      );
      pm = fallbackRes.rows[0];
    }

    const network = pm ? maishapayNetworkForProvider(pm.provider) : null;
    const phoneE164 = pm ? normalizeDrcE164Msisdn(pm.account_number) : null;
    if (!pm || !network || !phoneE164) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        status: 'error',
        message: 'Moyen Mobile Money absent ou numéro non congolais (+243) pour ce collaborateur.',
      };
    }

    const currentAmountMinor = BigInt(w.amount_minor);
    const targetAmountMinor = approvedAmountMinor && approvedAmountMinor > BigInt(0) && approvedAmountMinor <= currentAmountMinor
      ? approvedAmountMinor
      : currentAmountMinor;
    if (targetAmountMinor > currentAmountMinor) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Le montant partiel ne peut pas dépasser le retrait demandé.' };
    }

    const resolvedAmount = await resolveDisbursementAmount(targetAmountMinor, w.currency, mpSettings);
    if (!resolvedAmount.ok) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: resolvedAmount.message };
    }

    const reference = `WAB-MP-${w.id.replace(/-/g, '').slice(0, 12).toUpperCase()}-V${w.version}`;
    const nextVersion = w.version + 1;
    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET requested_amount_minor = COALESCE(requested_amount_minor, amount_minor),
           amount_minor = $2,
           payout_method_id = COALESCE($9::uuid, payout_method_id),
           status = 'processing',
           payout_provider = 'maishapay',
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
        reference,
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
      [actorEmail, 'withdrawal_mp_init', w.collaborator_id, w.id],
    );
    await client.query('COMMIT');

    prepared = {
      withdrawalId: w.id,
      reference,
      disbursedCurrency: resolvedAmount.disbursedCurrency,
      disbursedAmountMinor: resolvedAmount.disbursedAmountMinor,
      network,
      phoneE164,
      customerFullName: pm.account_name || w.full_name,
      customerEmail: w.email || actorEmail,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const callbackUrl = `${maishapayCallbackBaseUrl()}/api/redaction/rh/retraits/webhook/maishapay`;
  const apiRes = await initializeMaishaPayPayout(
    {
      mode: mpSettings.mode,
      publicApiKey: mpSettings.publicApiKey,
      secretApiKey: mpSettings.secretApiKey,
    },
    {
      reference: prepared!.reference,
      amountMinor: prepared!.disbursedAmountMinor,
      currency: prepared!.disbursedCurrency,
      network: prepared!.network!,
      phoneE164: prepared!.phoneE164,
      customerFullName: prepared!.customerFullName,
      customerEmail: prepared!.customerEmail,
      motif: `Retrait RH Wab-infos (${formatMinorToDecimalString(prepared!.disbursedAmountMinor)} ${prepared!.disbursedCurrency})`,
      callbackUrl,
    },
  );

  const settleClient = await db().connect();
  try {
    await settleClient.query('BEGIN');
    if (apiRes.normalizedStatus === 'paid') {
      await finalizeMaishaPayWithdrawal(settleClient, prepared!.withdrawalId, 'paid', {
        actorEmail,
        providerPayoutId: apiRes.transactionId || prepared!.reference,
        providerStatus: apiRes.rawStatus,
        decidedNote: note || `Payé via MaishaPay (${providerLabel('mobile_money', prepared!.network!.toLowerCase())} ${maskAccount(prepared!.phoneE164)})`,
      });
      await settleClient.query('COMMIT');
      return { ok: true, status: 'paid', message: 'Retrait exécuté et confirmé par MaishaPay.' };
    }
    if (apiRes.normalizedStatus === 'failed') {
      // Restaure le retrait en pending afin que l’admin puisse voir l’erreur sans pénaliser le collaborateur.
      await finalizeMaishaPayWithdrawal(settleClient, prepared!.withdrawalId, 'failed', {
        actorEmail,
        providerPayoutId: apiRes.transactionId || prepared!.reference,
        providerStatus: apiRes.rawStatus,
        providerError: apiRes.message,
        reopenPending: true,
      });
      await settleClient.query('COMMIT');
      return { ok: false, status: 'error', message: `MaishaPay : ${apiRes.message}` };
    }
    await settleClient.query(
      `UPDATE redaction_rh.withdrawals
       SET provider_payout_id = COALESCE($2::varchar, provider_payout_id),
           provider_status = $3::varchar,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [prepared!.withdrawalId, apiRes.transactionId || prepared!.reference, apiRes.rawStatus],
    );
    await settleClient.query('COMMIT');
    return { ok: true, status: 'processing', message: 'Transfert envoyé à MaishaPay (en attente de confirmation).' };
  } catch (err) {
    await settleClient.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    settleClient.release();
  }
}

export async function syncMaishaPayWithdrawal(
  withdrawalId: string,
  actorEmail = 'system@maishapay',
): Promise<SasPayActionResult> {
  const client = await db().connect();
  try {
    const res = await client.query<{
      id: string;
      status: string;
      payout_provider: string | null;
      provider_payout_id: string | null;
    }>(
      `SELECT id, status, payout_provider, provider_payout_id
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
    if (!row.provider_payout_id) return { ok: false, status: 'processing', message: 'Référence MaishaPay absente.' };

    const mpSettings = await resolveMaishaPaySettings();
    const creds = await getMaishaPayCredentialsForMode(mpSettings?.mode);
    if (!creds) return { ok: false, status: 'processing', message: 'Clés MaishaPay non configurées.' };

    const isRef = row.provider_payout_id.startsWith('WAB-MP-');
    const check = await checkMaishaPayTransaction(creds, {
      transactionId: row.provider_payout_id,
      useRef: isRef,
    });
    if (check.normalizedStatus === 'pending') {
      return { ok: true, status: 'processing', message: 'Toujours en cours chez MaishaPay.' };
    }

    await client.query('BEGIN');
    const settled = await finalizeMaishaPayWithdrawal(
      client,
      row.id,
      check.normalizedStatus === 'paid' ? 'paid' : 'failed',
      {
        actorEmail,
        providerPayoutId: check.transactionId || row.provider_payout_id,
        providerStatus: check.rawStatus,
        providerError: check.normalizedStatus === 'failed' ? check.message : null,
        reopenPending: check.normalizedStatus === 'failed',
      },
    );
    await client.query('COMMIT');
    return {
      ok: true,
      status: settled.status === 'paid' ? 'paid' : 'pending',
      message: settled.status === 'paid' ? 'Retrait confirmé payé par MaishaPay.' : `Échec MaishaPay : ${check.message}`,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function processMaishaPayPayoutWebhook(
  body: unknown,
): Promise<{ status: number; ok: boolean; handled: boolean }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 200, ok: true, handled: false };
  }
  const payload = body as Record<string, unknown>;
  const rawTxId = payload.transactionId ? String(payload.transactionId).trim() : '';
  const rawRef = payload.originatingTransactionId
    ? String(payload.originatingTransactionId).trim()
    : payload.transactionReference
      ? String(payload.transactionReference).trim()
      : '';
  if (!rawTxId && !rawRef) return { status: 200, ok: true, handled: false };

  const client = await db().connect();
  try {
    const res = await client.query<{
      id: string;
      status: string;
      provider_payout_id: string | null;
    }>(
      `SELECT id, status, provider_payout_id
       FROM redaction_rh.withdrawals
       WHERE payout_provider = 'maishapay'
         AND (($1 <> '' AND provider_payout_id = $1) OR ($2 <> '' AND provider_payout_id = $2))
       LIMIT 1`,
      [rawTxId, rawRef],
    );
    const row = res.rows[0];
    if (!row) return { status: 200, ok: true, handled: false };
    if (isTerminalStatus(row.status)) return { status: 200, ok: true, handled: true };

    const creds = await getMaishaPayCredentialsForMode();
    if (!creds) return { status: 503, ok: false, handled: false };

    const verifyId = rawTxId || row.provider_payout_id || rawRef;
    const check = await checkMaishaPayTransaction(creds, {
      transactionId: verifyId,
      useRef: !rawTxId && verifyId.startsWith('WAB-MP-'),
    });
    if (check.normalizedStatus === 'pending') {
      return { status: 200, ok: true, handled: false };
    }

    await client.query('BEGIN');
    await finalizeMaishaPayWithdrawal(
      client,
      row.id,
      check.normalizedStatus === 'paid' ? 'paid' : 'failed',
      {
        actorEmail: 'webhook@maishapay',
        providerPayoutId: check.transactionId || rawTxId || row.provider_payout_id,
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

export async function syncMaishaPayProcessingWithdrawals(withdrawalIds: string[]): Promise<boolean> {
  if (!withdrawalIds.length) return false;
  let changed = false;
  for (const id of withdrawalIds.slice(0, 5)) {
    const res = await syncMaishaPayWithdrawal(id).catch(() => null);
    if (res && res.status !== 'processing') {
      changed = true;
    }
  }
  return changed;
}
