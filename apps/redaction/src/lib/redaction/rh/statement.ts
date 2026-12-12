import { isValidMonth, isValidDate } from './activities';
import type { RhCurrency } from './money';

export type StatementPeriod = 'month' | 'year';
export type StatementMovementKind = 'remuneration' | 'adjustment';

export interface StatementMovement {
  kind: StatementMovementKind;
  date: string;
  currency: RhCurrency;
  amountMinor: string;
  direction: 'credit' | 'debit';
  label: string;
  reference: string;
}

export interface StatementWithdrawal {
  date: string;
  currency: RhCurrency;
  amountMinor: string;
  method: string;
  status: string;
  reference: string;
}

export interface StatementOpeningBalance {
  currency: RhCurrency;
  opening: string | null;
  throughMonth: string | null;
}

export interface StatementInput {
  period: StatementPeriod;
  value: string;
  openingBalances: StatementOpeningBalance[];
  movements: StatementMovement[];
  withdrawals: StatementWithdrawal[];
}

export interface StatementCurrencyTotal {
  currency: RhCurrency;
  opening: string | null;
  openingThroughMonth: string | null;
  coveredBeyond: boolean;
  remunerationCredits: string;
  adjustmentCredits: string;
  adjustmentDebits: string;
  withdrawnPaid: string;
  withdrawnReserved: string;
  closing: string | null;
}

export interface StatementSnapshot extends StatementInput {
  label: string;
  range: { from: string; to: string };
  movements: StatementMovement[];
  withdrawals: StatementWithdrawal[];
  totals: StatementCurrencyTotal[];
  generatedAt: string;
}

const MONTH_NAMES = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export function monthName(month: string): string {
  if (!isValidMonth(month)) return month;
  return `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

export function statementRange(period: StatementPeriod, value: string): { from: string; to: string; label: string } | null {
  if (period === 'month') {
    if (!isValidMonth(value) || value > '2099-12') return null;
    const [year, month] = value.split('-').map(Number);
    const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
    return { from: `${value}-01`, to: `${next}-01`, label: monthName(value) };
  }
  if (typeof value !== 'string' || !/^(19|20)\d{2}$/.test(value)) return null;
  return { from: `${value}-01-01`, to: `${Number(value) + 1}-01-01`, label: `année ${value}` };
}

export function statementFileName(period: StatementPeriod, value: string, currency: RhCurrency): string {
  return `releve-${value}-${currency.toLowerCase()}${period === 'month' ? '-mensuel' : '-annuel'}.pdf`;
}

export function statementForCurrency(snapshot: StatementSnapshot, currency: RhCurrency): StatementSnapshot {
  return {
    ...snapshot,
    movements: snapshot.movements.filter((row) => row.currency === currency),
    withdrawals: snapshot.withdrawals.filter((row) => row.currency === currency),
    totals: snapshot.totals.filter((row) => row.currency === currency),
  };
}

export function lastDayOfMonth(month: string): string {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year, value, 0)).toISOString().slice(0, 10);
}

function shiftDay(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function sum(values: string[]): bigint {
  return values.reduce((total, value) => total + BigInt(value), BigInt(0));
}

const inRange = (date: string, range: { from: string; to: string }) => {
  const day = date.slice(0, 10);
  return day >= range.from && day < range.to;
};

export function buildStatement(input: StatementInput, generatedAt: string): StatementSnapshot | null {
  const range = statementRange(input.period, input.value);
  if (!range || !isValidDate(generatedAt)) return null;
  const periodEndMonth = shiftDay(range.to, -1).slice(0, 7);
  const windowStart = (currency: RhCurrency) => {
    const balance = input.openingBalances.find((row) => row.currency === currency);
    return balance?.throughMonth ? shiftDay(lastDayOfMonth(balance.throughMonth), 1) : range.from;
  };
  const totals = input.openingBalances.map((balance): StatementCurrencyTotal => {
    const start = windowStart(balance.currency);
    const coveredBeyond = balance.throughMonth !== null && balance.throughMonth > periodEndMonth;
    const movements = input.movements.filter((row) => row.currency === balance.currency && row.date >= start && row.date < range.to);
    const paid = input.withdrawals.filter((row) => row.currency === balance.currency && row.status === 'paid' && row.date >= start && row.date < range.to);
    const reserved = input.withdrawals.filter((row) => row.currency === balance.currency && (row.status === 'pending' || row.status === 'approved' || row.status === 'processing') && row.date < range.to);
    const remunerationCredits = sum(movements.filter((row) => row.kind === 'remuneration').map((row) => row.amountMinor));
    const adjustmentCredits = sum(movements.filter((row) => row.kind === 'adjustment' && row.direction === 'credit').map((row) => row.amountMinor));
    const adjustmentDebits = sum(movements.filter((row) => row.kind === 'adjustment' && row.direction === 'debit').map((row) => row.amountMinor));
    const withdrawnPaid = sum(paid.map((row) => row.amountMinor));
    const withdrawnReserved = sum(reserved.map((row) => row.amountMinor));
    const closing = balance.opening !== null && !coveredBeyond
      ? (BigInt(balance.opening) + remunerationCredits + adjustmentCredits - adjustmentDebits - withdrawnPaid).toString()
      : null;
    return {
      currency: balance.currency,
      opening: balance.opening,
      openingThroughMonth: balance.throughMonth,
      coveredBeyond,
      remunerationCredits: remunerationCredits.toString(),
      adjustmentCredits: adjustmentCredits.toString(),
      adjustmentDebits: adjustmentDebits.toString(),
      withdrawnPaid: withdrawnPaid.toString(),
      withdrawnReserved: withdrawnReserved.toString(),
      closing,
    };
  });
  const order = (a: { date: string }, b: { date: string }) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1);
  return {
    ...input,
    label: range.label,
    range: { from: range.from, to: range.to },
    movements: input.movements
      .filter((row) => inRange(row.date, range) && row.date >= windowStart(row.currency))
      .sort(order),
    withdrawals: input.withdrawals
      .filter((row) => inRange(row.date, range) && row.date >= windowStart(row.currency))
      .sort(order),
    totals,
    generatedAt,
  };
}
