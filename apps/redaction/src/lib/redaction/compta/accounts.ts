import 'server-only';
import { randomUUID } from 'node:crypto';
import { db } from './database';
import { ComptaError } from './errors';
import { writeComptaAudit } from './audit';
import { isAccountType, isNormalSide, isUuid, normalizeCode, normalizeText } from './validation';
import type { AccountMapping as ComptaAccountMapping, AccountPurpose, ComptaAccount, ComptaAccountType, ComptaActor, ComptaNormalSide } from './types';

export interface AccountInput {
  code: string;
  label: string;
  class: number;
  type: ComptaAccountType;
  normalSide: ComptaNormalSide;
  isReconcilable: boolean;
  isActive: boolean;
}

const ACCOUNT_COLUMNS = `id, entity_id AS "entityId", code, label, class, type,
  normal_side AS "normalSide", is_active AS "isActive", is_reconcilable AS "isReconcilable"`;

export function validateAccountInput(value: unknown): AccountInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const code = normalizeCode(raw.code);
  const label = normalizeText(raw.label, 200);
  const classValue = raw.class;
  if (!code || !label) return null;
  if (typeof classValue !== 'number' || !Number.isInteger(classValue) || classValue < 1 || classValue > 9) return null;
  if (!isAccountType(raw.type) || !isNormalSide(raw.normalSide)) return null;
  return {
    code,
    label,
    class: classValue,
    type: raw.type,
    normalSide: raw.normalSide,
    isReconcilable: raw.isReconcilable === true,
    isActive: raw.isActive !== false,
  };
}

export async function listAccounts(entityId: string): Promise<ComptaAccount[]> {
  const result = await db().query(
    `SELECT ${ACCOUNT_COLUMNS} FROM redaction_compta.accounts WHERE entity_id=$1 ORDER BY code`,
    [entityId],
  );
  return result.rows;
}

export async function listAccountsByClass(entityId: string): Promise<Array<{ class: number; accounts: ComptaAccount[] }>> {
  const accounts = await listAccounts(entityId);
  const groups = new Map<number, ComptaAccount[]>();
  for (const account of accounts) {
    const list = groups.get(account.class) ?? [];
    list.push(account);
    groups.set(account.class, list);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([classValue, list]) => ({ class: classValue, accounts: list }));
}

export async function createAccount(entityId: string, input: AccountInput, actor: ComptaActor): Promise<ComptaAccount> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const id = randomUUID();
    const result = await client.query(
      `INSERT INTO redaction_compta.accounts (id, entity_id, code, label, class, type, normal_side, is_reconcilable, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING ${ACCOUNT_COLUMNS}`,
      [id, entityId, input.code, input.label, input.class, input.type, input.normalSide, input.isReconcilable, input.isActive],
    );
    const account = result.rows[0] as ComptaAccount;
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'account_create',
      objectType: 'account',
      objectId: id,
      after: { code: input.code, label: input.label },
    });
    await client.query('COMMIT');
    return account;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function updateAccount(entityId: string, id: string, input: AccountInput, actor: ComptaActor): Promise<ComptaAccount> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE redaction_compta.accounts
          SET code=$3, label=$4, class=$5, type=$6, normal_side=$7, is_reconcilable=$8, is_active=$9, updated_at=now()
        WHERE id=$1 AND entity_id=$2
        RETURNING ${ACCOUNT_COLUMNS}`,
      [id, entityId, input.code, input.label, input.class, input.type, input.normalSide, input.isReconcilable, input.isActive],
    );
    if (!result.rowCount) throw new ComptaError(404, 'Compte comptable introuvable.');
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'account_update',
      objectType: 'account',
      objectId: id,
      after: { code: input.code, label: input.label },
    });
    await client.query('COMMIT');
    return result.rows[0] as ComptaAccount;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

const ACCOUNT_PURPOSES = [
  'payroll_expense', 'payroll_payable', 'withdrawal_cash', 'withdrawal_bank',
  'withdrawal_mobile_money', 'withdrawal_other', 'adjustment_charge', 'opening_balance',
] as const;

export function isAccountPurpose(value: unknown): value is AccountPurpose {
  return typeof value === 'string' && (ACCOUNT_PURPOSES as readonly string[]).includes(value);
}

export async function listAccountMappings(entityId: string): Promise<ComptaAccountMapping[]> {
  const result = await db().query(
    `SELECT m.id, m.entity_id AS "entityId", m.purpose, m.account_id AS "accountId",
            a.code AS "accountCode", a.label AS "accountLabel", m.updated_at::text AS "updatedAt"
       FROM redaction_compta.account_mappings m
       JOIN redaction_compta.accounts a ON a.id=m.account_id
      WHERE m.entity_id=$1
      ORDER BY m.purpose`,
    [entityId],
  );
  return result.rows;
}

export async function getAccountMappingMap(entityId: string): Promise<Partial<Record<AccountPurpose, string>>> {
  const result = await db().query(
    'SELECT purpose, account_id FROM redaction_compta.account_mappings WHERE entity_id=$1',
    [entityId],
  );
  const map: Partial<Record<AccountPurpose, string>> = {};
  for (const row of result.rows) map[row.purpose as AccountPurpose] = row.account_id;
  return map;
}

export async function requireAccountMapping(entityId: string, purpose: AccountPurpose): Promise<string> {
  const result = await db().query(
    'SELECT account_id FROM redaction_compta.account_mappings WHERE entity_id=$1 AND purpose=$2',
    [entityId, purpose],
  );
  const accountId = result.rows[0]?.account_id;
  if (!accountId) throw new ComptaError(422, `Correspondance comptable manquante : ${purpose}. Configurez-la dans les paramètres.`);
  return accountId;
}

export async function upsertAccountMapping(entityId: string, purpose: AccountPurpose, accountId: string, actor: ComptaActor): Promise<ComptaAccountMapping> {
  if (!isUuid(accountId)) throw new ComptaError(400, 'Compte invalide.');
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const account = await client.query('SELECT id FROM redaction_compta.accounts WHERE id=$1 AND entity_id=$2', [accountId, entityId]);
    if (!account.rowCount) throw new ComptaError(422, 'Compte introuvable pour cette entité.');
    const id = randomUUID();
    const result = await client.query(
      `INSERT INTO redaction_compta.account_mappings (id, entity_id, purpose, account_id)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (entity_id, purpose)
       DO UPDATE SET account_id=EXCLUDED.account_id, updated_at=now()
       RETURNING id`,
      [id, entityId, purpose, accountId],
    );
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'account_mapping_update',
      objectType: 'account_mapping',
      objectId: result.rows[0].id,
      after: { purpose, accountId },
    });
    await client.query('COMMIT');
    const mappings = await listAccountMappings(entityId);
    const mapping = mappings.find((item) => item.purpose === purpose);
    if (!mapping) throw new ComptaError(500, 'Correspondance introuvable après enregistrement.');
    return mapping;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
