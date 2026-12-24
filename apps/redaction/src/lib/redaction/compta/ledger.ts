import 'server-only';
import { db } from './database';
import { ComptaError } from './errors';
import { isUuid, isValidDate } from './validation';
import type { ComptaCurrency, ComptaLedgerRow } from './types';

export async function listLedger(params: {
  entityId: string;
  accountId: string;
  currency: ComptaCurrency;
  from?: string;
  to?: string;
}): Promise<ComptaLedgerRow[]> {
  if (!isUuid(params.accountId)) throw new ComptaError(400, 'Compte invalide.');
  if (params.from && !isValidDate(params.from)) throw new ComptaError(400, 'Date de début invalide.');
  if (params.to && !isValidDate(params.to)) throw new ComptaError(400, 'Date de fin invalide.');

  const result = await db().query(
    `SELECT l.id AS "lineId", e.id AS "entryId", e.entry_number AS "entryNumber", to_char(e.entry_date,'YYYY-MM-DD') AS "entryDate",
            j.code AS "journalCode", j.label AS "journalLabel",
            COALESCE(l.label, a.label) AS label,
            l.debit_minor::text AS "debitMinor", l.credit_minor::text AS "creditMinor",
            SUM(l.debit_minor - l.credit_minor) OVER (ORDER BY e.entry_date, e.entry_number, l.line_no)::text AS "runningMinor"
       FROM redaction_compta.journal_lines l
       JOIN redaction_compta.journal_entries e
         ON e.id=l.entry_id AND e.entity_id=$1 AND e.status IN ('posted','reversed') AND e.currency=$2
       JOIN redaction_compta.journals j ON j.id=e.journal_id
       JOIN redaction_compta.accounts a ON a.id=l.account_id
      WHERE l.account_id=$3
        AND ($4::date IS NULL OR e.entry_date >= $4::date)
        AND ($5::date IS NULL OR e.entry_date <= $5::date)
      ORDER BY e.entry_date, e.entry_number, l.line_no
      LIMIT 500`,
    [params.entityId, params.currency, params.accountId, params.from ?? null, params.to ?? null],
  );
  return result.rows;
}
