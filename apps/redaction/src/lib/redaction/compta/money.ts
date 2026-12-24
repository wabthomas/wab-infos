import type { ComptaCurrency } from './types';

// Convention comptable : montants entiers en centièmes, jamais de flottants.
const SCALE = 100;
const MAX_WHOLE_DIGITS = 15;

export function parseAmount(input: unknown): bigint | null {
  if (typeof input !== 'string') return null;
  const value = input.trim().replace(/\s/g, '').replace(',', '.');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match || match[1].length > MAX_WHOLE_DIGITS) return null;
  return BigInt(match[1]) * BigInt(SCALE) + BigInt((match[2] ?? '').padEnd(2, '0'));
}

export function amountToInput(minor: bigint): string {
  if (minor < BigInt(0)) throw new RangeError('Montant négatif');
  const units = minor / BigInt(SCALE);
  const cents = (minor % BigInt(SCALE)).toString().padStart(2, '0');
  return `${units.toString()}.${cents}`;
}

export function formatMinorPlain(minor: bigint): string {
  if (minor < BigInt(0)) throw new RangeError('Montant négatif');
  const units = minor / BigInt(SCALE);
  const cents = (minor % BigInt(SCALE)).toString().padStart(2, '0');
  return `${units.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')},${cents}`;
}

export function formatMinorUnits(minor: bigint, currency: ComptaCurrency): string {
  return `${formatMinorPlain(minor)} ${currency}`;
}

export function isCurrency(value: unknown): value is ComptaCurrency {
  return value === 'CDF' || value === 'USD';
}

/** Additionne des montants fournis en chaînes ou en bigint, sans flottant. */
export function sumMinor(values: Array<string | bigint>): bigint {
  return values.reduce<bigint>((total, value) => total + BigInt(value), BigInt(0));
}

/** Différence signée, utilisée pour les soldes débit/crédit. */
export function signedMinor(debit: string | bigint, credit: string | bigint): bigint {
  return BigInt(debit) - BigInt(credit);
}
