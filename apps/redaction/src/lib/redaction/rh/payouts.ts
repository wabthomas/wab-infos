import { isUuid } from './activities';
import { validateCryptoAddress } from './cryptomus';
import type { RhCurrency } from './money';

export type PayoutKind = 'mobile_money' | 'bank' | 'crypto';
export type PayoutProvider = { value: string; label: string; color: string; short: string };

export const MOBILE_MONEY_PROVIDERS: PayoutProvider[] = [
  { value: 'airtel', label: 'Airtel Money', color: '#E40000', short: 'AM' },
  { value: 'mpesa', label: 'M-Pesa (Vodacom)', color: '#00A651', short: 'MP' },
  { value: 'orange', label: 'Orange Money', color: '#FF7900', short: 'OM' },
  { value: 'africell', label: 'Africell Money', color: '#0057B8', short: 'AF' },
  { value: 'autre', label: 'Autre opérateur', color: '#6B7280', short: 'MO' },
];

export const BANK_PROVIDERS: PayoutProvider[] = [
  { value: 'rawbank', label: 'Rawbank', color: '#003A70', short: 'RB' },
  { value: 'equity', label: 'Equity BCDC', color: '#B71C1C', short: 'EQ' },
  { value: 'tmb', label: 'TMB', color: '#0D47A1', short: 'TM' },
  { value: 'fbn', label: 'FBNBank', color: '#1B5E20', short: 'FB' },
  { value: 'access', label: 'Access Bank', color: '#F57C00', short: 'AC' },
  { value: 'standard', label: 'Standard Bank', color: '#1565C0', short: 'SB' },
  { value: 'autre', label: 'Autre banque', color: '#6B7280', short: 'BA' },
];

export const CRYPTO_PROVIDERS: PayoutProvider[] = [
  { value: 'usdt_trc20', label: 'USDT (TRC-20 / TRON)', color: '#26A17B', short: 'UT' },
  { value: 'usdt_bep20', label: 'USDT (BEP-20 / BSC)', color: '#F0B90B', short: 'UB' },
  { value: 'usdt_erc20', label: 'USDT (ERC-20 / ETH)', color: '#26A17B', short: 'UE' },
  { value: 'usdt_ton', label: 'USDT (TON)', color: '#0098EA', short: 'UN' },
  { value: 'usdc_bep20', label: 'USDC (BEP-20 / BSC)', color: '#2775CA', short: 'UC' },
  { value: 'btc', label: 'Bitcoin (BTC)', color: '#F7931A', short: 'BT' },
  { value: 'eth', label: 'Ethereum (ETH)', color: '#627EEA', short: 'ET' },
  { value: 'ltc', label: 'Litecoin (LTC)', color: '#345D9D', short: 'LT' },
  { value: 'trx', label: 'TRON (TRX)', color: '#EF0027', short: 'TX' },
  { value: 'ton', label: 'Toncoin (TON)', color: '#0098EA', short: 'TN' },
  { value: 'sol', label: 'Solana (SOL)', color: '#14F195', short: 'SL' },
];

export function providersFor(kind: PayoutKind): PayoutProvider[] {
  if (kind === 'bank') return BANK_PROVIDERS;
  if (kind === 'crypto') return CRYPTO_PROVIDERS;
  return MOBILE_MONEY_PROVIDERS;
}

export function providerLabel(kind: PayoutKind, value: string): string {
  return providersFor(kind).find((entry) => entry.value === value)?.label ?? value;
}

export function providerColor(kind: PayoutKind, value: string): string {
  return providersFor(kind).find((entry) => entry.value === value)?.color ?? '#6B7280';
}

export function providerShort(kind: PayoutKind, value: string): string {
  return providersFor(kind).find((entry) => entry.value === value)?.short ?? '?';
}

export interface PayoutMethodInput {
  kind: PayoutKind;
  provider: string;
  accountName: string;
  accountNumber: string;
  currency: RhCurrency;
}

export function validatePayoutMethod(value: unknown): PayoutMethodInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.kind !== 'mobile_money' && raw.kind !== 'bank' && raw.kind !== 'crypto') return null;
  const kind = raw.kind;
  if (raw.currency !== 'CDF' && raw.currency !== 'USD') return null;
  if (typeof raw.provider !== 'string' || !providersFor(kind).some((entry) => entry.value === raw.provider)) return null;
  const text = (input: unknown, min: number, max: number) => {
    if (typeof input !== 'string') return null;
    const trimmed = input.trim();
    return trimmed.length >= min && trimmed.length <= max && !/[\u0000-\u001f\u007f]/.test(trimmed) ? trimmed : null;
  };
  const accountName = text(raw.accountName, 2, 120);
  const maxNumberLen = kind === 'crypto' ? 140 : 60;
  const accountNumber = text(raw.accountNumber, kind === 'crypto' ? 20 : 5, maxNumberLen);
  if (!accountName || !accountNumber) return null;
  if (kind === 'mobile_money') {
    const digits = accountNumber.replace(/[^0-9]/g, '');
    if (digits.length < 8 || digits.length > 15) return null;
  } else if (kind === 'crypto') {
    if (!validateCryptoAddress(raw.provider, accountNumber)) return null;
  } else if (!/^[0-9A-Za-z .-]{5,60}$/.test(accountNumber)) {
    return null;
  }
  return { kind, provider: raw.provider as string, accountName, accountNumber, currency: raw.currency };
}

export function maskAccount(value: string): string {
  const clean = value.replace(/\s+/g, '');
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(6, clean.length - 4))} ${clean.slice(-4)}`;
}

export interface PayoutMethod extends PayoutMethodInput {
  id: string;
  active: boolean;
  version: number;
  isDefault: boolean;
}

export function isPayoutId(value: unknown): value is string {
  return isUuid(value);
}
