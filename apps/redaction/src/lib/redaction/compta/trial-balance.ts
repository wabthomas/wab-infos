import 'server-only';
import { db } from './database';
import { ComptaError } from './errors';
import { isValidDate } from './validation';
import type { ComptaCurrency, ComptaTrialBalanceRow } from './types';

export async function listTrialBalance(
  entityId: string,
  currency: ComptaCurrency,
  from?: string,
  to?: string,
): Promise<ComptaTrialBalanceRow[]> {
  if (from && !isValidDate(from)) throw new ComptaError(400, 'Date de début invalide.');
  if (to && !isValidDate(to)) throw new ComptaError(400, 'Date de fin invalide.');

  const result = await db().query(
    `SELECT a.id AS "accountId", a.code, a.label, a.class, a.type, a.normal_side AS "normalSide",
            COALESCE(l.debit,0)::text AS "debitMinor",
            COALESCE(l.credit,0)::text AS "creditMinor",
            (COALESCE(l.debit,0) - COALESCE(l.credit,0))::text AS "balanceMinor"
       FROM redaction_compta.accounts a
       LEFT JOIN (
         SELECT l.account_id, SUM(l.debit_minor) AS debit, SUM(l.credit_minor) AS credit
           FROM redaction_compta.journal_lines l
           JOIN redaction_compta.journal_entries e
             ON e.id=l.entry_id AND e.entity_id=$1 AND e.status IN ('posted','reversed') AND e.currency=$2
          WHERE ($3::date IS NULL OR e.entry_date >= $3::date)
            AND ($4::date IS NULL OR e.entry_date <= $4::date)
          GROUP BY l.account_id
       ) l ON l.account_id=a.id
      WHERE a.entity_id=$1
      ORDER BY a.code`,
    [entityId, currency, from ?? null, to ?? null],
  );
  return result.rows;
}
