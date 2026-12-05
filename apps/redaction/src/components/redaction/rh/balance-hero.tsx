'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, Wallet, WalletCards } from 'lucide-react';
import Link from 'next/link';
import { formatMinorUnits, type RhCurrency } from '@/lib/redaction/rh/money';
import type { Balance } from '@/lib/redaction/rh/withdrawals';
import { RH_GRADIENT_FINANCE } from '@/lib/redaction/rh/brand';

const STORAGE_KEY = 'rh-finance-balance-visible';

export function useBalanceVisibility() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try {
      setVisible(window.localStorage.getItem(STORAGE_KEY) === '1');
    } catch {
      setVisible(false);
    }
  }, []);
  function toggle() {
    setVisible((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        setVisible(next);
      }
      return next;
    });
  }
  return { visible, toggle };
}

export function formatBalanceAmount(balance: Balance | null, currency: RhCurrency): string | null {
  if (!balance || balance.available === null) return null;
  return formatMinorUnits(BigInt(balance.available), currency);
}

export function BalanceEyeButton({
  visible,
  onToggle,
  label = 'solde',
}: {
  visible: boolean;
  onToggle: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={visible}
      aria-label={visible ? `Masquer le ${label}` : `Afficher le ${label}`}
      className="inline-grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-slate-900 shadow-sm ring-1 ring-black/5 transition hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
    >
      {visible ? <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" /> : <Eye className="h-[18px] w-[18px]" aria-hidden="true" />}
    </button>
  );
}

export function BalanceHero({
  balances,
  currency,
  onCurrencyChange,
  withdrawalsEnabled,
  loading,
  personLabel,
  footer,
  showCurrencySwitch = true,
  statementHref,
}: {
  balances: Balance[];
  currency: RhCurrency;
  onCurrencyChange?: (currency: RhCurrency) => void;
  withdrawalsEnabled: boolean;
  loading?: boolean;
  personLabel?: string | null;
  footer?: React.ReactNode;
  showCurrencySwitch?: boolean;
  statementHref?: string;
}) {
  const { visible, toggle } = useBalanceVisibility();
  const balance = balances.find((entry) => entry.currency === currency) ?? null;
  const amount = formatBalanceAmount(balance, currency);
  const hasBalance = Boolean(balance && balance.available !== null);
  const display = loading ? null : hasBalance ? (visible ? amount : '••••••') : 'Non établi';

  return (
    <section className={`relative overflow-hidden rounded-2xl ${RH_GRADIENT_FINANCE} p-5 text-white shadow-lg shadow-slate-900/10 sm:p-6`}>
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-24 h-56 w-56 rounded-full border border-white/10 bg-white/5" />
      <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-12 h-44 w-44 rounded-full bg-white/[0.04]" />
      <div className="relative">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-white/90">
              <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
              Mon solde disponible
            </p>
            <div className="mt-1.5 flex items-center gap-2.5">
              <p className="min-w-0 text-3xl font-bold tabular-nums tracking-tight sm:text-4xl">
                {loading ? <Loader2 className="h-7 w-7 animate-spin text-white/60" aria-hidden="true" /> : display}
              </p>
              <BalanceEyeButton visible={visible} onToggle={toggle} />
            </div>
            <p className="mt-1 text-xs text-white/65">
              {personLabel ? `${personLabel} · ` : ''}
              {currency}
              {visible && hasBalance ? ' · disponible pour retrait' : ''}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            {showCurrencySwitch && onCurrencyChange ? (
              <div className="flex rounded-full border border-white/15 bg-white/10 p-1">
                {(['USD', 'CDF'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onCurrencyChange(code)}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors ${
                      currency === code ? 'bg-white text-slate-900' : 'text-white/70 hover:text-white'
                    }`}
                    aria-pressed={currency === code}
                  >
                    {code}
                  </button>
                ))}
              </div>
            ) : null}
            <span className="inline-flex items-center gap-1.5 text-[11px] text-white/60">
              <WalletCards className="h-3.5 w-3.5" aria-hidden="true" />
              {withdrawalsEnabled ? 'Retraits activés' : 'Retraits désactivés'}
            </span>
          </div>
        </div>

        {balance && balance.available !== null ? (
          <dl className="mt-4 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
            <div className="rounded-xl bg-white/10 p-3">
              <dt className="text-white/60">Solde initial</dt>
              <dd className="mt-0.5 font-semibold">
                {!visible ? '••••' : balance.opening === null ? '—' : formatMinorUnits(BigInt(balance.opening), currency)}
              </dd>
            </div>
            <div className="rounded-xl bg-white/10 p-3">
              <dt className="text-white/60">Rémunérations</dt>
              <dd className="mt-0.5 font-semibold">{visible ? formatMinorUnits(BigInt(balance.validated), currency) : '••••'}</dd>
            </div>
            <div className="rounded-xl bg-white/10 p-3">
              <dt className="text-white/60">Réservé</dt>
              <dd className="mt-0.5 font-semibold">{visible ? formatMinorUnits(BigInt(balance.reserved), currency) : '••••'}</dd>
            </div>
            <div className="rounded-xl bg-white/10 p-3">
              <dt className="text-white/60">Payé</dt>
              <dd className="mt-0.5 font-semibold">{visible ? formatMinorUnits(BigInt(balance.paid), currency) : '••••'}</dd>
            </div>
          </dl>
        ) : null}

        {!hasBalance && !loading ? (
          <p className="mt-4 rounded-xl bg-amber-300/15 p-3 text-xs leading-5 text-amber-100">
            Solde non établi pour {currency}. L’administration doit d’abord arrêter la situation du compte.
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {footer}
          {statementHref ? (
            <Link
              href={statementHref}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-3.5 py-2 text-xs font-semibold text-white/90 hover:border-white/45"
            >
              Relevé de compte <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
