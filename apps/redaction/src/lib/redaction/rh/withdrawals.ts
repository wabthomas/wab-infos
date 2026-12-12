import { isUuid, isValidDate } from './activities';
import { parseMonthlyAmount, type RhCurrency } from './money';
export type WithdrawalMethod = 'mobile_money' | 'virement' | 'especes' | 'autre';
export type WithdrawalStatus = 'pending' | 'approved' | 'processing' | 'rejected' | 'cancelled' | 'paid';
export type Balance = { currency: RhCurrency; opening: string | null; throughMonth: string | null; validated: string; adjustmentCredits: string; adjustmentDebits: string; reserved: string; paid: string; available: string | null };
export interface Withdrawal {
  id: string; currency: RhCurrency; amountMinor: string; method: WithdrawalMethod; status: WithdrawalStatus;
  decisionNote: string; paymentDate: string | null; paymentReference: string | null; payoutMethodId: string | null; payoutLabel: string | null; version: number;
  requestedAmountMinor?: string | null;
  payoutProvider?: string | null;
  providerPayoutId?: string | null;
  providerStatus?: string | null;
  providerError?: string | null;
  disbursedCurrency?: RhCurrency | null;
  disbursedAmountMinor?: string | null;
  fxRateUsed?: string | null;
  autoDisbursed?: boolean;
}
export interface AdminPayoutMethodSummary {
  id: string;
  kind: 'mobile_money' | 'bank';
  provider: string;
  accountName: string;
  accountNumber: string;
  currency: RhCurrency;
  active: boolean;
  isDefault: boolean;
}
export interface AdminWithdrawal extends Withdrawal { payoutDestination?: { kind: 'mobile_money' | 'bank'; provider: string; accountName: string; accountNumber: string; currency: RhCurrency } | null }
/** Destination liée au canal sélectionné, jamais à un autre type de paiement. */
export function payoutKindForWithdrawal(method: WithdrawalMethod): 'mobile_money' | 'bank' | null {
  return method === 'mobile_money' ? 'mobile_money' : method === 'virement' ? 'bank' : null;
}
export interface WithdrawalInput { key: string; currency: RhCurrency; amountMinor: string; method: WithdrawalMethod; payoutMethodId?: string }
export function validateWithdrawal(value: unknown): WithdrawalInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (!isUuid(v.key) || (v.currency !== 'CDF' && v.currency !== 'USD') || typeof v.amount !== 'string' || !['mobile_money','virement','especes','autre'].includes(String(v.method))) return null;
  if (v.payoutMethodId !== undefined && v.payoutMethodId !== null && !isUuid(v.payoutMethodId)) return null;
  const amount = parseMonthlyAmount(v.amount);
  if (amount === null || amount <= BigInt(0)) return null;
  return { key: v.key, currency: v.currency, amountMinor: amount.toString(), method: v.method as WithdrawalMethod, ...(typeof v.payoutMethodId === 'string' ? { payoutMethodId: v.payoutMethodId } : {}) };
}
export type WithdrawalDecision = { action: 'approve' | 'reject' | 'pay'; note: string; paymentDate: string | null; paymentReference: string | null };
export function validateWithdrawalDecision(value: unknown, today: string): WithdrawalDecision | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !isValidDate(today)) return null;
  const v = value as Record<string, unknown>;
  if (v.action !== 'approve' && v.action !== 'reject' && v.action !== 'pay') return null;
  if (typeof v.note !== 'string') return null;
  const note = v.note.trim();
  if (note.length > 500 || /[\u0000-\u001f\u007f]/.test(note) || (v.action === 'reject' && !note)) return null;
  if (v.action !== 'pay') return { action: v.action, note, paymentDate: null, paymentReference: null };
  if (!isValidDate(v.paymentDate) || v.paymentDate > today || typeof v.paymentReference !== 'string') return null;
  const ref = v.paymentReference.trim();
  if (ref.length > 150 || /[\u0000-\u001f\u007f]/.test(ref)) return null;
  return { action: 'pay', note, paymentDate: v.paymentDate, paymentReference: ref || null };
}

/** Une identité liée vérifiable est requise pour écarter l'auto-traitement. */
export function mayReviewWithdrawal(actor: string, requester: string, linkedEmail: string | null): boolean {
  const normalize = (value: string) => value.trim().toLowerCase();
  return !!linkedEmail && !!normalize(actor) && normalize(actor) !== normalize(requester) && normalize(actor) !== normalize(linkedEmail);
}

/** Valide un montant partiel saisi par la Finance (strictement > 0 et <= montant demandé). */
export function validatePartialWithdrawalAmount(rawAmount: unknown, maxMinor: bigint): string | null {
  if (typeof rawAmount !== 'string') return null;
  const parsed = parseMonthlyAmount(rawAmount);
  if (parsed === null || parsed <= BigInt(0) || parsed > maxMinor) return null;
  return parsed.toString();
}
