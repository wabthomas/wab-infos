import 'server-only';
import { db } from './database';
import { ComptaError } from './errors';
import type { ComptaJournal } from './types';

const JOURNAL_COLUMNS = `id, entity_id AS "entityId", code, label, type, is_active AS "isActive",
  default_account_id AS "defaultAccountId"`;

export async function listJournals(entityId: string): Promise<ComptaJournal[]> {
  const result = await db().query(
    `SELECT ${JOURNAL_COLUMNS} FROM redaction_compta.journals WHERE entity_id=$1 ORDER BY code`,
    [entityId],
  );
  return result.rows;
}

export async function getJournal(entityId: string, id: string): Promise<ComptaJournal | null> {
  const result = await db().query(
    `SELECT ${JOURNAL_COLUMNS} FROM redaction_compta.journals WHERE id=$1 AND entity_id=$2`,
    [id, entityId],
  );
  return result.rows[0] ?? null;
}

export async function getJournalByCode(entityId: string, code: string): Promise<ComptaJournal | null> {
  const result = await db().query(
    `SELECT ${JOURNAL_COLUMNS} FROM redaction_compta.journals WHERE entity_id=$1 AND code=$2`,
    [entityId, code],
  );
  return result.rows[0] ?? null;
}

export async function requireJournalByCode(entityId: string, code: string): Promise<ComptaJournal> {
  const journal = await getJournalByCode(entityId, code);
  if (!journal) throw new ComptaError(422, `Journal ${code} introuvable.`);
  if (!journal.isActive) throw new ComptaError(422, `Journal ${code} inactif.`);
  return journal;
}
