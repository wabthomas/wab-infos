import 'server-only';
import { cache } from 'react';
import { randomUUID } from 'node:crypto';
import { db, withComptaTransaction } from './database';
import { writeComptaAudit } from './audit';
import { getComptaCapabilities } from './authorization';
import { getComptaFlags } from './flags';
import { ComptaError } from './errors';
import type { ComptaActor, ComptaContext, ComptaEntity, ComptaFiscalYear, ComptaPeriod } from './types';
import { isValidDate, normalizeCode, normalizeText } from './validation';

const ENTITY_COLUMNS = `id, name, legal_name AS "legalName", tax_id AS "taxId", rccm,
  functional_currency AS "functionalCurrency", fiscal_year_start AS "fiscalYearStart", active`;

export async function getActiveEntity(): Promise<ComptaEntity | null> {
  const result = await db().query(
    `SELECT ${ENTITY_COLUMNS} FROM redaction_compta.entities WHERE active ORDER BY created_at LIMIT 1`,
  );
  return result.rows[0] ?? null;
}

export async function getFiscalYear(entityId: string): Promise<ComptaFiscalYear | null> {
  const result = await db().query(
    `SELECT id, entity_id AS "entityId", code,
            to_char(start_date,'YYYY-MM-DD') AS "startDate",
            to_char(end_date,'YYYY-MM-DD') AS "endDate",
            status
       FROM redaction_compta.fiscal_years
      WHERE entity_id=$1
      ORDER BY (status='open') DESC, start_date DESC
      LIMIT 1`,
    [entityId],
  );
  return result.rows[0] ?? null;
}

export async function listPeriods(entityId: string, fiscalYearId: string): Promise<ComptaPeriod[]> {
  const result = await db().query(
    `SELECT id, entity_id AS "entityId", fiscal_year_id AS "fiscalYearId", year, month, status
       FROM redaction_compta.periods
      WHERE entity_id=$1 AND fiscal_year_id=$2
      ORDER BY year, month`,
    [entityId, fiscalYearId],
  );
  return result.rows;
}

export const getComptaContext = cache(async (): Promise<ComptaContext> => {
  const entity = await getActiveEntity();
  if (!entity) throw new ComptaError(503, 'Comptabilité non initialisée : aucune entité active.');
  const fiscalYear = await getFiscalYear(entity.id);
  if (!fiscalYear) throw new ComptaError(503, 'Aucun exercice comptable configuré.');
  const periods = await listPeriods(entity.id, fiscalYear.id);
  const flags = await getComptaFlags();
  const capabilities = await getComptaCapabilities();
  return { entity, fiscalYear, periods, flags, capabilities };
});

export async function safeComptaContext(): Promise<
  { ok: true; context: ComptaContext } | { ok: false; message: string }
> {
  try {
    return { ok: true, context: await getComptaContext() };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof ComptaError
        ? error.message
        : 'Comptabilité indisponible. Vérifiez la configuration de la base comptable.',
    };
  }
}

export interface ComptaRoleGrant {
  id: string;
  accountId: string;
  accountEmail: string;
  role: string;
  createdAt: string;
}

export async function listRoleGrants(entityId: string): Promise<ComptaRoleGrant[]> {
  const result = await db().query(
    `SELECT id, account_id AS "accountId", account_email AS "accountEmail", role, created_at::text AS "createdAt"
       FROM redaction_compta.role_grants WHERE entity_id=$1 ORDER BY role, account_email`,
    [entityId],
  );
  return result.rows;
}

export async function upsertRoleGrant(
  entityId: string,
  input: { accountId: string; accountEmail: string; role: string },
  actor: ComptaActor,
): Promise<{ ok: true }> {
  await withComptaTransaction(async (client) => {
    const id = randomUUID();
    await client.query(
      `INSERT INTO redaction_compta.role_grants (id, entity_id, account_id, account_email, role, created_by, created_by_email)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (entity_id, account_id, role) DO NOTHING`,
      [id, entityId, input.accountId, input.accountEmail, input.role, actor.id, actor.email],
    );
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'role_grant',
      objectType: 'role_grant',
      objectId: input.accountId,
      after: { accountEmail: input.accountEmail, role: input.role },
    });
  });
  return { ok: true };
}

export async function deleteRoleGrant(entityId: string, accountId: string, role: string, actor: ComptaActor): Promise<{ ok: true }> {
  await withComptaTransaction(async (client) => {
    const result = await client.query(
      'DELETE FROM redaction_compta.role_grants WHERE entity_id=$1 AND account_id=$2 AND role=$3',
      [entityId, accountId, role],
    );
    if (!result.rowCount) throw new ComptaError(404, 'Rôle introuvable.');
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'role_revoke',
      objectType: 'role_grant',
      objectId: accountId,
      before: { role },
    });
  });
  return { ok: true };
}

export interface EntitySettingsInput {
  name: string;
  legalName: string;
  taxId: string | null;
  rccm: string | null;
  fiscalYearStart: string;
}

export function validateEntitySettings(value: unknown): EntitySettingsInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const name = normalizeText(raw.name, 200);
  const legalName = normalizeText(raw.legalName, 200);
  const taxId = normalizeText(raw.taxId, 80);
  const rccm = normalizeText(raw.rccm, 120);
  const fiscalYearStart = raw.fiscalYearStart;
  if (!name || !legalName || !fiscalYearStart || typeof fiscalYearStart !== 'string') return null;
  const [yearText, monthText] = fiscalYearStart.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  if (!/^\d{4}$/.test(yearText) || !Number.isInteger(year) || year < 2000 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return { name, legalName, taxId, rccm, fiscalYearStart: `${year}-${String(month).padStart(2, '0')}` };
}

export async function updateEntitySettings(entityId: string, input: EntitySettingsInput, actor: ComptaActor): Promise<{ ok: true }> {
  await withComptaTransaction(async (client) => {
    const result = await client.query(
      `UPDATE redaction_compta.entities
          SET name=$2, legal_name=$3, tax_id=$4, rccm=$5, fiscal_year_start=$6, updated_at=now()
        WHERE id=$1`,
      [entityId, input.name, input.legalName, input.taxId, input.rccm, `${input.fiscalYearStart.slice(5)}-01`],
    );
    if (!result.rowCount) throw new ComptaError(404, 'Entité introuvable.');
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'entity_update',
      objectType: 'entity',
      objectId: entityId,
      after: { name: input.name, legalName: input.legalName, fiscalYearStart: input.fiscalYearStart },
    });
  });
  return { ok: true };
}

export interface FiscalYearInput {
  code: string;
  startDate: string;
  endDate: string;
}

export function validateFiscalYearInput(value: unknown): FiscalYearInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const code = normalizeCode(raw.code, 20);
  const startDate = raw.startDate;
  const endDate = raw.endDate;
  if (!code || !isValidDate(startDate) || !isValidDate(endDate)) return null;
  if (endDate <= startDate) return null;
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  const months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth()) + 1;
  if (months < 1 || months > 24) return null;
  return { code, startDate, endDate };
}

export async function listFiscalYears(entityId: string): Promise<ComptaFiscalYear[]> {
  const result = await db().query(
    `SELECT id, entity_id AS "entityId", code,
            to_char(start_date,'YYYY-MM-DD') AS "startDate",
            to_char(end_date,'YYYY-MM-DD') AS "endDate",
            status
       FROM redaction_compta.fiscal_years
      WHERE entity_id=$1
      ORDER BY start_date DESC`,
    [entityId],
  );
  return result.rows;
}

export async function createFiscalYear(entityId: string, input: FiscalYearInput, actor: ComptaActor): Promise<{ id: string; periods: number }> {
  return withComptaTransaction(async (client) => {
    const id = randomUUID();
    await client.query(
      `INSERT INTO redaction_compta.fiscal_years (id, entity_id, code, start_date, end_date, status)
       VALUES ($1,$2,$3,$4,$5,'open')`,
      [id, entityId, input.code, input.startDate, input.endDate],
    );
    const start = new Date(`${input.startDate}T00:00:00Z`);
    const end = new Date(`${input.endDate}T00:00:00Z`);
    let periods = 0;
    for (
      let year = start.getUTCFullYear(), month = start.getUTCMonth();
      year < end.getUTCFullYear() || (year === end.getUTCFullYear() && month <= end.getUTCMonth());
      month += 1
    ) {
      if (month > 11) { month = 0; year += 1; }
      await client.query(
        `INSERT INTO redaction_compta.periods (id, entity_id, fiscal_year_id, year, month, status)
         VALUES ($1,$2,$3,$4,$5,'open')`,
        [randomUUID(), entityId, id, year, month + 1],
      );
      periods += 1;
    }
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'fiscal_year_create',
      objectType: 'fiscal_year',
      objectId: id,
      after: { code: input.code, startDate: input.startDate, endDate: input.endDate, periods },
    });
    return { id, periods };
  });
}
