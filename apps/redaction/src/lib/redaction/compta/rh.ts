import 'server-only';
import { randomUUID } from 'node:crypto';
import { db, withComptaTransaction } from './database';
import { ComptaError } from './errors';
import { writeComptaAudit } from './audit';
import { getComptaFlags } from './flags';
import { requireComptaPermission } from './authorization';
import { createDraftEntry, findEntryBySource, validateEntry, type EntrySource } from './entries';
import { getAccountMappingMap, requireAccountMapping } from './accounts';
import { requireJournalByCode } from './journals';
import { isValidDate, isValidMonth } from './validation';
import type {
  AccountPurpose,
  ComptaActor,
  ComptaCurrency,
  PayrollBatch,
  PayrollBatchLine,
  RhAdjustment,
  RhOpeningBalance,
  RhReconciliationRow,
  RhRemuneration,
  RhWithdrawal,
} from './types';

const CURRENCIES = new Set<ComptaCurrency>(['CDF', 'USD']);

function requireCurrency(value: unknown): ComptaCurrency {
  if (typeof value !== 'string' || !CURRENCIES.has(value as ComptaCurrency)) {
    throw new ComptaError(400, 'Devise invalide (CDF ou USD).');
  }
  return value as ComptaCurrency;
}

function requireMonth(value: unknown): string {
  if (!isValidMonth(value)) throw new ComptaError(400, 'Mois invalide (format AAAA-MM).');
  return value;
}

function monthBounds(month: string): { start: string; end: string } {
  const [year, monthNumber] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 1));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

export async function requireRhActor(): Promise<ComptaActor> {
  const user = await requireComptaPermission('compta_payroll');
  await requirePayrollEnabled();
  return { id: user.id, email: user.email };
}

async function requirePayrollEnabled(): Promise<void> {
  const flags = await getComptaFlags();
  if (!flags.payrollEnabled) throw new ComptaError(403, 'Intégration RH désactivée. Activez REDACTION_COMPTA_PAYROLL_ENABLED après validation.');
}

function collaboratorName(row: { first_name: string; last_name: string }): string {
  return `${row.first_name} ${row.last_name}`.trim();
}

export async function listRhRemunerations(month: string, currency: ComptaCurrency): Promise<RhRemuneration[]> {
  requireMonth(month);
  const result = await db().query(
    `SELECT r.id, r.collaborator_id AS "collaboratorId", c.first_name, c.last_name,
            to_char(r.period,'YYYY-MM') AS period, r.currency, r.amount_minor::text AS "amountMinor",
            r.status, r.version, r.validated_at::text AS "validatedAt"
       FROM redaction_rh.remunerations r
       JOIN redaction_rh.collaborators c ON c.id=r.collaborator_id
      WHERE r.period=$1::date AND r.currency=$2
      ORDER BY c.last_name, c.first_name, r.id`,
    [`${month}-01`, currency],
  );
  return result.rows.map((row) => ({
    id: row.id,
    collaboratorId: row.collaboratorId,
    collaboratorName: collaboratorName(row),
    period: row.period,
    currency: row.currency,
    amountMinor: row.amountMinor,
    status: row.status,
    version: row.version,
    validatedAt: row.validatedAt,
  }));
}

export async function listRhWithdrawals(from: string, to: string, currency: ComptaCurrency, paidOnly = false): Promise<RhWithdrawal[]> {
  if (!isValidDate(from) || !isValidDate(to) || to < from) throw new ComptaError(400, 'Période de retraits invalide.');
  const params: unknown[] = [from, to, currency];
  let condition = '';
  if (paidOnly) {
    condition = 'AND w.status=\'paid\'';
  }
  const result = await db().query(
    `SELECT w.id, w.collaborator_id AS "collaboratorId", c.first_name, c.last_name,
            w.currency, w.amount_minor::text AS "amountMinor", w.method, w.status,
            to_char(w.payment_date,'YYYY-MM-DD') AS "paymentDate", w.payment_reference AS "paymentReference", w.version
       FROM redaction_rh.withdrawals w
       JOIN redaction_rh.collaborators c ON c.id=w.collaborator_id
      WHERE COALESCE(w.payment_date, w.created_at::date) BETWEEN $1::date AND $2::date
        AND w.currency=$3 ${condition}
      ORDER BY COALESCE(w.payment_date, w.created_at::date), c.last_name, c.first_name
      LIMIT 500`,
    params,
  );
  return result.rows.map((row) => ({
    id: row.id,
    collaboratorId: row.collaboratorId,
    collaboratorName: collaboratorName(row),
    currency: row.currency,
    amountMinor: row.amountMinor,
    method: row.method,
    status: row.status,
    paymentDate: row.paymentDate,
    paymentReference: row.paymentReference,
    version: row.version,
  }));
}

export async function listRhAdjustments(from: string, to: string, currency: ComptaCurrency, validatedOnly = false): Promise<RhAdjustment[]> {
  if (!isValidDate(from) || !isValidDate(to) || to < from) throw new ComptaError(400, 'Période d’ajustements invalide.');
  const result = await db().query(
    `SELECT a.id, a.collaborator_id AS "collaboratorId", c.first_name, c.last_name,
            a.currency, a.direction, a.amount_minor::text AS "amountMinor", a.reason,
            a.status, a.version, a.validated_at::text AS "validatedAt", a.created_at::text AS "createdAt"
       FROM redaction_rh.balance_adjustments a
       JOIN redaction_rh.collaborators c ON c.id=a.collaborator_id
      WHERE COALESCE(a.validated_at, a.created_at) >= $1::date
        AND COALESCE(a.validated_at, a.created_at) < ($2::date + INTERVAL '1 day')
        AND a.currency=$3 ${validatedOnly ? 'AND a.status=\'validated\'' : ''}
      ORDER BY COALESCE(a.validated_at, a.created_at), c.last_name, c.first_name
      LIMIT 500`,
    [from, to, currency],
  );
  return result.rows.map((row) => ({
    id: row.id,
    collaboratorId: row.collaboratorId,
    collaboratorName: collaboratorName(row),
    currency: row.currency,
    direction: row.direction,
    amountMinor: row.amountMinor,
    reason: row.reason,
    status: row.status,
    version: row.version,
    validatedAt: row.validatedAt,
    createdAt: row.createdAt,
  }));
}

export async function listRhOpeningBalances(currency: ComptaCurrency): Promise<RhOpeningBalance[]> {
  const result = await db().query(
    `SELECT o.id, o.collaborator_id AS "collaboratorId", c.first_name, c.last_name,
            o.currency, to_char(o.through_month,'YYYY-MM') AS "throughMonth",
            o.amount_minor::text AS "amountMinor", o.created_at::text AS "createdAt"
       FROM redaction_rh.opening_balances o
       JOIN redaction_rh.collaborators c ON c.id=o.collaborator_id
      WHERE o.currency=$1
      ORDER BY c.last_name, c.first_name
      LIMIT 500`,
    [currency],
  );
  return result.rows.map((row) => ({
    id: row.id,
    collaboratorId: row.collaboratorId,
    collaboratorName: collaboratorName(row),
    currency: row.currency,
    throughMonth: row.throughMonth,
    amountMinor: row.amountMinor,
    createdAt: row.createdAt,
  }));
}

export async function listPayrollBatches(entityId: string): Promise<PayrollBatch[]> {
  const result = await db().query(
    `SELECT b.id, b.entity_id AS "entityId", to_char(b.period,'YYYY-MM') AS period, b.currency, b.status,
            b.entry_id AS "entryId", e.entry_number AS "entryNumber", b.version, b.created_by AS "createdBy",
            b.posted_at::text AS "postedAt", b.posted_by AS "postedBy", b.created_at::text AS "createdAt",
            COALESCE(SUM(l.amount_minor),0)::text AS "totalMinor", COUNT(l.id)::int AS "lineCount"
       FROM redaction_compta.payroll_batches b
       LEFT JOIN redaction_compta.payroll_batch_lines l ON l.batch_id=b.id
       LEFT JOIN redaction_compta.journal_entries e ON e.id=b.entry_id
      WHERE b.entity_id=$1
      GROUP BY b.id, e.entry_number
      ORDER BY b.period DESC, b.created_at DESC`,
    [entityId],
  );
  return result.rows;
}

export async function getPayrollBatch(entityId: string, id: string): Promise<{ batch: PayrollBatch; lines: PayrollBatchLine[] } | null> {
  const batches = await listPayrollBatches(entityId);
  const batch = batches.find((item) => item.id === id);
  if (!batch) return null;
  const result = await db().query(
    `SELECT l.id, l.batch_id AS "batchId", l.remuneration_id AS "remunerationId", l.collaborator_id AS "collaboratorId",
            c.first_name, c.last_name, l.amount_minor::text AS "amountMinor", l.currency, l.source_version AS "sourceVersion"
       FROM redaction_compta.payroll_batch_lines l
       JOIN redaction_rh.collaborators c ON c.id=l.collaborator_id
      WHERE l.batch_id=$1
      ORDER BY c.last_name, c.first_name`,
    [id],
  );
  return {
    batch,
    lines: result.rows.map((row) => ({
      id: row.id,
      batchId: row.batchId,
      remunerationId: row.remunerationId,
      collaboratorId: row.collaboratorId,
      collaboratorName: collaboratorName(row),
      amountMinor: row.amountMinor,
      currency: row.currency,
      sourceVersion: row.sourceVersion,
    })),
  };
}

interface PayrollCandidate {
  id: string;
  collaboratorId: string;
  collaboratorName: string;
  amountMinor: string;
  version: number;
}

async function loadPayrollCandidates(month: string, currency: ComptaCurrency): Promise<PayrollCandidate[]> {
  const result = await db().query(
    `SELECT r.id, r.collaborator_id AS "collaboratorId", c.first_name, c.last_name,
            r.amount_minor::text AS "amountMinor", r.version
       FROM redaction_rh.remunerations r
       JOIN redaction_rh.collaborators c ON c.id=r.collaborator_id
      WHERE r.period=$1::date AND r.currency=$2 AND r.status='validated'
        AND NOT EXISTS (
          SELECT 1 FROM redaction_compta.payroll_batch_lines l
          JOIN redaction_compta.payroll_batches b ON b.id=l.batch_id
          WHERE l.remuneration_id=r.id AND b.status <> 'cancelled'
        )
      ORDER BY c.last_name, c.first_name, r.id`,
    [`${month}-01`, currency],
  );
  return result.rows.map((row) => ({
    id: row.id,
    collaboratorId: row.collaboratorId,
    collaboratorName: collaboratorName(row),
    amountMinor: row.amountMinor,
    version: row.version,
  }));
}

export async function createPayrollBatch(entityId: string, month: string, currency: ComptaCurrency, actor: ComptaActor): Promise<PayrollBatch> {
  await requirePayrollEnabled();
  requireMonth(month);
  requireCurrency(currency);

  const candidates = await loadPayrollCandidates(month, currency);
  if (candidates.length === 0) throw new ComptaError(409, 'Aucune rémunération validée et non encore lotie pour ce mois et cette devise.');

  const expenseAccount = await requireAccountMapping(entityId, 'payroll_expense');
  const payableAccount = await requireAccountMapping(entityId, 'payroll_payable');
  const journal = await requireJournalByCode(entityId, 'PA');
  const batchId = randomUUID();
  const total = candidates.reduce((sum, item) => sum + BigInt(item.amountMinor), BigInt(0));
  if (total <= BigInt(0)) throw new ComptaError(422, 'Le total des rémunérations validées est nul : aucun lot ne peut être créé.');

  await db().query(
    `INSERT INTO redaction_compta.payroll_batches
       (id, entity_id, period, currency, status, created_by)
     VALUES ($1,$2,$3,$4,'draft',$5)`,
    [batchId, entityId, `${month}-01`, currency, actor.email],
  );

  const entryLines: Array<{ accountId: string; label: string | null; debitMinor: string; creditMinor: string }> = [
    { accountId: expenseAccount, label: `Paie ${month} — ${candidates.length} collaborateur(s)`, debitMinor: total.toString(), creditMinor: '0' },
  ];
  if (candidates.length <= 199) {
    for (const item of candidates) {
      entryLines.push({ accountId: payableAccount, label: `Rémunération ${item.collaboratorName}`, debitMinor: '0', creditMinor: item.amountMinor });
    }
  } else {
    entryLines.push({ accountId: payableAccount, label: `Rémunérations ${month} — ${candidates.length} collaborateur(s)`, debitMinor: '0', creditMinor: total.toString() });
  }

  let entryId: string;
  try {
    const created = await createDraftEntry(entityId, {
      entryDate: `${month}-01`,
      journalId: journal.id,
      currency,
      description: `Paie ${month} — ${candidates.length} collaborateur(s)`,
      reference: `PAIE-${month}-${currency}`,
      lines: entryLines,
    }, actor, { type: 'rh_payroll', id: batchId, version: 1 });
    entryId = created.id;
  } catch (error) {
    await db().query('DELETE FROM redaction_compta.payroll_batches WHERE id=$1', [batchId]).catch(() => undefined);
    throw error;
  }

  try {
    await withComptaTransaction(async (client) => {
      for (const item of candidates) {
        await client.query(
          `INSERT INTO redaction_compta.payroll_batch_lines
             (id, batch_id, remuneration_id, collaborator_id, amount_minor, currency, source_version)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [randomUUID(), batchId, item.id, item.collaboratorId, item.amountMinor, currency, item.version],
        );
      }
      await client.query(
        'UPDATE redaction_compta.payroll_batches SET entry_id=$2, updated_at=now() WHERE id=$1',
        [batchId, entryId],
      );
      await writeComptaAudit(client, {
        entityId,
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'payroll_batch_create',
        objectType: 'payroll_batch',
        objectId: batchId,
        after: { month, currency, totalMinor: total.toString(), lines: candidates.length, entryId },
      });
    });
  } catch (error) {
    await db().query('DELETE FROM redaction_compta.journal_entries WHERE id=$1', [entryId]).catch(() => undefined);
    await db().query('DELETE FROM redaction_compta.payroll_batches WHERE id=$1', [batchId]).catch(() => undefined);
    throw error;
  }

  const batches = await listPayrollBatches(entityId);
  const batch = batches.find((item) => item.id === batchId);
  if (!batch) throw new ComptaError(500, 'Lot de paie introuvable après création.');
  const flags = await getComptaFlags();
  if (flags.autoPostPayroll) return postPayrollBatch(entityId, batchId, actor, { allowSelfValidation: true });
  return batch;
}

export async function postPayrollBatch(entityId: string, id: string, actor: ComptaActor, options: { allowSelfValidation?: boolean } = {}): Promise<PayrollBatch> {
  const result = await db().query(
    'SELECT id, status, entry_id FROM redaction_compta.payroll_batches WHERE id=$1 AND entity_id=$2 FOR UPDATE',
    [id, entityId],
  );
  const batch = result.rows[0];
  if (!batch) throw new ComptaError(404, 'Lot de paie introuvable.');
  if (batch.status !== 'draft') throw new ComptaError(422, 'Seul un lot de paie en brouillon peut être validé.');
  if (!batch.entry_id) throw new ComptaError(422, 'Le lot de paie n’a pas d’écriture associée.');

  await validateEntry(entityId, batch.entry_id, actor, options);
  await withComptaTransaction(async (client) => {
    await client.query(
      `UPDATE redaction_compta.payroll_batches
          SET status='posted', posted_at=now(), posted_by=$3, version=version+1, updated_at=now()
        WHERE id=$1 AND entity_id=$2`,
      [id, entityId, actor.email],
    );
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'payroll_batch_post',
      objectType: 'payroll_batch',
      objectId: id,
      after: { status: 'posted', entryId: batch.entry_id },
    });
  });
  const batches = await listPayrollBatches(entityId);
  const updated = batches.find((item) => item.id === id);
  if (!updated) throw new ComptaError(500, 'Lot de paie introuvable après validation.');
  return updated;
}

function withdrawalJournalCode(method: string): string {
  if (method === 'mobile_money') return 'MM';
  if (method === 'virement') return 'BQ';
  if (method === 'especes') return 'CA';
  return 'OD';
}

function withdrawalPurpose(method: string): AccountPurpose {
  if (method === 'mobile_money') return 'withdrawal_mobile_money';
  if (method === 'virement') return 'withdrawal_bank';
  if (method === 'especes') return 'withdrawal_cash';
  return 'withdrawal_other';
}

export async function createWithdrawalProposal(entityId: string, withdrawalId: string, actor: ComptaActor): Promise<{ entryId: string; existing: boolean }> {
  await requirePayrollEnabled();
  const withdrawalResult = await db().query(
    `SELECT w.id, w.currency, w.amount_minor::text AS "amountMinor", w.method, w.status,
            to_char(w.payment_date,'YYYY-MM-DD') AS "paymentDate", w.payment_reference AS "paymentReference",
            w.version, c.first_name, c.last_name
       FROM redaction_rh.withdrawals w
       JOIN redaction_rh.collaborators c ON c.id=w.collaborator_id
      WHERE w.id=$1`,
    [withdrawalId],
  );
  const withdrawal = withdrawalResult.rows[0];
  if (!withdrawal) throw new ComptaError(404, 'Retrait RH introuvable.');
  if (withdrawal.status !== 'paid') throw new ComptaError(422, 'Seul un retrait payé peut être comptabilisé.');
  if (!withdrawal.paymentDate) throw new ComptaError(422, 'Le retrait payé n’a pas de date de paiement.');

  const existing = await findEntryBySource(entityId, 'rh_withdrawal', withdrawalId);
  if (existing) return { entryId: existing.id, existing: true };

  const payable = await requireAccountMapping(entityId, 'payroll_payable');
  const settlement = await requireAccountMapping(entityId, withdrawalPurpose(withdrawal.method));
  const journal = await requireJournalByCode(entityId, withdrawalJournalCode(withdrawal.method));
  const label = `Règlement retrait RH — ${collaboratorName(withdrawal)}`;
  const created = await createDraftEntry(entityId, {
    entryDate: withdrawal.paymentDate,
    journalId: journal.id,
    currency: requireCurrency(withdrawal.currency),
    description: label,
    reference: withdrawal.paymentReference || `RH-${withdrawal.id.slice(0, 8).toUpperCase()}`,
    lines: [
      { accountId: payable, label: label, debitMinor: withdrawal.amountMinor, creditMinor: '0' },
      { accountId: settlement, label: label, debitMinor: '0', creditMinor: withdrawal.amountMinor },
    ],
  }, actor, { type: 'rh_withdrawal', id: withdrawal.id, version: withdrawal.version });

  await withComptaTransaction(async (client) => {
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'rh_withdrawal_propose',
      objectType: 'journal_entry',
      objectId: created.id,
      after: { withdrawalId, method: withdrawal.method, amountMinor: withdrawal.amountMinor },
    });
  });

  const flags = await getComptaFlags();
  if (flags.autoPostPayments) {
    await validateEntry(entityId, created.id, actor, { allowSelfValidation: true });
  }
  return { entryId: created.id, existing: false };
}

export async function createAdjustmentProposal(entityId: string, adjustmentId: string, actor: ComptaActor): Promise<{ entryId: string; existing: boolean }> {
  await requirePayrollEnabled();
  const result = await db().query(
    `SELECT a.id, a.currency, a.direction, a.amount_minor::text AS "amountMinor", a.reason, a.status,
            a.version, a.validated_at::text AS "validatedAt", a.created_at::text AS "createdAt",
            c.first_name, c.last_name
       FROM redaction_rh.balance_adjustments a
       JOIN redaction_rh.collaborators c ON c.id=a.collaborator_id
      WHERE a.id=$1`,
    [adjustmentId],
  );
  const adjustment = result.rows[0];
  if (!adjustment) throw new ComptaError(404, 'Ajustement RH introuvable.');
  if (adjustment.status !== 'validated') throw new ComptaError(422, 'Seul un ajustement validé peut être comptabilisé.');

  const existing = await findEntryBySource(entityId, 'rh_adjustment', adjustmentId);
  if (existing) return { entryId: existing.id, existing: true };

  const payable = await requireAccountMapping(entityId, 'payroll_payable');
  const charge = await requireAccountMapping(entityId, 'adjustment_charge');
  const journal = await requireJournalByCode(entityId, 'OD');
  const date = (adjustment.validatedAt || adjustment.createdAt || '').slice(0, 10);
  if (!isValidDate(date)) throw new ComptaError(422, 'Date de validation de l’ajustement invalide.');
  const label = `Ajustement RH ${adjustment.direction} — ${collaboratorName(adjustment)} : ${adjustment.reason}`.slice(0, 500);
  const lines = adjustment.direction === 'credit'
    ? [
        { accountId: charge, label, debitMinor: adjustment.amountMinor, creditMinor: '0' },
        { accountId: payable, label, debitMinor: '0', creditMinor: adjustment.amountMinor },
      ]
    : [
        { accountId: payable, label, debitMinor: adjustment.amountMinor, creditMinor: '0' },
        { accountId: charge, label, debitMinor: '0', creditMinor: adjustment.amountMinor },
      ];

  const created = await createDraftEntry(entityId, {
    entryDate: date,
    journalId: journal.id,
    currency: requireCurrency(adjustment.currency),
    description: label,
    reference: `AJUST-${adjustment.id.slice(0, 8).toUpperCase()}`,
    lines,
  }, actor, { type: 'rh_adjustment', id: adjustment.id, version: adjustment.version });

  await withComptaTransaction(async (client) => {
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'rh_adjustment_propose',
      objectType: 'journal_entry',
      objectId: created.id,
      after: { adjustmentId, direction: adjustment.direction, amountMinor: adjustment.amountMinor },
    });
  });
  return { entryId: created.id, existing: false };
}

export async function createOpeningProposal(entityId: string, openingId: string, actor: ComptaActor): Promise<{ entryId: string; existing: boolean }> {
  await requirePayrollEnabled();
  const result = await db().query(
    `SELECT o.id, o.currency, o.amount_minor::text AS "amountMinor",
            to_char(o.through_month,'YYYY-MM-DD') AS "throughMonth", c.first_name, c.last_name
       FROM redaction_rh.opening_balances o
       JOIN redaction_rh.collaborators c ON c.id=o.collaborator_id
      WHERE o.id=$1`,
    [openingId],
  );
  const opening = result.rows[0];
  if (!opening) throw new ComptaError(404, 'Solde initial RH introuvable.');

  const existing = await findEntryBySource(entityId, 'rh_opening', openingId);
  if (existing) return { entryId: existing.id, existing: true };

  if (BigInt(opening.amountMinor) <= BigInt(0)) throw new ComptaError(422, 'Le solde initial est nul : aucune écriture à proposer.');
  const payable = await requireAccountMapping(entityId, 'payroll_payable');
  const openingAccount = await requireAccountMapping(entityId, 'opening_balance');
  const journal = await requireJournalByCode(entityId, 'OD');
  const label = `Reprise solde initial RH — ${collaboratorName(opening)}`;
  const created = await createDraftEntry(entityId, {
    entryDate: opening.throughMonth,
    journalId: journal.id,
    currency: requireCurrency(opening.currency),
    description: label,
    reference: `REPRISE-${opening.id.slice(0, 8).toUpperCase()}`,
    lines: [
      { accountId: openingAccount, label, debitMinor: opening.amountMinor, creditMinor: '0' },
      { accountId: payable, label, debitMinor: '0', creditMinor: opening.amountMinor },
    ],
  }, actor, { type: 'rh_opening', id: opening.id, version: 1 });

  await withComptaTransaction(async (client) => {
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'rh_opening_propose',
      objectType: 'journal_entry',
      objectId: created.id,
      after: { openingId, amountMinor: opening.amountMinor },
    });
  });
  return { entryId: created.id, existing: false };
}

export async function getRhReconciliation(entityId: string, month: string, currency: ComptaCurrency): Promise<RhReconciliationRow[]> {
  requireMonth(month);
  requireCurrency(currency);
  const { start, end } = monthBounds(month);
  const payable = await getAccountMappingMap(entityId);
  const payableAccount = payable.payroll_payable ?? null;

  const rhPayroll = (await db().query(
    `SELECT COALESCE(SUM(amount_minor),0)::text AS total, COUNT(*)::int AS count
       FROM redaction_rh.remunerations
      WHERE period=$1::date AND currency=$2 AND status='validated'`,
    [`${month}-01`, currency],
  )).rows[0];
  const rhWithdrawal = (await db().query(
    `SELECT COALESCE(SUM(amount_minor),0)::text AS total, COUNT(*)::int AS count
       FROM redaction_rh.withdrawals
      WHERE status='paid' AND currency=$2
        AND COALESCE(payment_date, created_at::date) >= $1::date
        AND COALESCE(payment_date, created_at::date) < ($3::date)`,
    [start, currency, end],
  )).rows[0];
  const rhAdjustment = (await db().query(
    `SELECT
        COALESCE(SUM(CASE WHEN direction='credit' THEN amount_minor ELSE -amount_minor END),0)::text AS total,
        COUNT(*)::int AS count
       FROM redaction_rh.balance_adjustments
      WHERE status='validated' AND currency=$2
        AND COALESCE(validated_at, created_at) >= $1::date
        AND COALESCE(validated_at, created_at) < $3::date`,
    [start, currency, end],
  )).rows[0];
  const rhOpening = (await db().query(
    `SELECT COALESCE(SUM(amount_minor),0)::text AS total, COUNT(*)::int AS count
       FROM redaction_rh.opening_balances
      WHERE currency=$2 AND through_month <= $1::date`,
    [start, currency],
  )).rows[0];

  const compta = payableAccount ? (await db().query(
    `SELECT e.source_type,
            COALESCE(SUM(CASE WHEN l.account_id=$2 THEN l.credit_minor - l.debit_minor ELSE 0 END),0)::text AS net,
            COUNT(DISTINCT e.id)::int AS count
       FROM redaction_compta.journal_entries e
       JOIN redaction_compta.journal_lines l ON l.entry_id=e.id
      WHERE e.entity_id=$1 AND e.currency=$3
        AND e.status IN ('posted','reversed')
        AND e.entry_date >= $4::date AND e.entry_date < $5::date
        AND e.source_type IN ('rh_payroll','rh_withdrawal','rh_adjustment','rh_opening')
      GROUP BY e.source_type`,
    [entityId, payableAccount, currency, start, end],
  )).rows : [];
  const comptaMap = new Map<string, { net: string; count: number }>();
  for (const row of compta) comptaMap.set(row.source_type, { net: row.net, count: row.count });

  const comptaOpening = payableAccount ? (await db().query(
    `SELECT COALESCE(SUM(CASE WHEN l.account_id=$2 THEN l.credit_minor - l.debit_minor ELSE 0 END),0)::text AS net,
            COUNT(DISTINCT e.id)::int AS count
       FROM redaction_compta.journal_entries e
       JOIN redaction_compta.journal_lines l ON l.entry_id=e.id
      WHERE e.entity_id=$1 AND e.currency=$3
        AND e.status IN ('posted','reversed')
        AND e.entry_date < $4::date
        AND e.source_type='rh_opening'`,
    [entityId, payableAccount, currency, end],
  )).rows[0] : { net: '0', count: 0 };

  const unpostedPayroll = (await db().query(
    `SELECT COUNT(*)::int AS count
       FROM redaction_rh.remunerations r
      WHERE r.period=$1::date AND r.currency=$2 AND r.status='validated'
        AND NOT EXISTS (
          SELECT 1 FROM redaction_compta.payroll_batch_lines l
          JOIN redaction_compta.payroll_batches b ON b.id=l.batch_id
          WHERE l.remuneration_id=r.id AND b.status='posted'
        )`,
    [`${month}-01`, currency],
  )).rows[0].count;
  const unpostedWithdrawal = (await db().query(
    `SELECT COUNT(*)::int AS count
       FROM redaction_rh.withdrawals w
      WHERE w.status='paid' AND w.currency=$2
        AND COALESCE(w.payment_date, w.created_at::date) >= $1::date
        AND COALESCE(w.payment_date, w.created_at::date) < $3::date
        AND NOT EXISTS (
          SELECT 1 FROM redaction_compta.journal_entries e
          WHERE e.entity_id=$4 AND e.source_type='rh_withdrawal' AND e.source_id=w.id::text
            AND e.status IN ('posted','reversed')
        )`,
    [start, currency, end, entityId],
  )).rows[0].count;
  const unpostedAdjustment = (await db().query(
    `SELECT COUNT(*)::int AS count
       FROM redaction_rh.balance_adjustments a
      WHERE a.status='validated' AND a.currency=$2
        AND COALESCE(a.validated_at, a.created_at) >= $1::date
        AND COALESCE(a.validated_at, a.created_at) < $3::date
        AND NOT EXISTS (
          SELECT 1 FROM redaction_compta.journal_entries e
          WHERE e.entity_id=$4 AND e.source_type='rh_adjustment' AND e.source_id=a.id::text
            AND e.status IN ('posted','reversed')
        )`,
    [start, currency, end, entityId],
  )).rows[0].count;
  const unpostedOpening = (await db().query(
    `SELECT COUNT(*)::int AS count
       FROM redaction_rh.opening_balances o
      WHERE o.currency=$2 AND o.through_month <= $1::date
        AND NOT EXISTS (
          SELECT 1 FROM redaction_compta.journal_entries e
          WHERE e.entity_id=$4 AND e.source_type='rh_opening' AND e.source_id=o.id::text
            AND e.status IN ('posted','reversed')
        )`,
    [start, currency, entityId],
  )).rows[0].count;

  const unpostedCounts: Record<RhReconciliationRow['sourceType'], number> = {
    rh_payroll: unpostedPayroll,
    rh_withdrawal: unpostedWithdrawal,
    rh_adjustment: unpostedAdjustment,
    rh_opening: unpostedOpening,
  };
  const rows: RhReconciliationRow[] = [];
  const add = (
    sourceType: RhReconciliationRow['sourceType'],
    label: string,
    rhTotal: string,
    rhCount: number,
    comptaNet: string,
    comptaCount: number,
    sign: 1 | -1 = 1,
  ) => {
    const comptaTotal = (BigInt(comptaNet) * BigInt(sign)).toString();
    const difference = (BigInt(rhTotal) - BigInt(comptaTotal)).toString();
    rows.push({
      sourceType,
      label,
      rhTotalMinor: rhTotal,
      comptaTotalMinor: comptaTotal,
      differenceMinor: difference,
      rhCount,
      comptaCount,
      unpostedCount: unpostedCounts[sourceType] ?? 0,
      balanced: difference === '0',
    });
  };

  add('rh_payroll', 'Paie (rémunérations validées)', rhPayroll.total, rhPayroll.count, comptaMap.get('rh_payroll')?.net ?? '0', comptaMap.get('rh_payroll')?.count ?? 0);
  add('rh_withdrawal', 'Retraits payés', rhWithdrawal.total, rhWithdrawal.count, comptaMap.get('rh_withdrawal')?.net ?? '0', comptaMap.get('rh_withdrawal')?.count ?? 0, -1);
  add('rh_adjustment', 'Ajustements validés (net)', rhAdjustment.total, rhAdjustment.count, comptaMap.get('rh_adjustment')?.net ?? '0', comptaMap.get('rh_adjustment')?.count ?? 0);
  add('rh_opening', 'Soldes initiaux repris', rhOpening.total, rhOpening.count, comptaOpening.net, comptaOpening.count);
  return rows;
}
