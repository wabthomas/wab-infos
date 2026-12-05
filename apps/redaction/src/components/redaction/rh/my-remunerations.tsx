'use client';
import { useRhNotice } from './use-rh-notice';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { BalanceHero } from './balance-hero';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { formatMinorUnits, type RhCurrency } from '@/lib/redaction/rh/money';
import type { Remuneration } from '@/lib/redaction/rh/remunerations';
import type { Balance, Withdrawal } from '@/lib/redaction/rh/withdrawals';

const withdrawalLabels: Record<string, string> = {
  pending: 'En attente',
  approved: 'Approuvée',
  paid: 'Payée',
  rejected: 'Refusée',
  cancelled: 'Annulée',
};

function withdrawalRef(withdrawal: Withdrawal): string {
  return withdrawal.paymentReference?.trim() || `#${withdrawal.id.slice(0, 8).toUpperCase()}`;
}

export function MyRemunerations({
  enabled = true,
  withdrawalsEnabled = false,
  initialCurrency,
}: {
  enabled?: boolean;
  withdrawalsEnabled?: boolean;
  initialCurrency?: RhCurrency;
} = {}) {
  const [rows, setRows] = useState<Remuneration[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [currency, setCurrency] = useState<RhCurrency>(initialCurrency ?? 'USD');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useRhNotice('error');

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const loadRemunerations = fetchRedaction('/api/redaction/rh/mon-espace/remunerations', {
      cache: 'no-store',
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      setRows(data.remunerations ?? []);
    });
    const loadBalance = withdrawalsEnabled
      ? fetchRedaction('/api/redaction/rh/mon-espace/retraits', {
          cache: 'no-store',
          signal: controller.signal,
        }).then(async (response) => {
          if (!response.ok) return;
          const data = await response.json();
          setBalances(data.balances ?? []);
          setWithdrawals(data.withdrawals ?? []);
        })
      : Promise.resolve();
    Promise.all([loadRemunerations, loadBalance])
      .catch(() => {
        if (!controller.signal.aborted) setError('Impossible de charger vos rémunérations.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [enabled, withdrawalsEnabled]);

  const latest = withdrawals[0] ?? null;
  const totals = (['CDF', 'USD'] as const).map((code) => ({
    currency: code,
    total: rows
      .filter((row) => row.currency === code)
      .reduce((sum, row) => sum + BigInt(row.amountMinor), BigInt(0)),
  }));

  if (!enabled) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-lg font-bold">Mes rémunérations</h2>
        <p className="mt-2 text-sm text-muted-foreground">Le suivi des rémunérations est désactivé.</p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <BalanceHero
        balances={balances}
        currency={currency}
        onCurrencyChange={setCurrency}
        withdrawalsEnabled={withdrawalsEnabled}
        loading={loading}
        statementHref="/mon-rh/releve"
        footer={
          <>
            {withdrawalsEnabled ? (
              <Link
                href={`/mon-rh/retraits?${new URLSearchParams({ currency }).toString()}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-slate-900 transition-opacity hover:opacity-90"
              >
                Demander un retrait <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : null}
            <Link
              href="/mon-rh/retraits"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-4 py-2 text-xs font-semibold text-white/90 hover:border-white/45"
            >
              Mes retraits <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            {latest ? (
              <span className="text-[11px] text-white/60">
                Dernier retrait {withdrawalRef(latest)} · {withdrawalLabels[latest.status] ?? latest.status}
              </span>
            ) : null}
          </>
        }
      />

      {totals.some((entry) => entry.total > BigInt(0)) ? (
        <div className="flex flex-wrap gap-2">
          {totals
            .filter((entry) => entry.total > BigInt(0))
            .map((entry) => (
              <span
                key={entry.currency}
                className="rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-semibold text-muted-foreground"
              >
                Total validé {entry.currency} : {formatMinorUnits(entry.total, entry.currency)}
              </span>
            ))}
        </div>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-5">
        <div>
          <h2 className="font-display text-lg font-bold">Mes rémunérations validées</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Montants validés par l’administration, mois par mois. Aucun calcul de paie automatique.
          </p>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        <div className="mt-3 space-y-2">
          {loading ? (
            <p className="text-sm text-muted-foreground">Chargement…</p>
          ) : rows.length === 0 ? (
            <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">Aucun montant validé.</p>
          ) : (
            rows.map((row) => (
              <article
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5 text-sm"
              >
                <div>
                  <p className="font-semibold">{row.month}</p>
                  <p className="text-[11px] text-muted-foreground">Rémunération validée</p>
                </div>
                <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  {formatMinorUnits(BigInt(row.amountMinor), row.currency)}
                </span>
              </article>
            ))
          )}
          {rows.length === 500 && (
            <p className="text-xs text-muted-foreground">Les 500 derniers éléments sont affichés.</p>
          )}
        </div>
      </section>
    </div>
  );
}
