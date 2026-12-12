import 'server-only';
import { randomUUID } from 'node:crypto';
import { db, queueRhNotification } from './database';
import { kinshasaToday } from './activities';
import { availableAfterAdjustment } from './adjustments';
import type { RhCurrency } from './money';
import { maskAccount, providerLabel } from './payouts';
import { mayReviewWithdrawal } from './withdrawals';
import {
  convertToCdfMinor,
  initializeSasPayPayout,
  isNonFinancialSasPayPing,
  mapSasPayStatus,
  normalizeCdMsisdn,
  saspayNetworkForProvider,
  verifySasPayPayout,
  verifySasPayWebhookSignature,
} from './saspay';
import { resolveSasPaySettings, type ResolvedSasPaySettings } from './saspay-settings';

export interface SasPayActionResult {
  ok: boolean;
  status: 'paid' | 'processing' | 'pending' | 'approved' | 'skipped' | 'error';
  message: string;
  payoutId?: string | null;
  reference?: string | null;
}

function getCredentials(saspay: ResolvedSasPaySettings | null) {
  if (!saspay || !saspay.enabled || !saspay.secretKey) return null;
  return { mode: saspay.mode, secretKey: saspay.secretKey };
}

async function finalizeProcessingWithdrawal(
  withdrawalId: string,
  outcome: 'paid' | 'failed',
  details: {
    payoutId?: string | null;
    reference?: string | null;
    rawStatus?: string | null;
    error?: string | null;
    actor: string;
  }
): Promise<boolean> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const row = await client.query<{ collaborator_id: string; version: number; status: string }>(
      `SELECT collaborator_id, version, status FROM redaction_rh.withdrawals WHERE id=$1 FOR UPDATE`,
      [withdrawalId]
    );
    if (!row.rowCount || row.rows[0].status !== 'processing') {
      await client.query('ROLLBACK');
      return false;
    }
    const personId = row.rows[0].collaborator_id;
    const nextVersion = row.rows[0].version + 1;
    if (outcome === 'paid') {
      const ref = (details.reference || details.payoutId || `SP-${withdrawalId.slice(0, 8)}`).slice(0, 150);
      await client.query(
        `UPDATE redaction_rh.withdrawals
         SET status='paid',
             payment_date=$1::date,
             payment_reference=$2,
             provider_payout_id=COALESCE($3, provider_payout_id),
             provider_status=$4,
             provider_error=NULL,
             version=$5,
             updated_at=now()
         WHERE id=$6`,
        [kinshasaToday(), ref, details.payoutId ?? null, details.rawStatus ?? 'SUCCESS', nextVersion, withdrawalId]
      );
      await client.query(
        `INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,withdrawal_id) VALUES ($1,$2,$3,$4)`,
        [details.actor, 'withdrawal_saspay_paid', personId, withdrawalId]
      );
      await queueRhNotification(client, personId, 'retrait_reussi', withdrawalId, nextVersion);
    } else {
      await client.query(
        `UPDATE redaction_rh.withdrawals
         SET status='approved',
             provider_payout_id=COALESCE($1, provider_payout_id),
             provider_status=$2,
             provider_error=$3,
             version=$4,
             updated_at=now()
         WHERE id=$5`,
        [details.payoutId ?? null, details.rawStatus ?? 'FAILED', (details.error ?? 'Échec SasPay').slice(0, 500), nextVersion, withdrawalId]
      );
      await client.query(
        `INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,withdrawal_id) VALUES ($1,$2,$3,$4)`,
        [details.actor, 'withdrawal_saspay_failed', personId, withdrawalId]
      );
      await queueRhNotification(client, personId, 'retrait_echoue', withdrawalId, nextVersion);
    }
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Tente le paiement automatique Mobile Money juste après création d'un retrait collaborateur.
 * Si une règle (USD sans conversion, plafond, opérateur, etc.) n'est pas remplie,
 * le retrait reste simplement en attente (`pending`) pour traitement Finance.
 */
export async function attemptAutoSasPayPayout(withdrawalId: string): Promise<SasPayActionResult> {
  const saspay = await resolveSasPaySettings().catch(() => null);
  const credentials = getCredentials(saspay);
  if (!saspay || !credentials || !saspay.autoPayoutEnabled) {
    return { ok: false, status: 'skipped', message: 'Paiement automatique désactivé.' };
  }

  let claim: {
    idempotencyKey: string;
    cdfMinor: bigint;
    network: NonNullable<ReturnType<typeof saspayNetworkForProvider>>;
    msisdn: string;
    firstName: string;
    lastName: string;
    currency: RhCurrency;
    requesterEmail: string;
    collaboratorId: string;
    version: number;
  } | null = null;

  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const res = await client.query<{
      id: string;
      collaborator_id: string;
      requester_email: string;
      currency: RhCurrency;
      amount_minor: string;
      method: string;
      status: string;
      payout_method_id: string | null;
      version: number;
      first_name: string;
      last_name: string;
      pm_kind: string | null;
      provider: string | null;
      account_number: string | null;
      pm_currency: string | null;
      pm_active: boolean | null;
    }>(
      `SELECT w.id,w.collaborator_id,w.requester_email,w.currency,w.amount_minor::text,w.method,w.status,w.payout_method_id,w.version,
              c.first_name,c.last_name,
              pm.kind AS pm_kind,pm.provider,pm.account_number,pm.currency AS pm_currency,pm.active AS pm_active
       FROM redaction_rh.withdrawals w
       JOIN redaction_rh.collaborators c ON c.id=w.collaborator_id
       LEFT JOIN redaction_rh.payout_methods pm ON pm.id=w.payout_method_id AND pm.collaborator_id=w.collaborator_id
       WHERE w.id=$1
       FOR UPDATE OF w`,
      [withdrawalId]
    );
    const w = res.rows[0];
    if (!w || w.status !== 'pending' || w.method !== 'mobile_money' || !w.payout_method_id || !w.pm_active || w.pm_kind !== 'mobile_money') {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Retrait non éligible au paiement automatique.' };
    }
    if (w.currency === 'USD' && !saspay.allowUsdToCdf) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Auto-paiement restreint aux retraits en CDF.' };
    }
    const network = w.provider ? saspayNetworkForProvider(w.provider) : null;
    const msisdn = w.account_number ? normalizeCdMsisdn(w.account_number) : null;
    if (!network || !msisdn) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Opérateur ou numéro Mobile Money non pris en charge par SasPay.' };
    }

    const { cdfMinor, rateUsed } = convertToCdfMinor(BigInt(w.amount_minor), w.currency, saspay.usdToCdfRate);
    if (saspay.autoMaxPerWithdrawalCdfMinor !== null && cdfMinor > saspay.autoMaxPerWithdrawalCdfMinor) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'skipped', message: 'Montant supérieur au plafond automatique par retrait.' };
    }
    if (saspay.autoMaxDailyCdfMinor !== null) {
      const daily = await client.query<{ total: string }>(
        `SELECT COALESCE(SUM(COALESCE(disbursed_amount_minor, amount_minor)), 0)::text AS total
         FROM redaction_rh.withdrawals
         WHERE collaborator_id=$1 AND auto_disbursed=true AND status IN ('processing','paid')
           AND created_at >= date_trunc('day', now())`,
        [w.collaborator_id]
      );
      const usedToday = BigInt(daily.rows[0]?.total ?? '0');
      if (usedToday + cdfMinor > saspay.autoMaxDailyCdfMinor) {
        await client.query('ROLLBACK');
        return { ok: false, status: 'skipped', message: 'Plafond journalier de paiement automatique atteint.' };
      }
    }

    const nextVersion = w.version + 1;
    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET status='processing',
           payout_provider='saspay',
           provider_status='INITIALIZING',
           provider_error=NULL,
           disbursed_currency='CDF',
           disbursed_amount_minor=$1,
           fx_rate_used=$2,
           auto_disbursed=true,
           version=$3,
           updated_at=now()
       WHERE id=$4`,
      [cdfMinor.toString(), rateUsed, nextVersion, withdrawalId]
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,withdrawal_id) VALUES ($1,$2,$3,$4)`,
      [w.requester_email, 'withdrawal_saspay_auto_init', w.collaborator_id, withdrawalId]
    );
    await client.query('COMMIT');
    claim = {
      idempotencyKey: withdrawalId,
      cdfMinor,
      network,
      msisdn,
      firstName: w.first_name,
      lastName: w.last_name,
      currency: w.currency,
      requesterEmail: w.requester_email,
      collaboratorId: w.collaborator_id,
      version: nextVersion,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const init = await initializeSasPayPayout(credentials, {
    idempotencyKey: claim.idempotencyKey,
    amountMinorCdf: claim.cdfMinor,
    network: claim.network,
    msisdn: claim.msisdn,
    firstName: claim.firstName,
    lastName: claim.lastName,
    description: `Retrait RH Wab-infos (${withdrawalId.slice(0, 8)})`,
  });

  if (init.normalizedStatus === 'paid') {
    await finalizeProcessingWithdrawal(withdrawalId, 'paid', {
      payoutId: init.payoutId,
      reference: init.reference,
      rawStatus: init.rawStatus,
      actor: 'saspay-auto',
    });
    return {
      ok: true,
      status: 'paid',
      message: 'Paiement Mobile Money crédité avec succès.',
      payoutId: init.payoutId,
      reference: init.reference,
    };
  }

  if (init.ok) {
    await db().query(
      `UPDATE redaction_rh.withdrawals
       SET provider_payout_id=COALESCE($1, provider_payout_id), provider_status=$2, updated_at=now()
       WHERE id=$3 AND status='processing'`,
      [init.payoutId, init.rawStatus ?? 'PENDING', withdrawalId]
    );
    return {
      ok: true,
      status: 'processing',
      message: 'Paiement Mobile Money envoyé, confirmation en cours…',
      payoutId: init.payoutId,
      reference: init.reference,
    };
  }

  // En cas de rejet immédiat, on remet en pending pour traitement manuel Finance sans perte de solde,
  // et sans exposer de détail technique au collaborateur.
  const rollbackClient = await db().connect();
  try {
    await rollbackClient.query('BEGIN');
    await rollbackClient.query(
      `UPDATE redaction_rh.withdrawals
       SET status='pending',
           provider_status=$1,
           provider_error=$2,
           auto_disbursed=false,
           version=version+1,
           updated_at=now()
       WHERE id=$3 AND status='processing'`,
      [init.rawStatus ?? 'FAILED', (init.error ?? 'Échec SasPay').slice(0, 500), withdrawalId]
    );
    await rollbackClient.query(
      `INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,withdrawal_id) VALUES ($1,$2,$3,$4)`,
      ['saspay-auto', 'withdrawal_saspay_auto_revert', claim.collaboratorId, withdrawalId]
    );
    await rollbackClient.query('COMMIT');
  } catch (error) {
    await rollbackClient.query('ROLLBACK');
    throw error;
  } finally {
    rollbackClient.release();
  }
  return { ok: false, status: 'pending', message: 'Demande enregistrée et transmise à la Finance pour validation.' };
}

/** Paiement 1-clic (total ou partiel) déclenché par un responsable Finance. */
export async function adminPayViaSasPay(
  withdrawalId: string,
  version: number,
  actorEmail: string,
  partialAmountMinor?: string | null,
  note = '',
  payoutMethodIdOverride?: string | null
): Promise<SasPayActionResult> {
  const saspay = await resolveSasPaySettings().catch(() => null);
  const credentials = getCredentials(saspay);
  if (!saspay || !credentials) {
    return { ok: false, status: 'error', message: 'SasPay n’est pas activé ou configuré dans Paramètres RH.' };
  }

  let claim: {
    idempotencyKey: string;
    cdfMinor: bigint;
    network: NonNullable<ReturnType<typeof saspayNetworkForProvider>>;
    msisdn: string;
    firstName: string;
    lastName: string;
    previousStatus: string;
    collaboratorId: string;
  } | null = null;

  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const res = await client.query<{
      collaborator_id: string;
      requester_email: string;
      currency: RhCurrency;
      amount_minor: string;
      method: string;
      status: string;
      payout_method_id: string | null;
      payout_label: string | null;
      version: number;
      first_name: string;
      last_name: string;
      pm_kind: string | null;
      provider: string | null;
      account_number: string | null;
      pm_currency: string | null;
      pm_active: boolean | null;
      linked_email: string | null;
    }>(
      `SELECT w.collaborator_id,w.requester_email,w.currency,w.amount_minor::text,w.method,w.status,w.payout_method_id,w.payout_label,w.version,
              c.first_name,c.last_name,
              pm.kind AS pm_kind,pm.provider,pm.account_number,pm.currency AS pm_currency,pm.active AS pm_active,
              (SELECT l.account_email FROM redaction_rh.account_links l WHERE l.collaborator_id=c.id LIMIT 1) AS linked_email
       FROM redaction_rh.withdrawals w
       JOIN redaction_rh.collaborators c ON c.id=w.collaborator_id AND NOT c.archived
       LEFT JOIN redaction_rh.payout_methods pm ON pm.id=w.payout_method_id AND pm.collaborator_id=w.collaborator_id
       WHERE w.id=$1
       FOR UPDATE OF w`,
      [withdrawalId]
    );
    const w = res.rows[0];
    if (!w || w.version !== version || !['pending', 'approved'].includes(w.status)) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Demande modifiée entre-temps ou déjà traitée.' };
    }
    if (!mayReviewWithdrawal(actorEmail, w.requester_email, w.linked_email)) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Impossible de traiter votre propre retrait ou un dossier non lié.' };
    }
    if (w.method !== 'mobile_money') {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Le paiement SasPay ne concerne que les retraits Mobile Money.' };
    }

    let chosenMethodId = w.payout_method_id;
    let chosenLabel = w.payout_label;
    let chosenProvider = w.provider;
    let chosenNumber = w.account_number;
    let chosenActive = w.pm_active === true && w.pm_kind === 'mobile_money';

    if ((!chosenActive || !chosenMethodId) && payoutMethodIdOverride) {
      const overrideRes = await client.query<{ id: string; kind: 'mobile_money' | 'bank'; provider: string; account_number: string; active: boolean }>(
        `SELECT id, kind, provider, account_number, active FROM redaction_rh.payout_methods WHERE id=$1 AND collaborator_id=$2`,
        [payoutMethodIdOverride, w.collaborator_id]
      );
      const ov = overrideRes.rows[0];
      if (ov && ov.active && ov.kind === 'mobile_money') {
        chosenMethodId = ov.id;
        chosenProvider = ov.provider;
        chosenNumber = ov.account_number;
        chosenLabel = `${providerLabel(ov.kind, ov.provider)} · ${maskAccount(ov.account_number)}`;
        chosenActive = true;
      }
    }

    if (!chosenMethodId || !chosenActive) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Une destination Mobile Money active du collaborateur est requise.' };
    }
    if (w.currency === 'USD' && !saspay.allowUsdToCdf) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Activez la conversion USD → CDF dans Paramètres SasPay pour payer un retrait USD.' };
    }
    const network = chosenProvider ? saspayNetworkForProvider(chosenProvider) : null;
    const msisdn = chosenNumber ? normalizeCdMsisdn(chosenNumber) : null;
    if (!network || !msisdn) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Opérateur ou numéro Mobile Money non pris en charge par SasPay (M-Pesa, Airtel, Orange).' };
    }

    const originalMinor = BigInt(w.amount_minor);
    const effectiveMinor = partialAmountMinor ? BigInt(partialAmountMinor) : originalMinor;
    if (effectiveMinor <= BigInt(0) || effectiveMinor > originalMinor) {
      await client.query('ROLLBACK');
      return { ok: false, status: 'error', message: 'Montant partiel invalide.' };
    }
    const isPartial = effectiveMinor < originalMinor;
    const { cdfMinor, rateUsed } = convertToCdfMinor(effectiveMinor, w.currency, saspay.usdToCdfRate);
    const nextVersion = w.version + 1;

    await client.query(
      `UPDATE redaction_rh.withdrawals
       SET status='processing',
           payout_method_id=$8,
           payout_label=$9,
           requested_amount_minor=CASE WHEN $1::boolean THEN COALESCE(requested_amount_minor, amount_minor) ELSE requested_amount_minor END,
           amount_minor=$2,
           decision_note=CASE WHEN length($3)>0 THEN $3 ELSE decision_note END,
           payout_provider='saspay',
           provider_status='INITIALIZING',
           provider_error=NULL,
           disbursed_currency='CDF',
           disbursed_amount_minor=$4,
           fx_rate_used=$5,
           auto_disbursed=false,
           version=$6,
           updated_at=now()
       WHERE id=$7`,
      [isPartial, effectiveMinor.toString(), note.trim(), cdfMinor.toString(), rateUsed, nextVersion, withdrawalId, chosenMethodId, chosenLabel]
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,withdrawal_id) VALUES ($1,$2,$3,$4)`,
      [actorEmail, isPartial ? 'withdrawal_saspay_partial_init' : 'withdrawal_saspay_init', w.collaborator_id, withdrawalId]
    );
    await client.query('COMMIT');
    claim = {
      idempotencyKey: `${withdrawalId}-v${nextVersion}`,
      cdfMinor,
      network,
      msisdn,
      firstName: w.first_name,
      lastName: w.last_name,
      previousStatus: w.status,
      collaboratorId: w.collaborator_id,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const init = await initializeSasPayPayout(credentials, {
    idempotencyKey: claim.idempotencyKey,
    amountMinorCdf: claim.cdfMinor,
    network: claim.network,
    msisdn: claim.msisdn,
    firstName: claim.firstName,
    lastName: claim.lastName,
    description: `Retrait RH Wab-infos (${withdrawalId.slice(0, 8)})`,
  });

  if (init.normalizedStatus === 'paid') {
    await finalizeProcessingWithdrawal(withdrawalId, 'paid', {
      payoutId: init.payoutId,
      reference: init.reference,
      rawStatus: init.rawStatus,
      actor: actorEmail,
    });
    return {
      ok: true,
      status: 'paid',
      message: 'Paiement SasPay confirmé et enregistré.',
      payoutId: init.payoutId,
      reference: init.reference,
    };
  }

  if (init.ok) {
    await db().query(
      `UPDATE redaction_rh.withdrawals
       SET provider_payout_id=COALESCE($1, provider_payout_id), provider_status=$2, updated_at=now()
       WHERE id=$3 AND status='processing'`,
      [init.payoutId, init.rawStatus ?? 'PENDING', withdrawalId]
    );
    return {
      ok: true,
      status: 'processing',
      message: 'Paiement SasPay lancé, en attente de confirmation opérateur.',
      payoutId: init.payoutId,
      reference: init.reference,
    };
  }

  // Si SasPay rejette immédiatement la requête avant tout envoi opérateur (ex: payout_not_enabled, 403, 401, 422),
  // on remet le retrait à son statut précédent sans alarmer le collaborateur, et on affiche le motif exact à Finance.
  const preDispatchRejection =
    !init.payoutId &&
    (init.httpStatus === 400 ||
      init.httpStatus === 401 ||
      init.httpStatus === 403 ||
      init.httpStatus === 422 ||
      init.errorCode === 'network_error');

  if (preDispatchRejection) {
    const revertClient = await db().connect();
    try {
      await revertClient.query('BEGIN');
      await revertClient.query(
        `UPDATE redaction_rh.withdrawals
         SET status=$1,
             amount_minor=COALESCE(requested_amount_minor, amount_minor),
             provider_status=$2,
             provider_error=$3,
             version=version+1,
             updated_at=now()
         WHERE id=$4 AND status='processing'`,
        [claim.previousStatus, init.rawStatus ?? 'FAILED', (init.error ?? 'Échec SasPay.').slice(0, 500), withdrawalId]
      );
      await revertClient.query(
        `INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,withdrawal_id) VALUES ($1,$2,$3,$4)`,
        [actorEmail, 'withdrawal_saspay_rejected_init', claim.collaboratorId, withdrawalId]
      );
      await revertClient.query('COMMIT');
    } catch (err) {
      await revertClient.query('ROLLBACK');
      throw err;
    } finally {
      revertClient.release();
    }
    return { ok: false, status: 'error', message: init.error ?? 'Le paiement SasPay a été refusé.' };
  }

  await finalizeProcessingWithdrawal(withdrawalId, 'failed', {
    payoutId: init.payoutId,
    rawStatus: init.rawStatus ?? 'FAILED',
    error: init.error ?? 'Échec SasPay.',
    actor: actorEmail,
  });
  return { ok: false, status: 'approved', message: init.error ?? 'Le paiement SasPay a échoué.' };
}

/** Interroge GET /payouts/{id}/verify/ pour un retrait bloqué en `processing`. */
export async function syncSasPayPayout(withdrawalId: string, actorEmail: string): Promise<SasPayActionResult> {
  const saspay = await resolveSasPaySettings().catch(() => null);
  const credentials = getCredentials(saspay);
  if (!credentials) {
    return { ok: false, status: 'error', message: 'SasPay n’est pas activé ou configuré.' };
  }
  const row = await db().query<{ status: string; provider_payout_id: string | null }>(
    `SELECT status, provider_payout_id FROM redaction_rh.withdrawals WHERE id=$1`,
    [withdrawalId]
  );
  if (!row.rowCount) return { ok: false, status: 'error', message: 'Retrait introuvable.' };
  if (row.rows[0].status !== 'processing' || !row.rows[0].provider_payout_id) {
    return { ok: false, status: 'error', message: 'Aucun paiement SasPay en cours pour ce retrait.' };
  }
  const check = await verifySasPayPayout(credentials, row.rows[0].provider_payout_id);
  if (check.normalizedStatus === 'paid') {
    await finalizeProcessingWithdrawal(withdrawalId, 'paid', {
      payoutId: check.payoutId,
      reference: check.reference,
      rawStatus: check.rawStatus,
      actor: actorEmail,
    });
    return { ok: true, status: 'paid', message: 'Paiement confirmé par SasPay.', payoutId: check.payoutId, reference: check.reference };
  }
  if (check.normalizedStatus === 'failed') {
    await finalizeProcessingWithdrawal(withdrawalId, 'failed', {
      payoutId: check.payoutId,
      rawStatus: check.rawStatus,
      error: check.error,
      actor: actorEmail,
    });
    return { ok: false, status: 'approved', message: check.error ?? 'Paiement refusé par l’opérateur.' };
  }
  return { ok: true, status: 'processing', message: 'Toujours en attente de confirmation opérateur.', payoutId: check.payoutId };
}

/** Synchronise silencieusement les retraits en cours (`processing`) d'un collaborateur lors du suivi temps réel. */
export async function syncCollaboratorProcessingWithdrawals(withdrawalIds: string[]): Promise<boolean> {
  if (!withdrawalIds.length) return false;
  const res = await db().query<{ id: string }>(
    `SELECT id FROM redaction_rh.withdrawals
     WHERE id = ANY($1::uuid[]) AND status='processing' AND payout_provider='saspay' AND provider_payout_id IS NOT NULL
     LIMIT 3`,
    [withdrawalIds]
  );
  if (!res.rowCount) return false;
  let changed = false;
  for (const row of res.rows) {
    const outcome = await syncSasPayPayout(row.id, 'saspay-auto').catch(() => null);
    if (outcome && outcome.status !== 'processing' && outcome.status !== 'error') {
      changed = true;
    }
  }
  return changed;
}

/** Traite un webhook SasPay signé (`X-Webhook-Signature`, `X-Webhook-Timestamp`). */
export async function processSasPayWebhook(
  rawBody: string,
  signature: string | null,
  timestamp: string | null
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const saspay = await resolveSasPaySettings().catch(() => null);
  const secret = saspay
    ? saspay.webhookSecret || (saspay.mode === 'sandbox' ? saspay.sandboxWebhookSecret : saspay.liveWebhookSecret)
    : '';
  const hasSecret = secret.trim().length > 0;
  const sigValid = hasSecret && verifySasPayWebhookSignature(rawBody, signature, timestamp, secret);
  if (!sigValid) {
    // Lors de l'enregistrement de l'URL dans le dashboard SasPay (ping initial ou avant saisie du secret),
    // on renvoie 200 OK en lecture seule sans jamais modifier aucun retrait.
    if (!hasSecret || isNonFinancialSasPayPing(rawBody)) {
      return { statusCode: 200, body: { ok: true, ignored: hasSecret ? 'ping' : 'secret_not_configured' } };
    }
    return { statusCode: 401, body: { error: 'Signature webhook invalide.' } };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return { statusCode: 400, body: { error: 'Payload JSON invalide.' } };
  }

  const event = String(parsed.event ?? parsed.type ?? '');
  const data = (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
    ? parsed.data
    : parsed) as Record<string, unknown>;
  const payoutId =
    typeof data.payout_id === 'string'
      ? data.payout_id
      : typeof data.id === 'string'
        ? data.id
        : typeof data.settlement_id === 'string'
          ? data.settlement_id
          : null;
  if (!payoutId) return { statusCode: 200, body: { ok: true, ignored: 'no_payout_id' } };

  const match = await db().query<{ id: string; status: string }>(
    `SELECT id, status FROM redaction_rh.withdrawals WHERE payout_provider='saspay' AND provider_payout_id=$1 LIMIT 1`,
    [payoutId]
  );
  if (!match.rowCount) return { statusCode: 200, body: { ok: true, ignored: 'unknown_payout' } };
  const withdrawal = match.rows[0];
  if (withdrawal.status !== 'processing') {
    return { statusCode: 200, body: { ok: true, alreadyHandled: true } };
  }

  const normalized =
    event.endsWith('.success') || event.endsWith('.completed')
      ? 'paid'
      : event.endsWith('.failed') || event.endsWith('.cancelled')
        ? 'failed'
        : mapSasPayStatus(data.status);

  if (normalized === 'paid') {
    const ref =
      typeof data.operator_reference === 'string'
        ? data.operator_reference
        : typeof data.reference === 'string'
          ? data.reference
          : payoutId;
    await finalizeProcessingWithdrawal(withdrawal.id, 'paid', {
      payoutId,
      reference: ref,
      rawStatus: String(data.status ?? 'SUCCESS'),
      actor: 'saspay-webhook',
    });
    return { statusCode: 200, body: { ok: true, status: 'paid' } };
  }

  if (normalized === 'failed') {
    const errText =
      typeof data.failure_reason === 'string'
        ? data.failure_reason
        : typeof data.message === 'string'
          ? data.message
          : 'Paiement refusé par l’opérateur Mobile Money.';
    await finalizeProcessingWithdrawal(withdrawal.id, 'failed', {
      payoutId,
      rawStatus: String(data.status ?? 'FAILED'),
      error: errText,
      actor: 'saspay-webhook',
    });
    return { statusCode: 200, body: { ok: true, status: 'failed' } };
  }

  return { statusCode: 200, body: { ok: true, status: 'pending' } };
}

/**
 * Notifie les collaborateurs ayant encore un solde positif que des fonds sont disponibles
 * au retrait (ex. après un retrait partiel suivi d'un réapprovisionnement).
 */
export async function notifyCollaboratorsFundsAvailable(actorEmail: string): Promise<{ notified: number }> {
  const client = await db().connect();
  let notified = 0;
  const batchId = randomUUID();
  const batchVersion = Math.max(1, Math.floor(Date.now() / 1000) % 2_000_000_000);
  try {
    await client.query('BEGIN');
    const candidates = await client.query<{
      collaboratorId: string;
      currency: RhCurrency;
      opening: string | null;
      throughMonth: string | null;
      validated: string;
      adjustmentCredits: string;
      adjustmentDebits: string;
      reserved: string;
      paid: string;
    }>(
      `SELECT c.id AS "collaboratorId", currencies.currency,
        o.amount_minor::text AS opening, to_char(o.through_month,'YYYY-MM') AS "throughMonth",
        COALESCE((SELECT SUM(r.amount_minor) FROM redaction_rh.remunerations r WHERE r.collaborator_id=c.id AND r.currency=currencies.currency AND r.status='validated' AND r.period>o.through_month),0)::text AS validated,
        COALESCE((SELECT SUM(a.amount_minor) FROM redaction_rh.balance_adjustments a WHERE a.collaborator_id=c.id AND a.currency=currencies.currency AND a.status='validated' AND a.direction='credit'),0)::text AS "adjustmentCredits",
        COALESCE((SELECT SUM(a.amount_minor) FROM redaction_rh.balance_adjustments a WHERE a.collaborator_id=c.id AND a.currency=currencies.currency AND a.status='validated' AND a.direction='debit'),0)::text AS "adjustmentDebits",
        COALESCE((SELECT SUM(w.amount_minor) FROM redaction_rh.withdrawals w WHERE w.collaborator_id=c.id AND w.currency=currencies.currency AND w.status IN ('pending','approved','processing')),0)::text AS reserved,
        COALESCE((SELECT SUM(w.amount_minor) FROM redaction_rh.withdrawals w WHERE w.collaborator_id=c.id AND w.currency=currencies.currency AND w.status='paid'),0)::text AS paid
      FROM redaction_rh.collaborators c
      JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
      CROSS JOIN (VALUES ('CDF'),('USD')) AS currencies(currency)
      LEFT JOIN redaction_rh.opening_balances o ON o.collaborator_id=c.id AND o.currency=currencies.currency
      WHERE NOT c.archived`
    );

    const eligible = new Set<string>();
    for (const row of candidates.rows) {
      const avail = availableAfterAdjustment(row);
      if (avail !== null && avail > BigInt(0)) eligible.add(row.collaboratorId);
    }

    for (const collaboratorId of eligible) {
      await queueRhNotification(client, collaboratorId, 'retrait_fonds_disponibles', batchId, batchVersion);
      notified += 1;
    }

    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id)
       SELECT $1::varchar,$2::varchar,l.collaborator_id FROM redaction_rh.account_links l WHERE lower(l.account_email)=lower($3::varchar) LIMIT 1`,
      [actorEmail, 'withdrawal_funds_available_notify', actorEmail]
    );
    await client.query('COMMIT');
    return { notified };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
