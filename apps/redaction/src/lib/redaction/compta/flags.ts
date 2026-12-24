import 'server-only';
import { cache } from 'react';
import { db } from './database';
import type { ComptaCurrency, ComptaFlags } from './types';

export type ComptaFeatureKey =
  | 'comptaEnabled'
  | 'rolesEnabled'
  | 'payrollEnabled'
  | 'salesEnabled'
  | 'purchasesEnabled'
  | 'bankEnabled'
  | 'assetsEnabled'
  | 'inventoryEnabled'
  | 'budgetEnabled'
  | 'closingEnabled'
  | 'autoPostPayroll'
  | 'autoPostPayments'
  | 'allowSelfValidation';

export const COMPTA_FEATURE_LABELS: Record<ComptaFeatureKey, string> = {
  comptaEnabled: 'Comptabilité',
  rolesEnabled: 'Rôles comptables délégués',
  payrollEnabled: 'Paie et intégration RH',
  salesEnabled: 'Ventes et facturation',
  purchasesEnabled: 'Achats',
  bankEnabled: 'Trésorerie et rapprochement',
  assetsEnabled: 'Immobilisations',
  inventoryEnabled: 'Stocks',
  budgetEnabled: 'Budgets',
  closingEnabled: 'Clôture',
  autoPostPayroll: 'Comptabilisation automatique de la paie',
  autoPostPayments: 'Comptabilisation automatique des paiements',
  allowSelfValidation: 'Autoriser la validation de ses propres écritures',
};

const ENV_DEFAULTS: Record<ComptaFeatureKey, boolean> = {
  comptaEnabled: process.env.REDACTION_COMPTA_ENABLED === 'true',
  rolesEnabled: process.env.REDACTION_COMPTA_ROLES_ENABLED === 'true',
  payrollEnabled: process.env.REDACTION_COMPTA_PAYROLL_ENABLED === 'true',
  salesEnabled: process.env.REDACTION_COMPTA_SALES_ENABLED === 'true',
  purchasesEnabled: process.env.REDACTION_COMPTA_PURCHASES_ENABLED === 'true',
  bankEnabled: process.env.REDACTION_COMPTA_BANK_ENABLED === 'true',
  assetsEnabled: process.env.REDACTION_COMPTA_ASSETS_ENABLED === 'true',
  inventoryEnabled: process.env.REDACTION_COMPTA_INVENTORY_ENABLED === 'true',
  budgetEnabled: process.env.REDACTION_COMPTA_BUDGET_ENABLED === 'true',
  closingEnabled: process.env.REDACTION_COMPTA_CLOSING_ENABLED === 'true',
  autoPostPayroll: process.env.REDACTION_COMPTA_AUTO_POST_PAYROLL === 'true',
  autoPostPayments: process.env.REDACTION_COMPTA_AUTO_POST_PAYMENTS === 'true',
  allowSelfValidation: process.env.REDACTION_COMPTA_ALLOW_SELF_VALIDATION === 'true',
};

/** Valeurs d'environnement, puis surcharges en base. Une base absente ne casse pas l'application. */
export const getComptaFlags = cache(async (): Promise<ComptaFlags> => {
  const values: Record<ComptaFeatureKey, boolean> = { ...ENV_DEFAULTS };
  try {
    const result = await db().query('SELECT feature_key, enabled FROM redaction_compta.feature_settings');
    for (const row of result.rows) {
      const key = row.feature_key as ComptaFeatureKey;
      if (key in values) values[key] = Boolean(row.enabled);
    }
  } catch {
    // Base ou table absente : les valeurs d'environnement restent applicables.
  }
  const authorized = (process.env.REDACTION_COMPTA_AUTHORIZED_CURRENCIES || 'CDF,USD')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter((value): value is ComptaCurrency => value === 'CDF' || value === 'USD');
  return { ...values, authorizedCurrencies: authorized.length > 0 ? authorized : ['CDF'] };
});
