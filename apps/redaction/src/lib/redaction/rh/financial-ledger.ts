import 'server-only';
import { db } from './database';
import { formatMinorUnits, type RhCurrency } from './money';

export type LedgerMovementKind = 'deposit' | 'withdrawal' | 'remuneration' | 'adjustment';
export type LedgerKindFilter = 'all' | 'treasury' | LedgerMovementKind;
export type LedgerProviderFilter = 'all' | 'pawapay' | 'maishapay' | 'saspay' | 'cryptomus' | 'kotanipay' | 'manual';
export type LedgerStatusBucket = 'all' | 'settled' | 'pending' | 'failed';
export type LedgerModeFilter = 'all' | 'sandbox' | 'live';

export interface FinancialLedgerQuery {
  kind?: LedgerKindFilter;
  provider?: LedgerProviderFilter;
  currency?: 'all' | RhCurrency;
  status?: LedgerStatusBucket;
  mode?: LedgerModeFilter;
  from?: string;
  to?: string;
  search?: string;
  limit?: number;
}

export interface FinancialMovementEntry {
  id: string;
  kind: LedgerMovementKind;
  direction: 'in' | 'out' | 'credit' | 'debit';
  occurredAt: string;
  dateYmd: string;
  reference: string;
  providerTxId: string | null;
  provider: 'pawapay' | 'maishapay' | 'saspay' | 'cryptomus' | 'kotanipay' | 'manual';
  gatewayMode: 'sandbox' | 'live' | null;
  sourceLabel: string;
  counterparty: string;
  accountHint: string;
  channelLabel: string;
  currency: RhCurrency;
  amountMinor: string;
  feeMinor: string | null;
  requestedCurrency: RhCurrency | null;
  requestedAmountMinor: string | null;
  fxRateUsed: number | null;
  statusBucket: 'settled' | 'pending' | 'failed';
  rawStatus: string;
  autoDisbursed: boolean;
  note: string;
  collaboratorId: string | null;
  canSyncGateway: boolean;
}

export interface CurrencyFlowSummary {
  currency: RhCurrency;
  depositsPaidMinor: string;
  depositsPendingMinor: string;
  depositsFailedMinor: string;
  depositsCount: number;
  withdrawalsPaidMinor: string;
  withdrawalsPendingMinor: string;
  withdrawalsFailedMinor: string;
  withdrawalsCount: number;
  gatewayFeesMinor: string;
  netCashflowMinor: string;
  remunerationsValidatedMinor: string;
  adjustmentsNetMinor: string;
}

export interface GatewaySummaryRow {
  provider: 'pawapay' | 'maishapay' | 'saspay' | 'cryptomus' | 'kotanipay' | 'manual';
  label: string;
  depositsUsdMinor: string;
  depositsCdfMinor: string;
  payoutsUsdMinor: string;
  payoutsCdfMinor: string;
  pendingCount: number;
  settledCount: number;
  failedCount: number;
}

export interface FinancialLedgerSnapshot {
  generatedAt: string;
  filters: {
    kind: LedgerKindFilter;
    provider: LedgerProviderFilter;
    currency: 'all' | RhCurrency;
    status: LedgerStatusBucket;
    mode: LedgerModeFilter;
    from: string;
    to: string;
    search: string;
  };
  totalsByCurrency: Record<RhCurrency, CurrencyFlowSummary>;
  byGateway: GatewaySummaryRow[];
  totalMatchedCount: number;
  movements: FinancialMovementEntry[];
}

function cleanDateParam(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function isMissingSchemaError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === '42P01' || code === '42703';
}

function gatewayLabel(provider: FinancialMovementEntry['provider']): string {
  if (provider === 'pawapay') return 'pawaPay';
  if (provider === 'maishapay') return 'MaishaPay';
  if (provider === 'saspay') return 'SasPay';
  if (provider === 'cryptomus') return 'Cryptomus';
  if (provider === 'kotanipay') return 'Kotani Pay';
  return 'Manuel / RH';
}

function operatorDisplay(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return 'Mobile Money';
  if (clean.includes('mpesa') || clean.includes('vodacom')) return 'M-Pesa Vodacom';
  if (clean.includes('airtel')) return 'Airtel Money';
  if (clean.includes('orange')) return 'Orange Money';
  if (clean.includes('africell') || clean.includes('afrimoney')) return 'Africell Money';
  if (clean === 'card') return 'Carte bancaire';
  if (clean === 'crypto' || clean.startsWith('usdt') || clean.startsWith('usdc') || clean === 'btc' || clean === 'eth' || clean === 'ltc' || clean === 'trx' || clean === 'ton' || clean === 'sol') return `Crypto (${raw.toUpperCase()})`;
  if (clean === 'virement') return 'Virement bancaire';
  if (clean === 'especes') return 'Espèces';
  return raw;
}

function withdrawalBucket(status: string): 'settled' | 'pending' | 'failed' {
  if (status === 'paid') return 'settled';
  if (status === 'rejected' || status === 'cancelled') return 'failed';
  return 'pending';
}

function normalizeProvider(raw: string | null | undefined): FinancialMovementEntry['provider'] {
  const clean = (raw ?? '').trim().toLowerCase();
  if (clean === 'pawapay') return 'pawapay';
  if (clean === 'maishapay') return 'maishapay';
  if (clean === 'saspay') return 'saspay';
  if (clean === 'cryptomus') return 'cryptomus';
  if (clean === 'kotanipay') return 'kotanipay';
  return 'manual';
}

export async function queryFinancialLedger(query: FinancialLedgerQuery = {}): Promise<FinancialLedgerSnapshot> {
  const kind: LedgerKindFilter = query.kind ?? 'all';
  const provider: LedgerProviderFilter = query.provider ?? 'all';
  const currency: 'all' | RhCurrency = query.currency === 'USD' || query.currency === 'CDF' ? query.currency : 'all';
  const status: LedgerStatusBucket = query.status ?? 'all';
  const mode: LedgerModeFilter = query.mode ?? 'all';
  const from = cleanDateParam(query.from);
  const to = cleanDateParam(query.to);
  const search = (query.search ?? '').trim();
  const limit = Math.min(Math.max(10, Math.trunc(query.limit ?? 200)), 2000);

  const client = await db().connect();
  const allEntries: FinancialMovementEntry[] = [];

  try {
    const includeDeposits = kind === 'all' || kind === 'treasury' || kind === 'deposit';
    const includeWithdrawals = kind === 'all' || kind === 'treasury' || kind === 'withdrawal';
    const includeRemunerations = kind === 'all' || kind === 'remuneration';
    const includeAdjustments = kind === 'all' || kind === 'adjustment';

    // 1. Dépôts / Encaissements (payin_transactions)
    if (includeDeposits && provider !== 'saspay' && provider !== 'manual') {
      try {
        const res = await client.query<{
          id: string;
          reference: string;
          provider: string;
          gateway_mode: number;
          source: string;
          channel: string;
          operator: string;
          currency: RhCurrency;
          amount_minor: string;
          phone: string;
          customer_name: string;
          motif: string;
          provider_tx_id: string | null;
          status: 'pending' | 'paid' | 'failed';
          provider_status: string | null;
          provider_error: string | null;
          fee_minor: string | null;
          created_at: Date | string;
          paid_at: Date | string | null;
        }>(
          `SELECT id::text, reference, provider, gateway_mode, source, channel, operator,
                  currency, amount_minor::text, phone, customer_name, motif,
                  provider_tx_id, status, provider_status, provider_error, fee_minor::text,
                  created_at, paid_at
           FROM redaction_rh.payin_transactions
           WHERE ($1::text = 'all' OR currency = $1::text)
             AND ($2::text = 'all' OR provider = $2::text)
             AND ($3::text = 'all' OR ($3::text = 'live' AND gateway_mode = 1) OR ($3::text = 'sandbox' AND gateway_mode = 0))
             AND ($4::text = '' OR (COALESCE(paid_at, created_at) AT TIME ZONE 'Africa/Kinshasa')::date >= NULLIF($4::text, '')::date)
             AND ($5::text = '' OR (COALESCE(paid_at, created_at) AT TIME ZONE 'Africa/Kinshasa')::date <= NULLIF($5::text, '')::date)
           ORDER BY COALESCE(paid_at, created_at) DESC
           LIMIT 1500`,
          [currency, provider === 'pawapay' || provider === 'maishapay' || provider === 'cryptomus' || provider === 'kotanipay' ? provider : 'all', mode, from, to],
        );

        for (const r of res.rows) {
          const prov = normalizeProvider(r.provider);
          const occurred = new Date(r.paid_at ?? r.created_at);
          const dateYmd = occurred.toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
          const bucket: 'settled' | 'pending' | 'failed' = r.status === 'paid' ? 'settled' : r.status === 'failed' ? 'failed' : 'pending';
          allEntries.push({
            id: `payin:${r.id}`,
            kind: 'deposit',
            direction: 'in',
            occurredAt: occurred.toISOString(),
            dateYmd,
            reference: r.reference,
            providerTxId: r.provider_tx_id,
            provider: prov,
            gatewayMode: r.gateway_mode === 1 ? 'live' : 'sandbox',
            sourceLabel: r.source === 'soutenir' ? 'Soutien public (/soutenir)' : 'Approvisionnement Admin RH',
            counterparty: r.customer_name || (r.source === 'soutenir' ? 'Lecteur Wab-infos' : 'Administration RH'),
            accountHint: r.phone || '',
            channelLabel: r.channel === 'CARD' ? 'Carte Visa/Mastercard' : r.channel === 'CRYPTO' ? `Crypto (${(r.operator || 'USDT').toUpperCase()})` : operatorDisplay(r.operator),
            currency: r.currency,
            amountMinor: r.amount_minor,
            feeMinor: r.fee_minor,
            requestedCurrency: null,
            requestedAmountMinor: null,
            fxRateUsed: null,
            statusBucket: bucket,
            rawStatus: r.provider_status || r.status,
            autoDisbursed: true,
            note: r.status === 'failed' && r.provider_error ? `${r.motif} — ${r.provider_error}` : r.motif,
            collaboratorId: null,
            canSyncGateway: bucket === 'pending' && (prov === 'pawapay' || prov === 'maishapay' || prov === 'cryptomus' || prov === 'kotanipay'),
          });
        }
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
      }
    }

    // 2. Retraits / Décaissements (withdrawals)
    if (includeWithdrawals) {
      try {
        const res = await client.query<{
          id: string;
          collaborator_id: string;
          first_name: string;
          last_name: string;
          currency: RhCurrency;
          amount_minor: string;
          disbursed_currency: RhCurrency | null;
          disbursed_amount_minor: string | null;
          fx_rate_used: string | null;
          method: string;
          payout_label: string | null;
          pm_provider: string | null;
          pm_account: string | null;
          status: string;
          payout_provider: string | null;
          provider_payout_id: string | null;
          provider_status: string | null;
          provider_error: string | null;
          payment_reference: string | null;
          payment_date_ymd: string | null;
          updated_at: Date | string | null;
          decision_note: string | null;
          auto_disbursed: boolean | null;
          created_at: Date | string;
        }>(
          `SELECT w.id::text, w.collaborator_id::text, c.first_name, c.last_name,
                  w.currency, w.amount_minor::text,
                  w.disbursed_currency, w.disbursed_amount_minor::text, w.fx_rate_used::text,
                  w.method, w.payout_label, pm.provider AS pm_provider, pm.account_number AS pm_account,
                  w.status, w.payout_provider, w.provider_payout_id, w.provider_status, w.provider_error,
                  w.payment_reference, to_char(w.payment_date, 'YYYY-MM-DD') AS payment_date_ymd, w.updated_at, w.decision_note, w.auto_disbursed, w.created_at
           FROM redaction_rh.withdrawals w
           JOIN redaction_rh.collaborators c ON c.id = w.collaborator_id
           LEFT JOIN redaction_rh.payout_methods pm ON pm.id = w.payout_method_id
           WHERE ($1::text = 'all' OR COALESCE(w.disbursed_currency, w.currency) = $1::text)
             AND ($2::text = '' OR COALESCE(w.payment_date::date, (COALESCE(w.updated_at, w.created_at) AT TIME ZONE 'Africa/Kinshasa')::date) >= NULLIF($2::text, '')::date)
             AND ($3::text = '' OR COALESCE(w.payment_date::date, (COALESCE(w.updated_at, w.created_at) AT TIME ZONE 'Africa/Kinshasa')::date) <= NULLIF($3::text, '')::date)
           ORDER BY COALESCE(w.payment_date::timestamptz, w.updated_at, w.created_at) DESC
           LIMIT 1500`,
          [currency, from, to],
        );

        for (const r of res.rows) {
          const prov = normalizeProvider(r.payout_provider);
          if (provider !== 'all' && prov !== provider) continue;
          // Withdrawals n'ont pas de colonne gateway_mode explicite ; si mode !== 'all', on exclut uniquement les manuels
          if (mode !== 'all' && prov === 'manual') continue;

          const effectiveCurrency = r.disbursed_currency ?? r.currency;
          const effectiveMinor = r.disbursed_amount_minor ?? r.amount_minor;
          const updatedOrCreated = new Date(r.updated_at ?? r.created_at);
          const updatedYmd = updatedOrCreated.toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
          const dateYmd = r.payment_date_ymd || updatedYmd;
          const occurred = r.payment_date_ymd && r.payment_date_ymd !== updatedYmd
            ? new Date(`${r.payment_date_ymd}T12:00:00Z`)
            : updatedOrCreated;
          const bucket = withdrawalBucket(r.status);
          const ref = r.payment_reference?.trim() || `#${r.id.slice(0, 8).toUpperCase()}`;
          const converted = Boolean(r.disbursed_currency && r.disbursed_currency !== r.currency);

          allEntries.push({
            id: `withdrawal:${r.id}`,
            kind: 'withdrawal',
            direction: 'out',
            occurredAt: occurred.toISOString(),
            dateYmd,
            reference: ref,
            providerTxId: r.provider_payout_id,
            provider: prov,
            gatewayMode: null,
            sourceLabel: r.auto_disbursed ? 'Retrait collaborateur (Auto)' : 'Retrait collaborateur (Validation RH)',
            counterparty: `${r.first_name} ${r.last_name}`.trim(),
            accountHint: r.pm_account || r.payout_label || '',
            channelLabel: operatorDisplay(r.pm_provider || r.method),
            currency: effectiveCurrency,
            amountMinor: effectiveMinor,
            feeMinor: null,
            requestedCurrency: converted ? r.currency : null,
            requestedAmountMinor: converted ? r.amount_minor : null,
            fxRateUsed: r.fx_rate_used ? Number(r.fx_rate_used) : null,
            statusBucket: bucket,
            rawStatus: r.provider_status ? `${r.status} (${r.provider_status})` : r.status,
            autoDisbursed: Boolean(r.auto_disbursed),
            note: r.provider_error || r.decision_note || (converted ? `Converti depuis ${formatMinorUnits(BigInt(r.amount_minor), r.currency)}` : ''),
            collaboratorId: r.collaborator_id,
            canSyncGateway: r.status === 'processing' && (prov === 'pawapay' || prov === 'maishapay' || prov === 'saspay' || prov === 'cryptomus' || prov === 'kotanipay'),
          });
        }
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
      }
    }

    // 3. Rémunérations mensuelles validées
    if (includeRemunerations && (provider === 'all' || provider === 'manual') && mode === 'all') {
      try {
        const res = await client.query<{
          id: string;
          collaborator_id: string;
          first_name: string;
          last_name: string;
          team: string | null;
          currency: RhCurrency;
          amount_minor: string;
          month: string;
          validated_at: Date | string | null;
          created_at: Date | string;
        }>(
          `SELECT r.id::text, r.collaborator_id::text, c.first_name, c.last_name, c.team,
                  r.currency, r.amount_minor::text, to_char(r.period, 'YYYY-MM') AS month,
                  r.validated_at, r.created_at
           FROM redaction_rh.remunerations r
           JOIN redaction_rh.collaborators c ON c.id = r.collaborator_id
           WHERE r.status = 'validated'
             AND ($1::text = 'all' OR r.currency = $1::text)
             AND ($2::text = '' OR COALESCE((r.validated_at AT TIME ZONE 'Africa/Kinshasa')::date, r.period) >= NULLIF($2::text, '')::date)
             AND ($3::text = '' OR COALESCE((r.validated_at AT TIME ZONE 'Africa/Kinshasa')::date, r.period) <= NULLIF($3::text, '')::date)
           ORDER BY COALESCE(r.validated_at, r.created_at) DESC
           LIMIT 1000`,
          [currency, from, to],
        );

        for (const r of res.rows) {
          const occurred = new Date(r.validated_at ?? r.created_at);
          const dateYmd = occurred.toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
          allEntries.push({
            id: `remuneration:${r.id}`,
            kind: 'remuneration',
            direction: 'credit',
            occurredAt: occurred.toISOString(),
            dateYmd,
            reference: `REM-${r.month}`,
            providerTxId: null,
            provider: 'manual',
            gatewayMode: null,
            sourceLabel: `Rémunération validée (${r.month})`,
            counterparty: `${r.first_name} ${r.last_name}`.trim(),
            accountHint: r.team || '',
            channelLabel: 'Crédit solde RH',
            currency: r.currency,
            amountMinor: r.amount_minor,
            feeMinor: null,
            requestedCurrency: null,
            requestedAmountMinor: null,
            fxRateUsed: null,
            statusBucket: 'settled',
            rawStatus: 'validated',
            autoDisbursed: false,
            note: `Paie mensuelle ${r.month}`,
            collaboratorId: r.collaborator_id,
            canSyncGateway: false,
          });
        }
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
      }
    }

    // 4. Ajustements de solde validés
    if (includeAdjustments && (provider === 'all' || provider === 'manual') && mode === 'all') {
      try {
        const res = await client.query<{
          id: string;
          collaborator_id: string;
          first_name: string;
          last_name: string;
          currency: RhCurrency;
          direction: 'credit' | 'debit';
          amount_minor: string;
          reason: string;
          validated_at: Date | string | null;
          created_at: Date | string;
        }>(
          `SELECT a.id::text, a.collaborator_id::text, c.first_name, c.last_name,
                  a.currency, a.direction, a.amount_minor::text, a.reason,
                  a.validated_at, a.created_at
           FROM redaction_rh.balance_adjustments a
           JOIN redaction_rh.collaborators c ON c.id = a.collaborator_id
           WHERE a.status = 'validated'
             AND ($1::text = 'all' OR a.currency = $1::text)
             AND ($2::text = '' OR (COALESCE(a.validated_at, a.created_at) AT TIME ZONE 'Africa/Kinshasa')::date >= NULLIF($2::text, '')::date)
             AND ($3::text = '' OR (COALESCE(a.validated_at, a.created_at) AT TIME ZONE 'Africa/Kinshasa')::date <= NULLIF($3::text, '')::date)
           ORDER BY COALESCE(a.validated_at, a.created_at) DESC
           LIMIT 1000`,
          [currency, from, to],
        );

        for (const r of res.rows) {
          const occurred = new Date(r.validated_at ?? r.created_at);
          const dateYmd = occurred.toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
          allEntries.push({
            id: `adjustment:${r.id}`,
            kind: 'adjustment',
            direction: r.direction === 'debit' ? 'debit' : 'credit',
            occurredAt: occurred.toISOString(),
            dateYmd,
            reference: `ADJ-${r.id.slice(0, 8).toUpperCase()}`,
            providerTxId: null,
            provider: 'manual',
            gatewayMode: null,
            sourceLabel: r.direction === 'debit' ? 'Retenue / Débit RH' : 'Prime / Crédit RH',
            counterparty: `${r.first_name} ${r.last_name}`.trim(),
            accountHint: '',
            channelLabel: 'Ajustement solde',
            currency: r.currency,
            amountMinor: r.amount_minor,
            feeMinor: null,
            requestedCurrency: null,
            requestedAmountMinor: null,
            fxRateUsed: null,
            statusBucket: 'settled',
            rawStatus: r.direction,
            autoDisbursed: false,
            note: r.reason || '',
            collaboratorId: r.collaborator_id,
            canSyncGateway: false,
          });
        }
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
      }
    }
  } finally {
    client.release();
  }

  const normalizedSearch = search.toLowerCase();
  const filtered = allEntries
    .filter((entry) => {
      if (status !== 'all' && entry.statusBucket !== status) return false;
      if (!normalizedSearch) return true;
      const hay = [
        entry.reference,
        entry.providerTxId ?? '',
        entry.counterparty,
        entry.accountHint,
        entry.channelLabel,
        entry.sourceLabel,
        entry.note,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(normalizedSearch);
    })
    .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : 0));

  const totals = {
    USD: {
      currency: 'USD' as const,
      depositsPaid: BigInt(0),
      depositsPending: BigInt(0),
      depositsFailed: BigInt(0),
      depositsCount: 0,
      withdrawalsPaid: BigInt(0),
      withdrawalsPending: BigInt(0),
      withdrawalsFailed: BigInt(0),
      withdrawalsCount: 0,
      gatewayFees: BigInt(0),
      remunerations: BigInt(0),
      adjustmentsNet: BigInt(0),
    },
    CDF: {
      currency: 'CDF' as const,
      depositsPaid: BigInt(0),
      depositsPending: BigInt(0),
      depositsFailed: BigInt(0),
      depositsCount: 0,
      withdrawalsPaid: BigInt(0),
      withdrawalsPending: BigInt(0),
      withdrawalsFailed: BigInt(0),
      withdrawalsCount: 0,
      gatewayFees: BigInt(0),
      remunerations: BigInt(0),
      adjustmentsNet: BigInt(0),
    },
  };

  const gatewayAccum = new Map<
    FinancialMovementEntry['provider'],
    {
      provider: FinancialMovementEntry['provider'];
      depositsUsd: bigint;
      depositsCdf: bigint;
      payoutsUsd: bigint;
      payoutsCdf: bigint;
      pending: number;
      settled: number;
      failed: number;
    }
  >();

  for (const key of ['pawapay', 'maishapay', 'saspay', 'cryptomus', 'kotanipay', 'manual'] as const) {
    gatewayAccum.set(key, {
      provider: key,
      depositsUsd: BigInt(0),
      depositsCdf: BigInt(0),
      payoutsUsd: BigInt(0),
      payoutsCdf: BigInt(0),
      pending: 0,
      settled: 0,
      failed: 0,
    });
  }

  for (const entry of filtered) {
    const t = totals[entry.currency];
    const amount = BigInt(entry.amountMinor);
    const fee = entry.feeMinor ? BigInt(entry.feeMinor) : BigInt(0);
    const gw = gatewayAccum.get(entry.provider)!;

    if (entry.kind === 'deposit') {
      t.depositsCount += 1;
      if (entry.statusBucket === 'settled') {
        t.depositsPaid += amount;
        t.gatewayFees += fee;
        if (entry.currency === 'USD') gw.depositsUsd += amount;
        else gw.depositsCdf += amount;
        gw.settled += 1;
      } else if (entry.statusBucket === 'pending') {
        t.depositsPending += amount;
        gw.pending += 1;
      } else {
        t.depositsFailed += amount;
        gw.failed += 1;
      }
    } else if (entry.kind === 'withdrawal') {
      t.withdrawalsCount += 1;
      if (entry.statusBucket === 'settled') {
        t.withdrawalsPaid += amount;
        if (entry.currency === 'USD') gw.payoutsUsd += amount;
        else gw.payoutsCdf += amount;
        gw.settled += 1;
      } else if (entry.statusBucket === 'pending') {
        t.withdrawalsPending += amount;
        gw.pending += 1;
      } else {
        t.withdrawalsFailed += amount;
        gw.failed += 1;
      }
    } else if (entry.kind === 'remuneration') {
      t.remunerations += amount;
    } else if (entry.kind === 'adjustment') {
      t.adjustmentsNet += entry.direction === 'debit' ? -amount : amount;
    }
  }

  const formatCurSummary = (cur: RhCurrency): CurrencyFlowSummary => {
    const s = totals[cur];
    return {
      currency: cur,
      depositsPaidMinor: s.depositsPaid.toString(),
      depositsPendingMinor: s.depositsPending.toString(),
      depositsFailedMinor: s.depositsFailed.toString(),
      depositsCount: s.depositsCount,
      withdrawalsPaidMinor: s.withdrawalsPaid.toString(),
      withdrawalsPendingMinor: s.withdrawalsPending.toString(),
      withdrawalsFailedMinor: s.withdrawalsFailed.toString(),
      withdrawalsCount: s.withdrawalsCount,
      gatewayFeesMinor: s.gatewayFees.toString(),
      netCashflowMinor: (s.depositsPaid - s.withdrawalsPaid).toString(),
      remunerationsValidatedMinor: s.remunerations.toString(),
      adjustmentsNetMinor: s.adjustmentsNet.toString(),
    };
  };

  const byGateway: GatewaySummaryRow[] = Array.from(gatewayAccum.values()).map((row) => ({
    provider: row.provider,
    label: gatewayLabel(row.provider),
    depositsUsdMinor: row.depositsUsd.toString(),
    depositsCdfMinor: row.depositsCdf.toString(),
    payoutsUsdMinor: row.payoutsUsd.toString(),
    payoutsCdfMinor: row.payoutsCdf.toString(),
    pendingCount: row.pending,
    settledCount: row.settled,
    failedCount: row.failed,
  }));

  return {
    generatedAt: new Date().toISOString(),
    filters: { kind, provider, currency, status, mode, from, to, search },
    totalsByCurrency: {
      USD: formatCurSummary('USD'),
      CDF: formatCurSummary('CDF'),
    },
    byGateway,
    totalMatchedCount: filtered.length,
    movements: filtered.slice(0, limit),
  };
}

function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildFinancialLedgerCsv(snapshot: FinancialLedgerSnapshot): string {
  const headers = [
    'Date',
    'Heure UTC',
    'Type',
    'Passerelle',
    'Mode',
    'Référence',
    'ID Passerelle',
    'Origine',
    'Tiers / Bénéficiaire',
    'Opérateur / Moyen',
    'Compte / Téléphone',
    'Entrée (+)',
    'Sortie (-)',
    'Devise',
    'Frais',
    'Statut',
    'Note / Motif',
  ];

  const lines = [headers.map(csvCell).join(';')];
  for (const row of snapshot.movements) {
    const decimal = (Number(row.amountMinor) / 100).toFixed(2);
    const fee = row.feeMinor ? (Number(row.feeMinor) / 100).toFixed(2) : '';
    const isIn = row.direction === 'in' || row.direction === 'credit';
    const typeLabel =
      row.kind === 'deposit'
        ? 'Dépôt (Encaissement)'
        : row.kind === 'withdrawal'
          ? 'Retrait (Décaissement)'
          : row.kind === 'remuneration'
            ? 'Rémunération validée'
            : 'Ajustement RH';

    lines.push(
      [
        row.dateYmd,
        row.occurredAt.slice(11, 19),
        typeLabel,
        gatewayLabel(row.provider),
        row.gatewayMode ?? '-',
        row.reference,
        row.providerTxId ?? '',
        row.sourceLabel,
        row.counterparty,
        row.channelLabel,
        row.accountHint,
        isIn ? decimal : '',
        !isIn ? decimal : '',
        row.currency,
        fee,
        row.rawStatus,
        row.note,
      ]
        .map((val) => csvCell(String(val)))
        .join(';'),
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
