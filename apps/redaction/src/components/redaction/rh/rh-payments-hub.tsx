'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  CheckCircle2,
  ChevronRight,
  Coins,
  CreditCard,
  FileSpreadsheet,
  GitBranch,
  Loader2,
  Power,
  ShieldCheck,
  Smartphone,
  WalletCards,
} from 'lucide-react';
import type { PayinProviderChoice, PayoutProviderChoice } from './rh-pawapay-settings';
import { useRhSettingsNav } from './rh-settings-tabs';

interface ProviderStatusEntry {
  enabled: boolean;
  mode: 'sandbox' | 'live';
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  configured: boolean;
}

interface GatewaySummaryDto {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  providers: {
    pawapay: ProviderStatusEntry;
    maishapay: ProviderStatusEntry;
    saspay: ProviderStatusEntry;
    cryptomus: ProviderStatusEntry;
    kotanipay: ProviderStatusEntry;
  };
}

const PROVIDER_META: Array<{
  id: PayoutProviderChoice;
  subTabId: string;
  name: string;
  tagline: string;
  currencies: string;
  supportsPayin: boolean;
  icon: typeof Smartphone;
  accentBadge: string;
}> = [
  {
    id: 'pawapay',
    subTabId: 'mobile-money-pawapay',
    name: 'pawaPay',
    tagline: 'Vodacom M-Pesa, Airtel Money, Orange Money (API v2)',
    currencies: 'USD & CDF natifs · Payin + Payout',
    supportsPayin: true,
    icon: Smartphone,
    accentBadge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  {
    id: 'maishapay',
    subTabId: 'mobile-money-maishapay',
    name: 'MaishaPay',
    tagline: 'Airtel, M-Pesa, Orange, Africell + Carte bancaire',
    currencies: 'USD & CDF natifs · Payin + Payout',
    supportsPayin: true,
    icon: CreditCard,
    accentBadge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'saspay',
    subTabId: 'mobile-money-saspay',
    name: 'SasPay',
    tagline: 'Payout RDC + Enveloppes de liquidité & Pro-Rata',
    currencies: 'CDF (conversion USD optionnelle)',
    supportsPayin: false,
    icon: WalletCards,
    accentBadge: 'bg-primary/15 text-primary',
  },
  {
    id: 'cryptomus',
    subTabId: 'mobile-money-cryptomus',
    name: 'Cryptomus',
    tagline: 'Dépôts & Retraits Crypto (USDT TRC20/BEP20/TON, BTC, ETH, SOL)',
    currencies: 'USD / CDF → Crypto · Payin + Payout',
    supportsPayin: true,
    icon: Coins,
    accentBadge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  {
    id: 'kotanipay',
    subTabId: 'mobile-money-kotanipay',
    name: 'Kotani Pay',
    tagline: 'Pont Stablecoins ↔ Mobile Money Afrique (API v3)',
    currencies: 'CDF & USD · Payin + Payout',
    supportsPayin: true,
    icon: ArrowLeftRight,
    accentBadge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
];

export function RhPaymentsHub() {
  const settingsNav = useRhSettingsNav();
  const [summary, setSummary] = useState<GatewaySummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/redaction/rh/parametres/paiements-gateway', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as GatewaySummaryDto;
      setSummary(data);
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  async function patchGateway(payload: Record<string, unknown>, key: string, successMessage: string) {
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/redaction/rh/parametres/paiements-gateway', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Mise à jour impossible.');
        return;
      }
      setSummary(data as GatewaySummaryDto);
      setNotice(successMessage);
    } catch {
      setError('Erreur réseau lors de la mise à jour.');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* En-tête routage */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <GitBranch className="h-5 w-5" />
            </span>
            <div>
              <h4 className="text-base font-bold">Routage & passerelles Mobile Money</h4>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Choisissez l’agrégateur actif par défaut pour les décaissements RH et les encaissements{' '}
                <code className="rounded bg-muted px-1">/soutenir</code>. Ouvrez ensuite un agrégateur dans le sous-menu à gauche pour gérer ses clés et ses journaux.
              </p>
            </div>
          </div>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>

        {notice && (
          <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-900 dark:text-red-200">
            {error}
          </div>
        )}

        {summary && (
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Routage Payouts */}
            <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <ArrowUpFromLine className="h-4 w-4 text-primary" />
                <span>Passerelle active — Retraits RH (Payouts)</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {PROVIDER_META.map((meta) => {
                  const isActive = summary.activePayoutProvider === meta.id;
                  const state = summary.providers[meta.id];
                  return (
                    <button
                      key={meta.id}
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        void patchGateway(
                          { activePayoutProvider: meta.id },
                          `payout-${meta.id}`,
                          `${meta.name} est maintenant la passerelle active pour les retraits RH.`,
                        )
                      }
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                        isActive
                          ? 'border-primary bg-primary/[0.08] ring-1 ring-primary/40 shadow-xs'
                          : 'border-border bg-card hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="text-xs font-bold">{meta.name}</span>
                        {isActive && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" />}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                            state.enabled
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {state.enabled ? 'Activé' : 'Désactivé'}
                        </span>
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                          {state.mode}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Routage Payins */}
            <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <ArrowDownToLine className="h-4 w-4 text-emerald-600" />
                <span>Passerelle active — Encaissements (/soutenir)</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {PROVIDER_META.filter((m) => m.supportsPayin).map((meta) => {
                  const isActive = summary.activePayinProvider === meta.id;
                  const state = summary.providers[meta.id];
                  return (
                    <button
                      key={meta.id}
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        void patchGateway(
                          { activePayinProvider: meta.id },
                          `payin-${meta.id}`,
                          `${meta.name} est maintenant la passerelle active sur /soutenir.`,
                        )
                      }
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                        isActive
                          ? 'border-emerald-600 bg-emerald-500/[0.08] ring-1 ring-emerald-600/40 shadow-xs'
                          : 'border-border bg-card hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="text-xs font-bold">{meta.name}</span>
                        {isActive && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                            state.payinEnabled && state.publicSupportPayinEnabled
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {state.payinEnabled && state.publicSupportPayinEnabled ? 'Payin actif' : 'Payin coupé'}
                        </span>
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {state.configured ? 'Clés OK' : 'À configurer'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Cartes agrégateurs */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {PROVIDER_META.map((meta) => {
          const Icon = meta.icon;
          const state = summary?.providers[meta.id];
          const isPayoutActive = summary?.activePayoutProvider === meta.id;
          const isPayinActive = meta.supportsPayin && summary?.activePayinProvider === meta.id;

          return (
            <div
              key={meta.id}
              className="flex flex-col justify-between rounded-2xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.accentBadge}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <h5 className="text-sm font-bold">{meta.name}</h5>
                      <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                        {state?.mode ?? 'sandbox'} · {state?.configured ? 'Clés OK' : 'À configurer'}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      state?.enabled ? 'bg-emerald-600 text-white' : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {state?.enabled ? 'Activé' : 'Désactivé'}
                  </span>
                </div>

                <p className="mt-3 text-xs leading-5 text-muted-foreground">{meta.tagline}</p>
                <p className="mt-1 text-[11px] font-medium text-muted-foreground/80">{meta.currencies}</p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {isPayoutActive && (
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                      Payout principal
                    </span>
                  )}
                  {isPayinActive && (
                    <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      Payin /soutenir
                    </span>
                  )}
                  {!isPayoutActive && !isPayinActive && (
                    <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                      En réserve
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
                {state ? (
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() =>
                      void patchGateway(
                        { toggleProvider: meta.id, enabled: !state.enabled },
                        `toggle-${meta.id}`,
                        `${meta.name} a été ${!state.enabled ? 'activé' : 'désactivé'}.`,
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                      state.enabled
                        ? 'border border-red-500/30 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    <Power className="h-3 w-3" />
                    {state.enabled ? 'Désactiver' : 'Activer'}
                  </button>
                ) : (
                  <span />
                )}

                {settingsNav && (
                  <button
                    type="button"
                    onClick={() => settingsNav.selectTab(meta.subTabId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted"
                  >
                    Configurer
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Accès rapide Grand Livre & Enveloppes */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileSpreadsheet className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-bold">Mouvements & relevés globaux</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Historique unifié USD & CDF, totaux par agrégateur et exports PDF/CSV.
              </p>
            </div>
          </div>
          {settingsNav && (
            <button
              type="button"
              onClick={() => settingsNav.selectTab('mobile-money-ledger')}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold hover:bg-muted"
            >
              Ouvrir
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300">
              <Coins className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-bold">Enveloppes de trésorerie & Pro-Rata</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Plafonds automatiques et répartition équitable gérés dans le sous-menu SasPay.
              </p>
            </div>
          </div>
          {settingsNav && (
            <button
              type="button"
              onClick={() => settingsNav.selectTab('mobile-money-saspay')}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-bold hover:bg-muted"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              Gérer
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
