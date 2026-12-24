export type ComptaCurrency = 'CDF' | 'USD';

export type ComptaAccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'memo';
export type ComptaNormalSide = 'debit' | 'credit';
export type ComptaEntryStatus = 'draft' | 'posted' | 'reversed' | 'void';
export type ComptaSourceType =
  | 'manual'
  | 'rh_payroll'
  | 'rh_withdrawal'
  | 'rh_adjustment'
  | 'rh_opening'
  | 'invoice'
  | 'payment'
  | 'bank'
  | 'asset'
  | 'inventory'
  | 'closing'
  | 'reversal';

export interface ComptaActor {
  id: number;
  email: string;
}

export interface ComptaEntity {
  id: string;
  name: string;
  legalName: string;
  taxId: string | null;
  rccm: string | null;
  functionalCurrency: ComptaCurrency;
  fiscalYearStart: string;
  active: boolean;
}

export interface ComptaFiscalYear {
  id: string;
  entityId: string;
  code: string;
  startDate: string;
  endDate: string;
  status: 'open' | 'closed';
}

export interface ComptaPeriod {
  id: string;
  entityId: string;
  fiscalYearId: string;
  year: number;
  month: number;
  status: 'open' | 'closed';
}

export interface ComptaAccount {
  id: string;
  entityId: string;
  code: string;
  label: string;
  class: number;
  type: ComptaAccountType;
  normalSide: ComptaNormalSide;
  isActive: boolean;
  isReconcilable: boolean;
}

export interface ComptaJournal {
  id: string;
  entityId: string;
  code: string;
  label: string;
  type: string;
  isActive: boolean;
  defaultAccountId: string | null;
}

export interface ComptaEntry {
  id: string;
  entityId: string;
  journalId: string;
  journalCode: string;
  journalLabel: string;
  entryNumber: string;
  entryDate: string;
  periodId: string;
  description: string;
  reference: string | null;
  sourceType: ComptaSourceType;
  sourceId: string | null;
  sourceVersion: number;
  status: ComptaEntryStatus;
  currency: ComptaCurrency;
  totalDebitMinor: string;
  totalCreditMinor: string;
  createdBy: string;
  createdById: number | null;
  postedAt: string | null;
  postedBy: string | null;
  reversalOf: string | null;
  reversedBy: string | null;
  version: number;
  createdAt: string;
}

export interface ComptaLine {
  id: string;
  entryId: string;
  lineNo: number;
  accountId: string;
  accountCode: string;
  accountLabel: string;
  label: string | null;
  debitMinor: string;
  creditMinor: string;
  currency: ComptaCurrency;
  fxRate: string | null;
  amountFunctionalMinor: string | null;
  thirdPartyId: string | null;
  costCenterId: string | null;
  taxCodeId: string | null;
  dueDate: string | null;
  isReconciled: boolean;
}

export interface ComptaEntryDetail {
  entry: ComptaEntry;
  lines: ComptaLine[];
}

export interface ComptaTrialBalanceRow {
  accountId: string;
  code: string;
  label: string;
  class: number;
  type: ComptaAccountType;
  normalSide: ComptaNormalSide;
  debitMinor: string;
  creditMinor: string;
  balanceMinor: string;
}

export interface ComptaLedgerRow {
  lineId: string;
  entryId: string;
  entryNumber: string;
  entryDate: string;
  journalCode: string;
  journalLabel: string;
  label: string;
  debitMinor: string;
  creditMinor: string;
  runningMinor: string;
}

export interface ComptaAuditRow {
  id: string;
  actorEmail: string;
  action: string;
  objectType: string;
  objectId: string | null;
  createdAt: string;
  after: Record<string, unknown> | null;
}

export interface ComptaFlags {
  comptaEnabled: boolean;
  rolesEnabled: boolean;
  payrollEnabled: boolean;
  salesEnabled: boolean;
  purchasesEnabled: boolean;
  bankEnabled: boolean;
  assetsEnabled: boolean;
  inventoryEnabled: boolean;
  budgetEnabled: boolean;
  closingEnabled: boolean;
  autoPostPayroll: boolean;
  autoPostPayments: boolean;
  allowSelfValidation: boolean;
  authorizedCurrencies: ComptaCurrency[];
}

export interface ComptaCapabilities {
  comptaRead: boolean;
  comptaWrite: boolean;
  comptaValidate: boolean;
  comptaReverse: boolean;
  comptaClose: boolean;
  comptaSettings: boolean;
  comptaAudit: boolean;
  comptaExport: boolean;
  comptaPayroll: boolean;
  comptaBank: boolean;
}

export interface ComptaContext {
  entity: ComptaEntity;
  fiscalYear: ComptaFiscalYear;
  periods: ComptaPeriod[];
  flags: ComptaFlags;
  capabilities: ComptaCapabilities;
}

export type AccountPurpose =
  | 'payroll_expense'
  | 'payroll_payable'
  | 'withdrawal_cash'
  | 'withdrawal_bank'
  | 'withdrawal_mobile_money'
  | 'withdrawal_other'
  | 'adjustment_charge'
  | 'opening_balance';

export interface AccountMapping {
  id: string;
  entityId: string;
  purpose: AccountPurpose;
  accountId: string;
  accountCode: string;
  accountLabel: string;
  updatedAt: string;
}

export interface PayrollBatchLine {
  id: string;
  batchId: string;
  remunerationId: string;
  collaboratorId: string;
  collaboratorName: string;
  amountMinor: string;
  currency: ComptaCurrency;
  sourceVersion: number;
}

export interface PayrollBatch {
  id: string;
  entityId: string;
  period: string;
  currency: ComptaCurrency;
  status: 'draft' | 'posted' | 'cancelled';
  entryId: string | null;
  entryNumber: string | null;
  version: number;
  createdBy: string;
  postedAt: string | null;
  postedBy: string | null;
  createdAt: string;
  totalMinor: string;
  lineCount: number;
}

export interface RhRemuneration {
  id: string;
  collaboratorId: string;
  collaboratorName: string;
  period: string;
  currency: ComptaCurrency;
  amountMinor: string;
  status: 'draft' | 'validated' | 'cancelled';
  version: number;
  validatedAt: string | null;
}

export interface RhWithdrawal {
  id: string;
  collaboratorId: string;
  collaboratorName: string;
  currency: ComptaCurrency;
  amountMinor: string;
  method: 'mobile_money' | 'virement' | 'especes' | 'autre';
  status: string;
  paymentDate: string | null;
  paymentReference: string | null;
  version: number;
}

export interface RhAdjustment {
  id: string;
  collaboratorId: string;
  collaboratorName: string;
  currency: ComptaCurrency;
  direction: 'credit' | 'debit';
  amountMinor: string;
  reason: string;
  status: 'draft' | 'validated' | 'cancelled';
  version: number;
  validatedAt: string | null;
  createdAt: string;
}

export interface RhOpeningBalance {
  id: string;
  collaboratorId: string;
  collaboratorName: string;
  currency: ComptaCurrency;
  throughMonth: string;
  amountMinor: string;
  createdAt: string;
}

export interface RhReconciliationRow {
  sourceType: 'rh_payroll' | 'rh_withdrawal' | 'rh_adjustment' | 'rh_opening';
  label: string;
  rhTotalMinor: string;
  comptaTotalMinor: string;
  differenceMinor: string;
  rhCount: number;
  comptaCount: number;
  unpostedCount: number;
  balanced: boolean;
}
