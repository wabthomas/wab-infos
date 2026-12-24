import 'server-only';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { db, withComptaTransaction } from './database';
import { ComptaError } from './errors';
import { writeComptaAudit } from './audit';
import { getComptaFlags } from './flags';
import { buildEntryNumber, validateEntryInput, type ValidatedEntry } from './rules';
import { isUuid, isValidDate, kinshasaToday, normalizeText } from './validation';
import type { ComptaActor, ComptaAuditRow, ComptaEntry, ComptaEntryDetail, ComptaLine, ComptaSourceType } from './types';

const ENTRY_COLUMNS = `e.id, e.entity_id AS "entityId", e.journal_id AS "journalId", j.code AS "journalCode", j.label AS "journalLabel",
  e.entry_number AS "entryNumber", to_char(e.entry_date,'YYYY-MM-DD') AS "entryDate", e.period_id AS "periodId",
  e.description, e.reference, e.source_type AS "sourceType", e.source_id AS "sourceId", e.source_version AS "sourceVersion",
  e.status, e.currency, e.total_debit_minor::text AS "totalDebitMinor", e.total_credit_minor::text AS "totalCreditMinor",
  e.created_by AS "createdBy", e.created_by_id AS "createdById", e.posted_at::text AS "postedAt", e.posted_by AS "postedBy",
  e.reversal_of AS "reversalOf", e.reversed_by AS "reversedBy", e.version, e.created_at::text AS "createdAt"`;

const LINE_COLUMNS = `l.id, l.entry_id AS "entryId", l.line_no AS "lineNo", l.account_id AS "accountId", a.code AS "accountCode", a.label AS "accountLabel",
  l.label, l.debit_minor::text AS "debitMinor", l.credit_minor::text AS "creditMinor", l.currency,
  l.fx_rate::text AS "fxRate", l.amount_functional_minor::text AS "amountFunctionalMinor",
  l.third_party_id AS "thirdPartyId", l.cost_center_id AS "costCenterId", l.tax_code_id AS "taxCodeId",
  to_char(l.due_date,'YYYY-MM-DD') AS "dueDate", l.is_reconciled AS "isReconciled"`;

const ENTRY_STATUSES = new Set(['draft', 'posted', 'reversed', 'void']);

async function findPeriod(client: PoolClient, entityId: string, date: string): Promise<{ id: string; status: string } | null> {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const result = await client.query(
    'SELECT id, status FROM redaction_compta.periods WHERE entity_id=$1 AND year=$2 AND month=$3',
    [entityId, year, month],
  );
  return result.rows[0] ?? null;
}

async function requireOpenPeriod(client: PoolClient, entityId: string, date: string): Promise<string> {
  const period = await findPeriod(client, entityId, date);
  if (!period) throw new ComptaError(422, 'Aucune période comptable pour cette date.');
  if (period.status !== 'open') throw new ComptaError(423, 'Période comptable fermée.');
  return period.id;
}

async function requireJournal(client: PoolClient, entityId: string, journalId: string): Promise<{ id: string; code: string; isActive: boolean }> {
  const result = await client.query(
    'SELECT id, code, is_active AS "isActive" FROM redaction_compta.journals WHERE id=$1 AND entity_id=$2',
    [journalId, entityId],
  );
  const journal = result.rows[0];
  if (!journal) throw new ComptaError(422, 'Journal introuvable.');
  if (!journal.isActive) throw new ComptaError(422, 'Journal inactif.');
  return journal;
}

async function requireActiveAccounts(client: PoolClient, entityId: string, accountIds: string[]): Promise<void> {
  const unique = [...new Set(accountIds)];
  const result = await client.query(
    'SELECT id FROM redaction_compta.accounts WHERE entity_id=$1 AND id = ANY($2::uuid[]) AND is_active',
    [entityId, unique],
  );
  if (result.rows.length !== unique.length) {
    throw new ComptaError(422, 'Un ou plusieurs comptes sont introuvables ou inactifs.');
  }
}

async function insertLines(client: PoolClient, entryId: string, lines: ValidatedEntry['lines'], currency: ValidatedEntry['currency']): Promise<void> {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    await client.query(
      `INSERT INTO redaction_compta.journal_lines
         (id, entry_id, line_no, account_id, label, debit_minor, credit_minor, currency, third_party_id, cost_center_id, tax_code_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        randomUUID(),
        entryId,
        index + 1,
        line.accountId,
        line.label,
        line.debitMinor.toString(),
        line.creditMinor.toString(),
        currency,
        line.thirdPartyId,
        line.costCenterId,
        line.taxCodeId,
      ],
    );
  }
}

async function nextEntryNumber(client: PoolClient, entityId: string, journalCode: string, year: number): Promise<string> {
  await client.query(
    `INSERT INTO redaction_compta.sequences (entity_id, scope, scope_key, year, last_value)
     VALUES ($1,'journal',$2,$3,0)
     ON CONFLICT (entity_id, scope, scope_key, year) DO NOTHING`,
    [entityId, journalCode, year],
  );
  const result = await client.query(
    `UPDATE redaction_compta.sequences
        SET last_value = last_value + 1
      WHERE entity_id=$1 AND scope='journal' AND scope_key=$2 AND year=$3
      RETURNING last_value`,
    [entityId, journalCode, year],
  );
  return buildEntryNumber(journalCode, year, Number(result.rows[0].last_value));
}

export async function listEntries(
  entityId: string,
  filters: { status?: string; journalId?: string; from?: string; to?: string; limit?: number } = {},
): Promise<ComptaEntry[]> {
  const params: unknown[] = [entityId];
  const conditions = ['e.entity_id=$1'];
  if (filters.status) {
    if (!ENTRY_STATUSES.has(filters.status)) throw new ComptaError(400, 'Statut d’écriture invalide.');
    params.push(filters.status);
    conditions.push(`e.status=$${params.length}`);
  }
  if (filters.journalId) {
    if (!isUuid(filters.journalId)) throw new ComptaError(400, 'Journal invalide.');
    params.push(filters.journalId);
    conditions.push(`e.journal_id=$${params.length}`);
  }
  if (filters.from) {
    if (!isValidDate(filters.from)) throw new ComptaError(400, 'Date de début invalide.');
    params.push(filters.from);
    conditions.push(`e.entry_date >= $${params.length}`);
  }
  if (filters.to) {
    if (!isValidDate(filters.to)) throw new ComptaError(400, 'Date de fin invalide.');
    params.push(filters.to);
    conditions.push(`e.entry_date <= $${params.length}`);
  }
  const limit = Math.min(Math.max(Number(filters.limit) || 100, 1), 200);
  params.push(limit);
  const result = await db().query(
    `SELECT ${ENTRY_COLUMNS}
       FROM redaction_compta.journal_entries e
       JOIN redaction_compta.journals j ON j.id=e.journal_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY e.entry_date DESC, e.entry_number DESC
      LIMIT $${params.length}`,
    params,
  );
  return result.rows;
}

export async function findEntryBySource(entityId: string, sourceType: ComptaSourceType, sourceId: string): Promise<ComptaEntry | null> {
  const result = await db().query(
    `SELECT ${ENTRY_COLUMNS}
       FROM redaction_compta.journal_entries e
       JOIN redaction_compta.journals j ON j.id=e.journal_id
      WHERE e.entity_id=$1 AND e.source_type=$2 AND e.source_id=$3
      ORDER BY e.created_at DESC
      LIMIT 1`,
    [entityId, sourceType, sourceId],
  );
  return (result.rows[0] as ComptaEntry | undefined) ?? null;
}

export async function getEntry(entityId: string, id: string): Promise<ComptaEntryDetail | null> {
  const entryResult = await db().query(
    `SELECT ${ENTRY_COLUMNS}
       FROM redaction_compta.journal_entries e
       JOIN redaction_compta.journals j ON j.id=e.journal_id
      WHERE e.id=$1 AND e.entity_id=$2`,
    [id, entityId],
  );
  const entry = entryResult.rows[0] as ComptaEntry | undefined;
  if (!entry) return null;
  const linesResult = await db().query(
    `SELECT ${LINE_COLUMNS}
       FROM redaction_compta.journal_lines l
       JOIN redaction_compta.accounts a ON a.id=l.account_id
      WHERE l.entry_id=$1
      ORDER BY l.line_no`,
    [id],
  );
  return { entry, lines: linesResult.rows as ComptaLine[] };
}

export interface EntrySource {
  type: ComptaSourceType;
  id: string;
  version: number;
}

export async function createDraftEntry(entityId: string, input: unknown, actor: ComptaActor, source?: EntrySource): Promise<{ id: string }> {
  const validation = validateEntryInput(input);
  if (!validation.ok) throw new ComptaError(400, validation.error);
  const entry = validation.entry;
  const id = randomUUID();

  await withComptaTransaction(async (client) => {
    const periodId = await requireOpenPeriod(client, entityId, entry.entryDate);
    await requireJournal(client, entityId, entry.journalId);
    await requireActiveAccounts(client, entityId, entry.lines.map((line) => line.accountId));

    await client.query(
      `INSERT INTO redaction_compta.journal_entries
         (id, entity_id, journal_id, entry_number, entry_date, period_id, description, reference, source_type, source_id, source_version, status, currency, total_debit_minor, total_credit_minor, created_by, created_by_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'draft',$12,$13,$14,$15,$16)`,
      [
        id,
        entityId,
        entry.journalId,
        `DRAFT-${id.slice(0, 8).toUpperCase()}`,
        entry.entryDate,
        periodId,
        entry.description,
        entry.reference,
        source?.type ?? 'manual',
        source?.id ?? null,
        source?.version ?? 1,
        entry.currency,
        entry.totalDebitMinor.toString(),
        entry.totalCreditMinor.toString(),
        actor.email,
        actor.id,
      ],
    );
    await insertLines(client, id, entry.lines, entry.currency);
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'entry_create',
      objectType: 'journal_entry',
      objectId: id,
      after: { status: 'draft', totalDebitMinor: entry.totalDebitMinor.toString(), totalCreditMinor: entry.totalCreditMinor.toString() },
    });
  });

  return { id };
}

export async function updateDraftEntry(entityId: string, id: string, input: unknown, actor: ComptaActor): Promise<{ id: string }> {
  const validation = validateEntryInput(input);
  if (!validation.ok) throw new ComptaError(400, validation.error);
  const entry = validation.entry;

  await withComptaTransaction(async (client) => {
    const locked = await client.query(
      'SELECT id, status FROM redaction_compta.journal_entries WHERE id=$1 AND entity_id=$2 FOR UPDATE',
      [id, entityId],
    );
    if (!locked.rowCount) throw new ComptaError(404, 'Écriture introuvable.');
    if (locked.rows[0].status !== 'draft') throw new ComptaError(422, 'Seul un brouillon peut être modifié.');

    const periodId = await requireOpenPeriod(client, entityId, entry.entryDate);
    await requireJournal(client, entityId, entry.journalId);
    await requireActiveAccounts(client, entityId, entry.lines.map((line) => line.accountId));

    await client.query('DELETE FROM redaction_compta.journal_lines WHERE entry_id=$1', [id]);
    await client.query(
      `UPDATE redaction_compta.journal_entries
          SET journal_id=$2, entry_date=$3, period_id=$4, description=$5, reference=$6, currency=$7,
              total_debit_minor=$8, total_credit_minor=$9, version=version+1, updated_at=now()
        WHERE id=$1`,
      [
        id,
        entry.journalId,
        entry.entryDate,
        periodId,
        entry.description,
        entry.reference,
        entry.currency,
        entry.totalDebitMinor.toString(),
        entry.totalCreditMinor.toString(),
      ],
    );
    await insertLines(client, id, entry.lines, entry.currency);
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'entry_update',
      objectType: 'journal_entry',
      objectId: id,
      after: { status: 'draft', totalDebitMinor: entry.totalDebitMinor.toString(), totalCreditMinor: entry.totalCreditMinor.toString() },
    });
  });

  return { id };
}

export async function deleteDraftEntry(entityId: string, id: string, actor: ComptaActor): Promise<{ ok: true }> {
  await withComptaTransaction(async (client) => {
    const locked = await client.query(
      'SELECT id, status FROM redaction_compta.journal_entries WHERE id=$1 AND entity_id=$2 FOR UPDATE',
      [id, entityId],
    );
    if (!locked.rowCount) throw new ComptaError(404, 'Écriture introuvable.');
    if (locked.rows[0].status !== 'draft') throw new ComptaError(422, 'Seul un brouillon peut être supprimé.');
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'entry_delete',
      objectType: 'journal_entry',
      objectId: id,
      before: { status: 'draft' },
    });
    await client.query('DELETE FROM redaction_compta.journal_entries WHERE id=$1', [id]);
  });
  return { ok: true };
}

export async function validateEntry(entityId: string, id: string, actor: ComptaActor, options: { allowSelfValidation?: boolean } = {}): Promise<{ id: string; entryNumber: string }> {
  const flags = await getComptaFlags();
  return withComptaTransaction(async (client) => {
    const locked = await client.query(
      `SELECT e.id, e.status, e.created_by, e.currency, e.total_debit_minor::text AS "totalDebitMinor", e.total_credit_minor::text AS "totalCreditMinor",
              j.id AS journal_id, j.code AS journal_code, j.is_active AS journal_active,
              p.status AS period_status, p.year
         FROM redaction_compta.journal_entries e
         JOIN redaction_compta.journals j ON j.id=e.journal_id
         JOIN redaction_compta.periods p ON p.id=e.period_id
        WHERE e.id=$1 AND e.entity_id=$2
        FOR UPDATE OF e`,
      [id, entityId],
    );
    const entry = locked.rows[0];
    if (!entry) throw new ComptaError(404, 'Écriture introuvable.');
    if (entry.status !== 'draft') throw new ComptaError(422, 'Cette écriture n’est plus un brouillon.');
    if (entry.period_status !== 'open') throw new ComptaError(423, 'Période comptable fermée.');
    if (!entry.journal_active) throw new ComptaError(422, 'Journal inactif.');
    if (String(entry.created_by).toLowerCase() === actor.email.toLowerCase() && !flags.allowSelfValidation && !options.allowSelfValidation) {
      throw new ComptaError(403, 'Vous ne pouvez pas valider votre propre écriture. Demandez une seconde validation.');
    }

    const totals = await client.query(
      `SELECT COUNT(*)::int AS count,
              COALESCE(SUM(l.debit_minor),0)::text AS debit,
              COALESCE(SUM(l.credit_minor),0)::text AS credit,
              COUNT(*) FILTER (WHERE a.is_active = false)::int AS inactive
         FROM redaction_compta.journal_lines l
         JOIN redaction_compta.accounts a ON a.id=l.account_id
        WHERE l.entry_id=$1`,
      [id],
    );
    const lineTotals = totals.rows[0];
    if (lineTotals.count < 2) throw new ComptaError(422, 'Une écriture validée doit comporter au moins deux lignes.');
    if (lineTotals.inactive > 0) throw new ComptaError(422, 'Une écriture validée ne peut pas utiliser un compte inactif.');
    if (BigInt(lineTotals.debit) !== BigInt(lineTotals.credit) || BigInt(lineTotals.debit) <= BigInt(0)) {
      throw new ComptaError(422, 'L’écriture n’est pas équilibrée.');
    }

    const entryNumber = await nextEntryNumber(client, entityId, entry.journal_code, Number(entry.year));
    await client.query(
      `UPDATE redaction_compta.journal_entries
          SET status='posted', entry_number=$2, posted_at=now(), posted_by=$3,
              total_debit_minor=$4, total_credit_minor=$5, version=version+1, updated_at=now()
        WHERE id=$1`,
      [id, entryNumber, actor.email, lineTotals.debit, lineTotals.credit],
    );
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'entry_validate',
      objectType: 'journal_entry',
      objectId: id,
      before: { status: 'draft' },
      after: { status: 'posted', entryNumber },
    });
    return { id, entryNumber };
  });
}

export async function reverseEntry(entityId: string, id: string, reason: unknown, actor: ComptaActor): Promise<{ id: string; reversalOf: string }> {
  const motif = normalizeText(reason, 500);
  if (!motif) throw new ComptaError(400, 'Motif de contre-passation obligatoire (500 caractères maximum).');
  const today = kinshasaToday();

  return withComptaTransaction(async (client) => {
    const locked = await client.query(
      `SELECT e.id, e.status, e.journal_id, j.code AS journal_code, j.is_active AS journal_active,
              e.entry_number, e.entry_date, e.description, e.reference, e.currency,
              e.total_debit_minor::text AS total_debit, e.total_credit_minor::text AS total_credit,
              e.created_by, e.created_by_id
         FROM redaction_compta.journal_entries e
         JOIN redaction_compta.journals j ON j.id=e.journal_id
        WHERE e.id=$1 AND e.entity_id=$2
        FOR UPDATE OF e`,
      [id, entityId],
    );
    const original = locked.rows[0];
    if (!original) throw new ComptaError(404, 'Écriture introuvable.');
    if (original.status !== 'posted') throw new ComptaError(422, 'Seule une écriture validée peut être contre-passée.');
    if (!original.journal_active) throw new ComptaError(422, 'Journal inactif.');

    const periodId = await requireOpenPeriod(client, entityId, today);
    const linesResult = await client.query(
      `SELECT account_id, label, debit_minor::text AS debit, credit_minor::text AS credit,
              currency, third_party_id, cost_center_id, tax_code_id, to_char(due_date,'YYYY-MM-DD') AS due_date
         FROM redaction_compta.journal_lines
        WHERE entry_id=$1
        ORDER BY line_no`,
      [id],
    );
    if ((linesResult.rowCount ?? 0) < 2) throw new ComptaError(422, 'L’écriture d’origine ne peut pas être contre-passée.');

    const reversalId = randomUUID();
    const entryNumber = await nextEntryNumber(client, entityId, original.journal_code, Number(today.slice(0, 4)));
    await client.query(
      `INSERT INTO redaction_compta.journal_entries
         (id, entity_id, journal_id, entry_number, entry_date, period_id, description, reference, source_type, source_id, source_version,
          status, currency, total_debit_minor, total_credit_minor, created_by, created_by_id, posted_at, posted_by, reversal_of)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'reversal',$9,1,'posted',$10,$11,$12,$13,$14,now(),$13,$9)`,
      [
        reversalId,
        entityId,
        original.journal_id,
        entryNumber,
        today,
        periodId,
        `Contre-passation : ${String(original.description).slice(0, 480)}`,
        motif,
        id,
        original.currency,
        original.total_debit,
        original.total_credit,
        actor.email,
        actor.id,
      ],
    );
    for (let index = 0; index < linesResult.rows.length; index += 1) {
      const line = linesResult.rows[index];
      await client.query(
        `INSERT INTO redaction_compta.journal_lines
           (id, entry_id, line_no, account_id, label, debit_minor, credit_minor, currency, third_party_id, cost_center_id, tax_code_id, due_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          randomUUID(),
          reversalId,
          index + 1,
          line.account_id,
          line.label,
          line.credit,
          line.debit,
          line.currency,
          line.third_party_id,
          line.cost_center_id,
          line.tax_code_id,
          line.due_date,
        ],
      );
    }
    await client.query(
      `UPDATE redaction_compta.journal_entries
          SET status='reversed', reversed_by=$1, version=version+1, updated_at=now()
        WHERE id=$2`,
      [reversalId, id],
    );
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'entry_reverse',
      objectType: 'journal_entry',
      objectId: id,
      before: { status: 'posted' },
      after: { status: 'reversed', reversalId, entryNumber },
    });
    return { id: reversalId, reversalOf: id };
  });
}

export async function listAudit(entityId: string, limit = 100): Promise<ComptaAuditRow[]> {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
  const result = await db().query(
    `SELECT id::text AS id, actor_email AS "actorEmail", action, object_type AS "objectType", object_id AS "objectId",
            created_at::text AS "createdAt", after
       FROM redaction_compta.audit_log
      WHERE entity_id=$1
      ORDER BY created_at DESC, id DESC
      LIMIT $2`,
    [entityId, safeLimit],
  );
  return result.rows;
}
