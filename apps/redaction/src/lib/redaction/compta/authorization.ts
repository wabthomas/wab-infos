import 'server-only';
import { cache } from 'react';
import { isRedactionSuperAdmin, requireRedactionUser } from '@/lib/redaction/strapi-editor';
import type { RedactionUser } from '@/lib/redaction/types';
import { db } from './database';
import { getComptaFlags } from './flags';
import { ComptaForbidden } from './errors';
import type { ComptaCapabilities } from './types';

export type { ComptaCapabilities } from './types';

export type ComptaRole = 'compta_manager' | 'compta_viewer' | 'compta_auditor' | 'compta_admin';

export type ComptaPermission =
  | 'compta_read'
  | 'compta_write'
  | 'compta_validate'
  | 'compta_reverse'
  | 'compta_close'
  | 'compta_settings'
  | 'compta_audit'
  | 'compta_export'
  | 'compta_payroll'
  | 'compta_bank';

const ROLES: readonly ComptaRole[] = ['compta_manager', 'compta_viewer', 'compta_auditor', 'compta_admin'];

export function isComptaRole(value: unknown): value is ComptaRole {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export function capabilitiesForComptaRoles(isSuperAdmin: boolean, roles: readonly ComptaRole[]): ComptaCapabilities {
  if (isSuperAdmin) {
    return {
      comptaRead: true,
      comptaWrite: true,
      comptaValidate: true,
      comptaReverse: true,
      comptaClose: true,
      comptaSettings: true,
      comptaAudit: true,
      comptaExport: true,
      comptaPayroll: true,
      comptaBank: true,
    };
  }
  const set = new Set(roles);
  const manager = set.has('compta_manager') || set.has('compta_admin');
  const auditor = set.has('compta_auditor');
  const viewer = set.has('compta_viewer');
  return {
    comptaRead: manager || auditor || viewer,
    comptaWrite: manager,
    comptaValidate: manager,
    comptaReverse: manager,
    comptaClose: manager,
    comptaSettings: set.has('compta_admin') || set.has('compta_manager'),
    comptaAudit: manager || auditor,
    comptaExport: manager || auditor || viewer,
    comptaPayroll: manager,
    comptaBank: manager,
  };
}

export function allowsComptaPermission(capabilities: ComptaCapabilities, permission: ComptaPermission): boolean {
  switch (permission) {
    case 'compta_read': return capabilities.comptaRead;
    case 'compta_write': return capabilities.comptaWrite;
    case 'compta_validate': return capabilities.comptaValidate;
    case 'compta_reverse': return capabilities.comptaReverse;
    case 'compta_close': return capabilities.comptaClose;
    case 'compta_settings': return capabilities.comptaSettings;
    case 'compta_audit': return capabilities.comptaAudit;
    case 'compta_export': return capabilities.comptaExport;
    case 'compta_payroll': return capabilities.comptaPayroll;
    case 'compta_bank': return capabilities.comptaBank;
  }
}

async function getComptaRoles(user: RedactionUser): Promise<ComptaRole[]> {
  try {
    const result = await db().query(
      'SELECT role FROM redaction_compta.role_grants WHERE account_id=$1 AND lower(account_email)=lower($2)',
      [user.id, user.email],
    );
    return result.rows.map((row) => row.role).filter(isComptaRole);
  } catch {
    return [];
  }
}

export async function requireComptaModule(): Promise<void> {
  const flags = await getComptaFlags();
  if (!flags.comptaEnabled) throw new ComptaForbidden('Comptabilité non activée.');
}

export const getComptaCapabilities = cache(async (): Promise<ComptaCapabilities> => {
  const user = await requireRedactionUser();
  if (isRedactionSuperAdmin(user)) return capabilitiesForComptaRoles(true, []);
  return capabilitiesForComptaRoles(false, await getComptaRoles(user));
});

export async function requireComptaPermission(permission: ComptaPermission): Promise<RedactionUser> {
  const user = await requireRedactionUser();
  const flags = await getComptaFlags();
  if (!flags.comptaEnabled) throw new ComptaForbidden('Comptabilité désactivée');
  if (!allowsComptaPermission(await getComptaCapabilities(), permission)) {
    throw new ComptaForbidden('Accès comptable refusé');
  }
  return user;
}
