import 'server-only';
import type { PoolClient } from 'pg';
import { kinshasaToday } from './activities';
import { queueRhNotification } from './database';
import type { RhCurrency } from './money';

function isTerminalStatus(status: string): boolean {
  return status === 'paid' || status === 'rejected' || status === 'cancelled';
}

function buildPaymentReference(prefix: string, transactionId: string | null, withdrawalId: string): string {
  const clean = (transactionId || withdrawalId).replace(/[^0-9A-Za-z_-]/g, '').slice(0, 60);
  return `${prefix}-${clean}`;
}

/**
 * Finalise de façon atomique un retrait `processing` vers `paid` ou retour `pending`/`rejected`.
 * Enregistre la date de paiement (exigée par la contrainte CHECK SQL), l'audit RH et la notification sans montants.
 */
export async function settleGatewayWithdrawal(
  client: PoolClient,
  withdrawalId: string,
  outcome: 'paid' | 'failed',
  opts: {
    provider: 'maishapay' | 'pawapay';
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
  const prefix = opts.provider === 'pawapay' ? 'PAWAPAY' : 'MAISHAPAY';

  if (outcome === 'paid') {
    const ref = buildPaymentReference(prefix, txId, row.id);
    const today = kinshasaToday();
    const defaultNote = opts.provider === 'pawapay'
      ? 'Payé automatiquement via pawaPay Mobile Money'
      : 'Payé automatiquement via MaishaPay Mobile Money';
    const note = (opts.decidedNote ?? row.decision_note ?? defaultNote).slice(0, 500);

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
    const shortAction = opts.provider === 'pawapay' ? 'withdrawal_pp_paid' : 'withdrawal_mp_paid';
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
       VALUES ($1, $2, $3, $4)`,
      [opts.actorEmail, shortAction, row.collaborator_id, row.id],
    );
    await queueRhNotification(client, row.collaborator_id, 'retrait_reussi', row.id, nextVersion);
    return { ok: true, status: 'paid', version: nextVersion };
  }

  const nextStatus = opts.reopenPending ? 'pending' : 'rejected';
  const errText = (opts.providerError || `Échec du transfert Mobile Money ${prefix}`).slice(0, 490);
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
  const shortFailAction = `${opts.provider === 'pawapay' ? 'withdrawal_pp' : 'withdrawal_mp'}_${nextStatus === 'pending' ? 'pend' : 'reject'}`;
  await client.query(
    `INSERT INTO redaction_rh.audit_log (actor_email, action, collaborator_id, withdrawal_id)
     VALUES ($1, $2, $3, $4)`,
    [opts.actorEmail, shortFailAction, row.collaborator_id, row.id],
  );
  if (!opts.reopenPending) {
    await queueRhNotification(client, row.collaborator_id, 'retrait_echoue', row.id, nextVersion);
  }
  return { ok: true, status: nextStatus, version: nextVersion };
}
