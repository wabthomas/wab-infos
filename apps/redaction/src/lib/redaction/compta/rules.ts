import { parseAmount } from './money';
import { isCurrency, isUuid, isValidDate, normalizeOptionalText, normalizeText } from './validation';
import type { ComptaAccountType, ComptaCurrency, ComptaEntryStatus, ComptaNormalSide } from './types';

export interface ValidatedLine {
  accountId: string;
  label: string | null;
  debitMinor: bigint;
  creditMinor: bigint;
  thirdPartyId: string | null;
  costCenterId: string | null;
  taxCodeId: string | null;
}

export interface ValidatedEntry {
  journalId: string;
  entryDate: string;
  description: string;
  reference: string | null;
  currency: ComptaCurrency;
  lines: ValidatedLine[];
  totalDebitMinor: bigint;
  totalCreditMinor: bigint;
}

export type EntryValidation = { ok: true; entry: ValidatedEntry } | { ok: false; error: string };

function optionalUuid(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  return isUuid(value) ? value : undefined;
}

function parseMinorAmount(value: unknown): bigint | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d{1,17}$/.test(trimmed)) return null;
  return BigInt(trimmed);
}

export function entryBalance(lines: Array<{ debitMinor: string | bigint; creditMinor: string | bigint }>): {
  debit: bigint;
  credit: bigint;
  balanced: boolean;
} {
  let debit = BigInt(0);
  let credit = BigInt(0);
  for (const line of lines) {
    debit += BigInt(line.debitMinor);
    credit += BigInt(line.creditMinor);
  }
  return { debit, credit, balanced: debit === credit && debit > BigInt(0) };
}

export function validateEntryInput(value: unknown): EntryValidation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'Requête invalide.' };
  }
  const raw = value as Record<string, unknown>;
  if (!isUuid(raw.journalId)) return { ok: false, error: 'Journal invalide.' };
  if (!isValidDate(raw.entryDate)) return { ok: false, error: 'Date d’écriture invalide.' };
  const description = normalizeText(raw.description, 500);
  if (!description) return { ok: false, error: 'Description obligatoire (500 caractères maximum).' };
  const reference = raw.reference === undefined || raw.reference === null
    ? null
    : normalizeOptionalText(raw.reference, 150);
  if (reference === undefined) return { ok: false, error: 'Référence invalide (150 caractères maximum).' };
  if (!isCurrency(raw.currency)) return { ok: false, error: 'Devise invalide (CDF ou USD).' };

  if (!Array.isArray(raw.lines) || raw.lines.length < 2 || raw.lines.length > 200) {
    return { ok: false, error: 'Une écriture doit comporter entre 2 et 200 lignes.' };
  }

  const lines: ValidatedLine[] = [];
  for (const item of raw.lines) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'Ligne d’écriture invalide.' };
    }
    const line = item as Record<string, unknown>;
    if (!isUuid(line.accountId)) return { ok: false, error: 'Compte comptable invalide.' };
    const label = line.label === undefined || line.label === null
      ? null
      : normalizeOptionalText(line.label, 300);
    if (label === undefined) return { ok: false, error: 'Libellé de ligne invalide (300 caractères maximum).' };
    const hasMajor = line.debit !== undefined || line.credit !== undefined;
    const hasMinor = line.debitMinor !== undefined || line.creditMinor !== undefined;
    if (hasMajor && hasMinor) return { ok: false, error: 'Format de montant de ligne ambigu.' };
    const debit = hasMinor ? parseMinorAmount(line.debitMinor ?? '0') : parseAmount(line.debit ?? '0');
    const credit = hasMinor ? parseMinorAmount(line.creditMinor ?? '0') : parseAmount(line.credit ?? '0');
    if (debit === null || credit === null) return { ok: false, error: 'Montant de ligne invalide.' };
    if (debit <= BigInt(0) && credit <= BigInt(0)) return { ok: false, error: 'Chaque ligne doit porter un débit ou un crédit strictement positif.' };
    if (debit > BigInt(0) && credit > BigInt(0)) return { ok: false, error: 'Une ligne ne peut pas porter un débit et un crédit simultanément.' };

    const thirdPartyId = optionalUuid(line.thirdPartyId);
    if (thirdPartyId === undefined) return { ok: false, error: 'Tiers invalide.' };
    const costCenterId = optionalUuid(line.costCenterId);
    if (costCenterId === undefined) return { ok: false, error: 'Centre de coût invalide.' };
    const taxCodeId = optionalUuid(line.taxCodeId);
    if (taxCodeId === undefined) return { ok: false, error: 'Code de taxe invalide.' };

    lines.push({
      accountId: line.accountId,
      label,
      debitMinor: debit,
      creditMinor: credit,
      thirdPartyId,
      costCenterId,
      taxCodeId,
    });
  }

  const totals = entryBalance(lines);
  if (!totals.balanced) {
    return { ok: false, error: 'L’écriture n’est pas équilibrée : le total des débits doit être égal au total des crédits.' };
  }

  return {
    ok: true,
    entry: {
      journalId: raw.journalId,
      entryDate: raw.entryDate,
      description,
      reference,
      currency: raw.currency,
      lines,
      totalDebitMinor: totals.debit,
      totalCreditMinor: totals.credit,
    },
  };
}

export function buildEntryNumber(journalCode: string, year: number, sequence: number): string {
  const code = journalCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'OD';
  return `${code}-${year}-${String(sequence).padStart(6, '0')}`;
}

export function entryStatusLabel(status: ComptaEntryStatus): string {
  switch (status) {
    case 'draft': return 'Brouillon';
    case 'posted': return 'Validée';
    case 'reversed': return 'Contre-passée';
    case 'void': return 'Annulée';
  }
}

export function accountTypeLabel(type: ComptaAccountType): string {
  switch (type) {
    case 'asset': return 'Actif';
    case 'liability': return 'Passif';
    case 'equity': return 'Capitaux propres';
    case 'income': return 'Produit';
    case 'expense': return 'Charge';
    case 'memo': return 'Compte spécial';
  }
}

export function normalSideLabel(side: ComptaNormalSide): string {
  return side === 'debit' ? 'Débit' : 'Crédit';
}
