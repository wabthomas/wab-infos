'use client';
import { useRhNotice } from './use-rh-notice';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { AlertTriangle, ArrowDownUp, Banknote, Check, CheckCircle2, Clock3, Coins, Landmark, Loader2, PlusCircle, Send, Smartphone, Wallet, WalletCards, X } from 'lucide-react';
import { MyPaymentHistory } from './my-payment-history';
import { BalanceHero } from './balance-hero';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { useEditorKeyboardInset } from '@/lib/redaction/use-editor-keyboard-inset';
import { formatMinorUnits, parseMonthlyAmount, type RhCurrency } from '@/lib/redaction/rh/money';
import { repairLegacyMojibake } from '@/lib/redaction/rh/repair-text';
import {
  collaboratorDecisionNote,
  collaboratorWithdrawalReference,
  isAggregatorReference,
  validateWithdrawal,
  payoutKindForWithdrawal,
  type Balance,
  type Withdrawal,
  type WithdrawalMethod,
} from '@/lib/redaction/rh/withdrawals';
import { BANK_PROVIDERS, MOBILE_MONEY_PROVIDERS, type PayoutMethod } from '@/lib/redaction/rh/payouts';

const endpoint = '/api/redaction/rh/mon-espace/retraits';
const statuses = {
  pending: 'En attente',
  approved: 'Approuvée',
  processing: 'En cours',
  rejected: 'Refusée',
  cancelled: 'Annulée',
  paid: 'Payée',
} as const;
const statusTones: Record<string, string> = {
  pending: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  approved: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  processing: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  paid: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  rejected: 'bg-rose-500/10 text-rose-700 dark:text-rose-400',
  cancelled: 'bg-muted text-muted-foreground',
};
type PayoutPolicy = {
  provider?: 'saspay' | 'maishapay' | 'pawapay' | 'cryptomus' | 'kotanipay';
  supportsUsdNative?: boolean;
  saspayEnabled: boolean;
  mode: 'sandbox' | 'live';
  autoPayoutEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number | null;
  allocationMode?: 'prorata' | 'fifo';
  treasuryRemainingCdfMinor: string | null;
  maxWithdrawableMinor: { CDF: string | null; USD: string | null };
  treasuryLimited: { CDF: boolean; USD: boolean };
};

function minorToEditableDecimal(minor: string): string {
  const value = BigInt(minor);
  const units = value / BigInt(100);
  const cents = (value % BigInt(100)).toString().padStart(2, '0');
  return cents === '00' ? units.toString() : `${units}.${cents}`;
}
const methodsList = {
  mobile_money: 'Mobile Money',
  virement: 'Virement',
  crypto: 'Crypto (USDT/BTC)',
  especes: 'Espèces',
  autre: 'Autre',
} as const;
const methodIcons = { mobile_money: Smartphone, virement: Landmark, crypto: Coins, especes: Banknote, autre: Wallet } as const;

type WithdrawalFilter = 'all' | 'pending' | 'settled' | 'cancelled';
const historyFilters: ReadonlyArray<{ value: WithdrawalFilter; label: string; statuses: readonly string[] }> = [
  { value: 'all', label: 'Toutes', statuses: [] },
  { value: 'pending', label: 'En attente', statuses: ['pending'] },
  { value: 'settled', label: 'Validées-payées', statuses: ['approved', 'processing', 'paid'] },
  { value: 'cancelled', label: 'Annulées-refusées', statuses: ['rejected', 'cancelled'] },
];

function withdrawalRef(withdrawal: Withdrawal): string {
  return collaboratorWithdrawalReference(withdrawal);
}

export function MyWithdrawals({
  enabled = true,
  initialCurrency,
}: {
  enabled?: boolean;
  initialCurrency?: RhCurrency;
} = {}) {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [items, setItems] = useState<Withdrawal[]>([]);
  const [payoutPolicy, setPayoutPolicy] = useState<PayoutPolicy | null>(null);
  const [methods, setMethods] = useState<PayoutMethod[]>([]);
  const [logos, setLogos] = useState<Record<string, string>>({});
  const [payoutMethodId, setPayoutMethodId] = useState('');
  const [currency, setCurrency] = useState<RhCurrency>(initialCurrency ?? 'USD');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<WithdrawalMethod>('mobile_money');
  const [loading, setLoading] = useState(true);
  const [requestOpen, setRequestOpen] = useState(false);
  const [popupFlow, setPopupFlow] = useState<{
    isAuto: boolean;
    phase: 'preparing' | 'sending' | 'processing' | 'paid' | 'pending_review' | 'failed';
    amountLabel: string;
    convertedLabel: string | null;
    withdrawal: Withdrawal | null;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useRhNotice('error');
  const [message, setMessage] = useRhNotice('success');
  const [filter, setFilter] = useState<WithdrawalFilter>('all');
  const key = useRef<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const { keyboardInset } = useEditorKeyboardInset();
  const [viewport, setViewport] = useState({ top: '0px', height: '100dvh' });
  useEffect(() => setMounted(true), []);
  const popupOpen = Boolean(popupFlow);
  const canClosePopup = !popupFlow || Boolean(popupFlow.withdrawal);
  useEffect(() => {
    if (!requestOpen && !popupOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => (requestOpen ? closeRef.current : document.getElementById('withdrawal-success-close'))?.focus());
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) { event.preventDefault(); setRequestOpen(false); setPopupFlow(null); }
      if (event.key !== 'Tab') return;
      const dialog = document.querySelector<HTMLElement>('#withdrawal-request-dialog, #withdrawal-success-dialog');
      const focusable = dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)');
      if (!focusable?.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (!dialog?.contains(document.activeElement)) { event.preventDefault(); first.focus(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', keydown);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', keydown); document.body.style.overflow = previous; requestAnimationFrame(() => triggerRef.current?.focus()); };
  }, [requestOpen, popupOpen]);
  useEffect(() => {
    if (!requestOpen && !popupOpen) return;
    const visual = window.visualViewport;
    if (!visual) return;
    const resize = () => {
      const offsetTop = Math.max(0, visual.offsetTop);
      const visualBottom = visual.height + offsetTop;
      const keyboardBottom = window.innerHeight - Math.max(0, keyboardInset);
      const height = Math.max(120, Math.min(visualBottom, keyboardBottom) - offsetTop);
      setViewport({top: `${Math.max(0, visual.offsetTop)}px`, height: `${height}px`});
      requestAnimationFrame(() => {
        const content = contentRef.current, focused = document.activeElement;
        if (!content || !(focused instanceof HTMLElement) || !content.contains(focused)) return;
        const field = focused.getBoundingClientRect(), bounds = content.getBoundingClientRect();
        if (field.bottom > bounds.bottom - 12) content.scrollTop += field.bottom - bounds.bottom + 12;
      });
    };
    resize();
    visual.addEventListener('resize', resize);
    visual.addEventListener('scroll', resize);
    visual.addEventListener('resize', resize);
    visual.addEventListener('scroll', resize);
    return () => { visual.removeEventListener('resize', resize); visual.removeEventListener('scroll', resize); };
  }, [requestOpen, popupOpen, keyboardInset]);

  const processingWithdrawalId = popupFlow?.phase === 'processing' ? popupFlow.withdrawal?.id ?? null : null;
  useEffect(() => {
    if (!processingWithdrawalId) return;
    let cancelled = false;
    let attempts = 0;
    const timer = window.setInterval(async () => {
      attempts += 1;
      if (attempts > 15 || cancelled) {
        window.clearInterval(timer);
        return;
      }
      try {
        const response = await fetchRedaction(endpoint, { cache: 'no-store' });
        if (!response.ok || cancelled) return;
        const data = await response.json();
        const list = (data.withdrawals ?? []) as Withdrawal[];
        const updated = list.find((entry) => entry.id === processingWithdrawalId);
        if (!updated) return;
        if (updated.status !== 'processing') {
          window.clearInterval(timer);
          setBalances(data.balances ?? []);
          setItems(list);
          if (data.payoutPolicy) setPayoutPolicy(data.payoutPolicy);
          setPopupFlow((current) => {
            if (!current || current.withdrawal?.id !== updated.id) return current;
            const nextPhase =
              updated.status === 'paid'
                ? 'paid'
                : updated.status === 'rejected'
                  ? 'failed'
                  : 'pending_review';
            return { ...current, phase: nextPhase, withdrawal: updated };
          });
        }
      } catch {
        // Ignore polling errors cleanly while waiting for operator webhook/status
      }
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [processingWithdrawalId]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    setError('');
    fetchRedaction(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        setBalances(data.balances ?? []);
        setItems(data.withdrawals ?? []);
        setPayoutPolicy(data.payoutPolicy ?? null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          setError('Impossible de charger vos soldes et retraits.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    fetchRedaction('/api/redaction/rh/mon-espace/moyens', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (response.ok) setMethods((await response.json()).methods ?? []);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [enabled, reload]);

  useEffect(() => {
    const refresh = () => { void fetchRedaction('/api/redaction/rh/mon-espace/moyens', { cache: 'no-store' })
      .then(async response => { if (response.ok) setMethods((await response.json()).methods ?? []); }).catch(() => undefined); };
    window.addEventListener('rh-payouts-changed', refresh);
    return () => window.removeEventListener('rh-payouts-changed', refresh);
  }, []);

  useEffect(() => {
    let active = true;
    const entries = [
      ...MOBILE_MONEY_PROVIDERS.map((entry) => ({ key: `mobile_money:${entry.value}`, asset: `payout-logo-${entry.value}` })),
      ...BANK_PROVIDERS.map((entry) => ({ key: `bank:${entry.value}`, asset: `payout-logo-bank-${entry.value}` })),
    ];
    void Promise.all(entries.map(async (entry) => {
      try {
        const res = await fetchRedaction(`/api/redaction/rh/organisation/assets/${entry.asset}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        return data?.asset ? [entry.key, data.asset] as const : null;
      } catch { return null; }
    })).then((loaded) => { if (active) setLogos(Object.fromEntries(loaded.filter((entry): entry is readonly [string, string] => entry !== null))); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  async function send(methodName: 'POST' | 'PATCH', body: unknown) {
    setBusy(true);
    setError('');
    setMessage('');
    const isAutoAttempt =
      methodName === 'POST' &&
      Boolean(payoutPolicy?.autoPayoutEnabled) &&
      (
        (method === 'mobile_money' && payoutPolicy?.provider !== 'cryptomus' && (currency === 'CDF' || Boolean(payoutPolicy?.allowUsdToCdf) || Boolean(payoutPolicy?.supportsUsdNative))) ||
        (method === 'crypto' && payoutPolicy?.provider === 'cryptomus')
      );

    const startedAt = Date.now();
    if (methodName === 'POST') {
      const formattedDraft = parsedDraftMinor ? formatMinorUnits(parsedDraftMinor, currency) : amount;
      setRequestOpen(false);
      setPopupFlow({
        isAuto: isAutoAttempt,
        phase: 'preparing',
        amountLabel: formattedDraft,
        convertedLabel: convertedCdfPreview,
        withdrawal: null,
      });
    }

    try {
      const responsePromise = fetchRedaction(endpoint, {
        method: methodName,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (methodName === 'POST' && isAutoAttempt) {
        const waitMs = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
        const [response] = await Promise.all([responsePromise, waitMs(750)]);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Opération impossible.');
        setPopupFlow((current) => (current ? { ...current, phase: 'sending' } : current));
        const elapsed = Date.now() - startedAt;
        if (elapsed < 1500) await waitMs(1500 - elapsed);
        key.current = null;
        setAmount('');
        const created = data.withdrawal as Withdrawal;
        const nextPhase: 'paid' | 'processing' | 'pending_review' | 'failed' =
          created.status === 'paid'
            ? 'paid'
            : created.status === 'processing'
              ? 'processing'
              : created.status === 'rejected'
                ? 'failed'
                : 'pending_review';
        setPopupFlow((current) => ({
          isAuto: true,
          phase: nextPhase,
          amountLabel: formatMinorUnits(BigInt(created.amountMinor), created.currency),
          convertedLabel: current?.convertedLabel ?? null,
          withdrawal: created,
        }));
      } else {
        const response = await responsePromise;
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Opération impossible.');
        if (methodName === 'POST') {
          key.current = null;
          setAmount('');
          const created = data.withdrawal as Withdrawal;
          const nextPhase: 'paid' | 'processing' | 'pending_review' | 'failed' =
            created.status === 'paid'
              ? 'paid'
              : created.status === 'processing'
                ? 'processing'
                : created.status === 'rejected'
                  ? 'failed'
                  : 'pending_review';
          setPopupFlow((current) => ({
            isAuto: false,
            phase: nextPhase,
            amountLabel: formatMinorUnits(BigInt(created.amountMinor), created.currency),
            convertedLabel: current?.convertedLabel ?? null,
            withdrawal: created,
          }));
        } else {
          setMessage('Demande annulée.');
        }
      }
      setReload((n) => n + 1);
    } catch (e) {
      if (methodName === 'POST') {
        setPopupFlow(null);
        setRequestOpen(true);
      }
      setError(e instanceof Error ? e.message : 'Opération impossible.');
    } finally {
      setBusy(false);
    }
  }

  const expectedKind = payoutKindForWithdrawal(method);
  const eligibleMethods = useMemo(
    () =>
      expectedKind
        ? methods
            .filter(
              (entry) =>
                entry.active &&
                entry.kind === expectedKind &&
                (entry.currency === currency || expectedKind === 'mobile_money' || expectedKind === 'crypto')
            )
            .sort((a, b) => {
              const sameA = a.currency === currency ? 1 : 0;
              const sameB = b.currency === currency ? 1 : 0;
              if (sameA !== sameB) return sameB - sameA;
              return Number(b.isDefault) - Number(a.isDefault);
            })
        : [],
    [methods, expectedKind, currency]
  );

  useEffect(() => {
    if (!expectedKind) {
      if (payoutMethodId) setPayoutMethodId('');
      return;
    }
    if (!eligibleMethods.some((entry) => entry.id === payoutMethodId)) {
      setPayoutMethodId(eligibleMethods[0]?.id ?? '');
    }
  }, [expectedKind, eligibleMethods, payoutMethodId]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    key.current ??= crypto.randomUUID();
    if (expectedKind && eligibleMethods.length > 0 && !eligibleMethods.some((entry) => entry.id === payoutMethodId)) {
      setError('Sélectionnez le numéro ou compte de destination.');
      return;
    }
    const payload = { key: key.current, currency, amount, method, ...(payoutMethodId ? { payoutMethodId } : {}) };
    if (!validateWithdrawal(payload)) {
      setError('Vérifiez le montant et la devise.');
      return;
    }
    if (payoutMethodId && !eligibleMethods.some((entry) => entry.id === payoutMethodId)) {
      setError('La destination sélectionnée ne correspond pas au moyen de paiement.');
      return;
    }
    void send('POST', payload);
  }

  if (!enabled) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-lg font-bold">Mes soldes et retraits</h2>
        <p className="mt-2 text-sm text-muted-foreground">Les retraits sont désactivés.</p>
      </section>
    );
  }

  const balance = balances.find((entry) => entry.currency === currency) ?? null;
  const available =
    !balance || balance.available === null ? null : formatMinorUnits(BigInt(balance.available), currency);
  const maxWithdrawableRaw = payoutPolicy?.maxWithdrawableMinor?.[currency] ?? balance?.available ?? null;
  const maxWithdrawableFormatted = maxWithdrawableRaw !== null ? formatMinorUnits(BigInt(maxWithdrawableRaw), currency) : available;
  const isTreasuryLimited = payoutPolicy?.treasuryLimited?.[currency] ?? false;
  const parsedDraftMinor = parseMonthlyAmount(amount);
  const convertedCdfPreview =
    currency === 'USD' && method === 'mobile_money' && payoutPolicy?.saspayEnabled && payoutPolicy.allowUsdToCdf && payoutPolicy.usdToCdfRate && parsedDraftMinor && parsedDraftMinor > BigInt(0)
      ? formatMinorUnits(
          ((parsedDraftMinor * BigInt(Math.round(payoutPolicy.usdToCdfRate * 10000)) + BigInt(5000)) / BigInt(10000) + BigInt(50)) / BigInt(100) * BigInt(100),
          'CDF'
        )
      : null;
  const pendingCount = items.filter((item) => item.status === 'pending').length;
  const approvedCount = items.filter((item) => item.status === 'approved' || item.status === 'processing').length;
  const paidCount = items.filter((item) => item.status === 'paid').length;
  const closedCount = items.filter((item) => item.status === 'rejected' || item.status === 'cancelled').length;
  const filterCounts: Record<WithdrawalFilter, number> = {
    all: items.length,
    pending: pendingCount,
    settled: approvedCount + paidCount,
    cancelled: closedCount,
  };
  const activeFilter = historyFilters.find((entry) => entry.value === filter) ?? historyFilters[0];
  const visibleItems =
    filter === 'all' ? items : items.filter((item) => activeFilter.statuses.includes(item.status));

  return (
    <div className="space-y-4">
      <BalanceHero
        balances={balances}
        currency={currency}
        onCurrencyChange={(code) => { setCurrency(code); setPayoutMethodId(''); key.current = null; }}
        withdrawalsEnabled
        loading={loading}
        statementHref="/mon-rh/releve"
        footer={
          <>
            <button
              type="button"
              ref={triggerRef}
              onClick={() => { setError(''); setRequestOpen(open => !open); }}
              disabled={available === null}
              aria-expanded={requestOpen}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-opacity disabled:cursor-not-allowed disabled:opacity-50 ${available === null ? 'bg-white/20 text-white/60' : 'bg-white text-slate-900 hover:opacity-90'}`}
            >
              <PlusCircle className="h-3.5 w-3.5" /> {requestOpen ? 'Fermer' : "Retirer de l'argent"}
            </button>
            <button type="button" onClick={() => window.dispatchEvent(new Event('rh-open-payout-methods'))} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"><WalletCards className="h-4 w-4 shrink-0" aria-hidden="true" />Moyen de Paiement</button>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-300/20 px-2.5 py-1 text-amber-100">
                <Clock3 className="h-3 w-3" /> {pendingCount} en attente
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-300/20 px-2.5 py-1 text-sky-100">
                <ArrowDownUp className="h-3 w-3" /> {approvedCount} approuvée(s)
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-300/20 px-2.5 py-1 text-emerald-100">
                <CheckCircle2 className="h-3 w-3" /> {paidCount} payée(s)
              </span>
            </div>
          </>
        }
      />

      {error && !requestOpen && (
        <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {message && <p role="status" className="text-sm text-primary">{message}</p>}

      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold">Mes demandes de retrait</h2>
            <p className="text-xs text-muted-foreground">Rémunérations validées d’un côté, retraits de l’autre.</p>
          </div>
          <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
            {items.length}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrer l’historique des retraits">
          {historyFilters.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filter === value
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {label} ({filterCounts[value]})
            </button>
          ))}
        </div>
        <div className="mt-3 space-y-2">
          {loading ? (
            <p className="text-sm text-muted-foreground">Chargement…</p>
          ) : failed ? null : items.length === 0 ? (
            <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">Aucune demande de retrait.</p>
          ) : visibleItems.length === 0 ? (
            <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">Aucune demande dans ce filtre.</p>
          ) : (
            visibleItems.map((item) => (
              <article key={item.id} className="rounded-xl border border-border p-3.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      Retrait {withdrawalRef(item)} · {formatMinorUnits(BigInt(item.amountMinor), item.currency)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {methodsList[item.method]}
                      {item.payoutLabel ? ` · ${repairLegacyMojibake(item.payoutLabel)}` : ''}
                      {item.disbursedCurrency === 'CDF' && item.disbursedAmountMinor && item.currency !== 'CDF'
                        ? ` · versé : ${formatMinorUnits(BigInt(item.disbursedAmountMinor), 'CDF')}`
                        : ''}
                      {item.requestedAmountMinor && item.requestedAmountMinor !== item.amountMinor
                        ? ` · partiel sur ${formatMinorUnits(BigInt(item.requestedAmountMinor), item.currency)}`
                        : ''}
                      {item.paymentDate ? ` · payé le ${item.paymentDate}` : ''}
                      {item.paymentReference && !isAggregatorReference(item.paymentReference) ? ` · référence : ${item.paymentReference}` : ''}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      statusTones[item.status] ?? 'bg-muted'
                    }`}
                  >
                    {statuses[item.status]}
                  </span>
                </div>
                {(() => {
                  const cleanNote = collaboratorDecisionNote(item.decisionNote, item.status);
                  return cleanNote ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">Motif : {repairLegacyMojibake(cleanNote)}</p>
                  ) : null;
                })()}
                {item.status === 'pending' && (
                  <button
                    type="button"
                    disabled={busy}
                    className="mt-2 text-xs font-semibold text-red-700 underline dark:text-red-300"
                    onClick={() => {
                      if (window.confirm('Annuler cette demande ?')) {
                        void send('PATCH', { action: 'cancel', id: item.id, version: item.version });
                      }
                    }}
                  >
                    Annuler ma demande
                  </button>
                )}
                {item.status === 'paid' && (
                  <Link
                    href={`/mon-rh/recu/${item.id}`}
                    className="mt-2 inline-flex text-xs font-semibold text-primary underline"
                  >
                    Télécharger le reçu
                  </Link>
                )}
              </article>
            ))
          )}
          {items.length === 500 && (
            <p className="text-xs text-muted-foreground">Les 500 demandes les plus récentes sont affichées.</p>
          )}
        </div>
      </section>

      <MyPaymentHistory refresh={reload} />
      <Link href="/mon-rh/paiements-anciens" className="block rounded-xl border border-border bg-card p-4 text-sm font-semibold text-primary underline">Déclarer un paiement ancien</Link>

      {popupFlow && mounted && createPortal(<div style={{ '--rh-viewport-top': viewport.top, '--rh-viewport-height': viewport.height } as React.CSSProperties} className="fixed inset-x-0 top-[var(--rh-viewport-top)] z-[150] flex h-[var(--rh-viewport-height)] items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget && canClosePopup) setPopupFlow(null); }}>
        <section id="withdrawal-success-dialog" role="dialog" aria-modal="true" aria-labelledby="withdrawal-success-title" aria-describedby="withdrawal-success-description" onKeyDown={event => { if (event.key === 'Escape' && canClosePopup) setPopupFlow(null); }} className="relative w-full max-w-md rounded-t-3xl border border-border bg-card p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center shadow-2xl sm:rounded-3xl sm:p-8">
          <button id="withdrawal-success-close" type="button" disabled={!canClosePopup} aria-label="Fermer" onClick={() => setPopupFlow(null)} className="absolute right-4 top-4 rounded-full p-2 text-muted-foreground hover:bg-muted disabled:opacity-40"><X className="h-5 w-5" /></button>
          <div className={`relative mx-auto mb-5 grid h-24 w-24 place-items-center rounded-full ${
            popupFlow.phase === 'paid'
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
              : popupFlow.phase === 'failed'
                ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
                : popupFlow.phase === 'preparing' || popupFlow.phase === 'sending' || popupFlow.phase === 'processing'
                  ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
          }`}>
            <span className={`absolute inset-1 rounded-full border-2 border-dashed ${
              popupFlow.phase === 'paid'
                ? 'border-emerald-500/50'
                : popupFlow.phase === 'failed'
                  ? 'border-rose-500/50'
                  : popupFlow.phase === 'preparing' || popupFlow.phase === 'sending' || popupFlow.phase === 'processing'
                    ? 'border-sky-500/50 motion-safe:animate-spin motion-reduce:animate-none'
                    : 'border-amber-500/45 motion-safe:animate-spin motion-reduce:animate-none'
            }`} aria-hidden="true" />
            {popupFlow.phase === 'paid' ? (
              <CheckCircle2 className="h-11 w-11" aria-hidden="true" />
            ) : popupFlow.phase === 'failed' ? (
              <AlertTriangle className="h-11 w-11" aria-hidden="true" />
            ) : popupFlow.phase === 'sending' ? (
              <Send className="h-10 w-10 motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              <Clock3 className="h-11 w-11" aria-hidden="true" />
            )}
          </div>

          <h2 id="withdrawal-success-title" className="font-display text-xl font-bold">
            {popupFlow.phase === 'preparing'
              ? 'Traitement de votre demande'
              : popupFlow.phase === 'sending'
                ? 'Envoi vers Mobile Money'
                : popupFlow.phase === 'processing'
                  ? 'Confirmation en cours'
                  : popupFlow.phase === 'paid'
                    ? 'Retrait payé sur Mobile Money'
                    : popupFlow.phase === 'failed'
                      ? 'Paiement non abouti'
                      : 'Demande de retrait envoyée'}
          </h2>

          {popupFlow.isAuto && (
            <ol aria-label="Étapes du paiement automatique" className="mt-4 grid grid-cols-3 gap-2 text-left text-[11px]">
              {[
                { key: 'preparing', label: 'Traitement' },
                { key: 'sending', label: 'Envoi Mobile' },
                {
                  key: 'done',
                  label:
                    popupFlow.phase === 'paid'
                      ? 'Réussi'
                      : popupFlow.phase === 'failed'
                        ? 'Non abouti'
                        : popupFlow.phase === 'pending_review'
                          ? 'Validation Finance'
                          : 'Confirmation',
                },
              ].map((step, idx) => {
                const state = (() => {
                  if (idx === 0) {
                    return popupFlow.phase === 'preparing' ? 'active' : 'done';
                  }
                  if (idx === 1) {
                    if (popupFlow.phase === 'preparing') return 'idle';
                    if (popupFlow.phase === 'sending') return 'active';
                    if (popupFlow.phase === 'failed') return 'error';
                    if (popupFlow.phase === 'pending_review') return 'warn';
                    return 'done';
                  }
                  if (popupFlow.phase === 'paid') return 'done';
                  if (popupFlow.phase === 'failed') return 'error';
                  if (popupFlow.phase === 'pending_review') return 'warn';
                  if (popupFlow.phase === 'processing') return 'active';
                  return 'idle';
                })();
                return (
                  <li
                    key={step.key}
                    className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 font-semibold transition-colors ${
                      state === 'done'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                        : state === 'active'
                          ? 'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300'
                          : state === 'warn'
                            ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                            : state === 'error'
                              ? 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                              : 'border-border bg-muted/40 text-muted-foreground'
                    }`}
                  >
                    {state === 'done' ? (
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : state === 'active' ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-current opacity-60" aria-hidden="true" />
                    )}
                    <span className="truncate">{step.label}</span>
                  </li>
                );
              })}
            </ol>
          )}

          <p id="withdrawal-success-description" className="mt-3 text-sm leading-6 text-muted-foreground">
            {popupFlow.phase === 'preparing'
              ? `Vérification de votre solde et préparation de votre retrait de ${popupFlow.amountLabel}…`
              : popupFlow.phase === 'sending'
                ? `Envoi automatique de ${popupFlow.amountLabel}${popupFlow.convertedLabel ? ` (${popupFlow.convertedLabel})` : ''} vers votre compte Mobile Money…`
                : popupFlow.phase === 'processing'
                  ? `Votre transfert de ${popupFlow.amountLabel} a été transmis à l’opérateur Mobile Money. La confirmation est en cours.`
                  : popupFlow.phase === 'paid'
                    ? `Votre retrait de ${popupFlow.amountLabel} a été crédité automatiquement sur votre compte Mobile Money.`
                    : popupFlow.phase === 'failed'
                      ? `Le transfert automatique de ${popupFlow.amountLabel} n’a pas abouti. Consultez vos notifications ou contactez la Finance.`
                      : `Votre demande de ${popupFlow.amountLabel} a bien été enregistrée et transmise à la Finance pour validation puis paiement.`}
          </p>

          <p className={`mt-4 rounded-xl px-3 py-2 text-xs font-semibold ${
            popupFlow.phase === 'paid'
              ? 'bg-emerald-500/10 text-emerald-900 dark:text-emerald-300'
              : popupFlow.phase === 'failed'
                ? 'bg-rose-500/10 text-rose-900 dark:text-rose-300'
                : popupFlow.phase === 'preparing' || popupFlow.phase === 'sending' || popupFlow.phase === 'processing'
                  ? 'bg-sky-500/10 text-sky-900 dark:text-sky-300'
                  : 'bg-amber-500/10 text-amber-900 dark:text-amber-300'
          }`}>
            {popupFlow.phase === 'paid' && popupFlow.withdrawal
              ? `Paiement confirmé · Dossier ${withdrawalRef(popupFlow.withdrawal)}`
              : popupFlow.phase === 'failed'
                ? 'Opération non finalisée'
                : popupFlow.phase === 'preparing' || popupFlow.phase === 'sending' || popupFlow.phase === 'processing'
                  ? 'Paiement automatique en cours…'
                  : 'En attente de validation Finance · aucun versement effectué pour le moment.'}
          </p>
          <button
            type="button"
            autoFocus
            disabled={!canClosePopup}
            onClick={() => setPopupFlow(null)}
            className="mt-6 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {canClosePopup ? 'Voir mes demandes' : 'Traitement en cours…'}
          </button>
        </section>
      </div>, document.body)}

      {requestOpen && mounted && createPortal(<div style={{ '--rh-viewport-top': viewport.top, '--rh-viewport-height': viewport.height } as React.CSSProperties} className="fixed inset-x-0 top-[var(--rh-viewport-top)] z-[150] flex h-[var(--rh-viewport-height)] items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setRequestOpen(false); }}>
        <form role="dialog" aria-modal="true" aria-labelledby="withdrawal-request-title" id="withdrawal-request-dialog"
          onSubmit={submit} onKeyDown={event => { if (event.key === 'Escape' && !busy) setRequestOpen(false); }}
          className="flex max-h-full w-full max-w-lg min-h-0 flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-2xl sm:max-h-[calc(100%-2rem)] sm:rounded-3xl"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Wallet className="h-6 w-6" aria-hidden="true" /></span><div className="min-w-0"><h2 id="withdrawal-request-title" className="font-display text-lg font-bold">Nouveau retrait</h2><p className="truncate text-xs text-muted-foreground">Solde : {available ?? '—'}{isTreasuryLimited ? ` · Disponible au retrait : ${maxWithdrawableFormatted}` : ''}</p></div></div>
            <button ref={closeRef} type="button" disabled={busy} aria-label="Fermer le formulaire" onClick={() => setRequestOpen(false)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border text-foreground hover:bg-muted disabled:opacity-50"><X className="h-5 w-5" aria-hidden="true" /></button>
          </div>
          <div ref={contentRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
            {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
            {isTreasuryLimited && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                {payoutPolicy?.allocationMode === 'prorata'
                  ? <>Fonds actuellement partagés au prorata : votre part disponible au retrait est de <strong>{maxWithdrawableFormatted}</strong>. Le reste demeure en sécurité dans votre solde.</>
                  : <>Disponibilité actuelle des fonds limitée à <strong>{maxWithdrawableFormatted}</strong>. Vous pouvez effectuer un retrait partiel jusqu’à ce montant ; le reste demeure dans votre solde.</>}
              </p>
            )}
            {convertedCdfPreview && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200">Équivalent crédité sur Mobile Money : <strong>{convertedCdfPreview}</strong> (taux : 1 USD = {payoutPolicy?.usdToCdfRate} CDF).</p>}
            {currency === 'USD' && method === 'mobile_money' && payoutPolicy?.autoPayoutEnabled && !payoutPolicy.allowUsdToCdf && !payoutPolicy.supportsUsdNative && <p className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">Le paiement automatique Mobile Money est restreint aux retraits en CDF. Une demande en USD reste possible et sera traitée par la Finance.</p>}
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <label className="min-w-0 text-sm font-semibold">
                <span className="flex items-center justify-between gap-2">
                  <span>Montant</span>
                  {maxWithdrawableRaw !== null && BigInt(maxWithdrawableRaw) > BigInt(0) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { setAmount(minorToEditableDecimal(maxWithdrawableRaw)); key.current = null; }}
                      className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary hover:bg-primary/15"
                    >
                      Max ({maxWithdrawableFormatted})
                    </button>
                  )}
                </span>
                <input required value={amount} disabled={busy} inputMode="decimal" maxLength={18}
                  onChange={event => { setAmount(event.target.value); key.current = null; }}
                  className="mt-2 block min-h-12 w-full rounded-xl border border-border bg-background px-3 text-base font-normal outline-none focus-visible:ring-2 focus-visible:ring-primary" placeholder="0,00" />
              </label>
              <label className="min-w-0 text-sm font-semibold">Devise
                <select disabled={busy} value={currency} onChange={event => { setCurrency(event.target.value as RhCurrency); setPayoutMethodId(''); key.current = null; }}
                  className="mt-2 block min-h-12 w-full rounded-xl border border-border bg-background px-3 text-base font-normal outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <option value="CDF">CDF</option><option value="USD">USD</option>
                </select>
              </label>
              <fieldset className="min-w-0 sm:col-span-2">
                <legend className="text-sm font-semibold">Moyen de paiement</legend>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(Object.entries(methodsList) as [WithdrawalMethod, string][]).map(([value, label]) => {
                    const Icon = methodIcons[value];
                    return <button key={value} type="button" disabled={busy} aria-pressed={method === value}
                      onClick={() => { setMethod(value); setPayoutMethodId(''); key.current = null; }}
                      className={`flex min-h-14 min-w-0 items-center gap-2 rounded-xl border px-3 text-left text-sm font-semibold transition-colors disabled:opacity-50 ${method === value ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/30' : 'border-border bg-background text-foreground hover:bg-muted'}`}>
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{label}</span>
                    </button>;
                  })}
                </div>
              </fieldset>
              {expectedKind && (
                <div className="min-w-0 sm:col-span-2">
                  <label className="block text-sm font-semibold">Destination
                    {eligibleMethods.length > 0 ? (
                      <span className="mt-2 flex items-center gap-2">
                        <select required disabled={busy} value={payoutMethodId} onChange={event => { setPayoutMethodId(event.target.value); key.current = null; }}
                          className="block min-h-12 w-full rounded-xl border border-border bg-background px-3 text-base font-normal outline-none focus-visible:ring-2 focus-visible:ring-primary">
                          {eligibleMethods.map(entry =>
                            <option key={entry.id} value={entry.id}>
                              {repairLegacyMojibake(entry.provider)} · {repairLegacyMojibake(entry.accountName)} · {entry.accountNumber.slice(-4).padStart(4, '•')}{entry.currency !== currency ? ` (${entry.currency})` : ''}{entry.isDefault ? ' ★' : ''}
                            </option>)}
                        </select>
                        {(() => { const selected = eligibleMethods.find(entry => entry.id === payoutMethodId); const logo = selected ? logos[`${selected.kind}:${selected.provider}`] : undefined; return logo ? <img src={logo} alt="" className="h-10 w-10 shrink-0 rounded-xl border border-border bg-white object-contain p-0.5" /> : null; })()}
                      </span>
                    ) : (
                      <span className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-normal text-amber-900 dark:text-amber-200">
                        <span>Aucun compte {methodsList[method]} actif enregistré pour recevoir ce retrait.</span>
                        <button
                          type="button"
                          onClick={() => { setRequestOpen(false); window.dispatchEvent(new Event('rh-open-payout-methods')); }}
                          className="rounded-lg bg-primary px-3 py-1.5 font-bold text-primary-foreground"
                        >
                          Ajouter un numéro / compte
                        </button>
                      </span>
                    )}
                  </label>
                </div>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-2 border-t border-border bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row-reverse sm:px-6">
            <button type="submit" disabled={busy || available === null} className="inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:w-auto">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>{busy ? 'Envoi…' : 'Envoyer la demande'}</span>
            </button>
            <button type="button" disabled={busy} onClick={() => setRequestOpen(false)} className="inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-border bg-background px-5 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50 sm:w-auto">
              <X className="h-4 w-4 shrink-0" aria-hidden="true" /><span>Annuler</span>
            </button>
          </div>
        </form>
      </div>, document.body)}
    </div>
  );
}
