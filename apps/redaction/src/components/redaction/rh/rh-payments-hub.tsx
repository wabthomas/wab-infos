'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Power,
  ShieldCheck,
  WalletCards,
} from 'lucide-react';
import { FinancialMovementsHub } from './financial-movements-hub';
import { RhMaishaPaySettings } from './rh-maishapay-settings';
import { RhPawaPaySettings, type PayinProviderChoice, type PayoutProviderChoice } from './rh-pawapay-settings';
import { RhSasPaySettings } from './rh-saspay-settings';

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
  };
}

const PROVIDER_META: Array<{
  id: PayoutProviderChoice;
  name: string;
  tagline: string;
  currencies: string;
  supportsPayin: boolean;
  accentClass: string;
}> = [
  {
    id: 'pawapay',
    name: 'pawaPay',
    tagline: 'Vodacom M-Pesa, Airtel, Orange (API v2)',
    currencies: 'USD & CDF natifs · Payin + Payout',
    supportsPayin: true,
    accentClass: 'border-sky-500/40 bg-sky-500/[0.08] text-sky-700 dark:text-sky-300',
  },
  {
    id: 'maishapay',
    name: 'MaishaPay',
    tagline: 'Airtel, M-Pesa, Orange, Africell + Carte',
    currencies: 'USD & CDF natifs · Payin + Payout',
    supportsPayin: true,
    accentClass: 'border-emerald-500/40 bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'saspay',
    name: 'SasPay',
    tagline: 'Payout RDC + Règles d’enveloppe & Pro-Rata',
    currencies: 'CDF (conversion USD optionnelle)',
    supportsPayin: false,
    accentClass: 'border-primary/40 bg-primary/[0.08] text-primary',
  },
];

export function RhPaymentsHub() {
  const [activeTab, setActiveTab] = useState<PayoutProviderChoice | 'ledger'>('pawapay');
  const [summary, setSummary] = useState<GatewaySummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async (selectInitialTab = false) => {
    try {
      const res = await fetch('/api/redaction/rh/parametres/paiements-gateway', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as GatewaySummaryDto;
      setSummary(data);
      if (selectInitialTab && data.activePayoutProvider) {
        setActiveTab(data.activePayoutProvider);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary(true);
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
    <div className="space-y-6">
      {/* Tableau de bord global du routage */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <WalletCards className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold">Centre des passerelles de paiement</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Activez ou désactivez chaque agrégateur et choisissez celui utilisé par défaut pour les retraits RH et les encaissements <code className="rounded bg-muted px-1">/soutenir</code>.
              </p>
            </div>
          </div>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>

        {notice && (
          <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-medium text-emerald-900 dark:text-emerald-200">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-900 dark:text-red-200">
            {error}
          </div>
        )}

        {summary && (
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Routage Payouts */}
            <div className="rounded-xl border border-border bg-background/70 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <ArrowUpFromLine className="h-3.5 w-3.5 text-primary" />
                Passerelle active — Retraits RH (Payouts)
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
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
                          ? 'border-primary bg-primary/[0.08] ring-1 ring-primary/40'
                          : 'border-border bg-card hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="text-xs font-bold">{meta.name}</span>
                        {isActive && <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" />}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                            state.enabled
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {state.enabled ? 'Activé' : 'Désactivé'}
                        </span>
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {state.mode.toUpperCase()}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Routage Payins */}
            <div className="rounded-xl border border-border bg-background/70 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <ArrowDownToLine className="h-3.5 w-3.5 text-emerald-600" />
                Passerelle active — Encaissements (/soutenir)
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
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
                          ? 'border-emerald-600 bg-emerald-500/[0.08] ring-1 ring-emerald-600/40'
                          : 'border-border bg-card hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="text-xs font-bold">{meta.name}</span>
                        {isActive && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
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

      {/* Onglets dédiés par agrégateur + Mouvements globaux */}
      <div className="space-y-4">
        <div role="tablist" aria-label="Agrégateurs de paiement" className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {PROVIDER_META.map((meta) => {
            const selected = activeTab === meta.id;
            const state = summary?.providers[meta.id];
            const isPayoutActive = summary?.activePayoutProvider === meta.id;
            const isPayinActive = meta.supportsPayin && summary?.activePayinProvider === meta.id;

            return (
              <div
                key={meta.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition-all ${
                  selected
                    ? 'border-primary bg-primary/[0.06] shadow-sm ring-1 ring-primary/30'
                    : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(meta.id)}
                  className="text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold">{meta.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        state?.enabled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {state?.enabled ? 'Activé' : 'Désactivé'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">{meta.tagline}</p>
                  <p className="mt-0.5 text-[10px] font-medium text-muted-foreground/80">{meta.currencies}</p>
                </button>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                  <div className="flex flex-wrap gap-1">
                    {isPayoutActive && (
                      <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                        Payout principal
                      </span>
                    )}
                    {isPayinActive && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        Payin /soutenir
                      </span>
                    )}
                    {!isPayoutActive && !isPayinActive && (
                      <span className="text-[10px] text-muted-foreground">En réserve</span>
                    )}
                  </div>

                  {state && (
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
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        state.enabled
                          ? 'border border-red-500/30 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      <Power className="h-3 w-3" />
                      {state.enabled ? 'Désactiver' : 'Activer'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <div
            className={`flex flex-col justify-between rounded-2xl border p-4 transition-all ${
              activeTab === 'ledger'
                ? 'border-primary bg-primary/[0.06] shadow-sm ring-1 ring-primary/30'
                : 'border-border bg-card hover:bg-muted/40'
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ledger'}
              onClick={() => setActiveTab('ledger')}
              className="text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold">Mouvements & Relevés</span>
                <FileSpreadsheet className="h-4 w-4 text-primary shrink-0" />
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Historique unifié dépôts, retraits, trésorerie & exports PDF/CSV.
              </p>
              <p className="mt-0.5 text-[10px] font-medium text-muted-foreground/80">
                pawaPay · MaishaPay · SasPay · RH
              </p>
            </button>
            <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-[10px] text-muted-foreground">
              <span>Journal global USD & CDF</span>
              <span className="font-bold text-primary">Ouvrir →</span>
            </div>
          </div>
        </div>

        {/* Panneau actif uniquement */}
        <section
          role="tabpanel"
          aria-label={`Configuration ${activeTab}`}
          className="space-y-4"
        >
          {activeTab === 'pawapay' && (
            <RhPawaPaySettings
              key={`pp-${summary?.providers.pawapay.enabled}-${summary?.activePayoutProvider}-${summary?.activePayinProvider}`}
              onSettingsUpdated={() => void loadSummary(false)}
            />
          )}
          {activeTab === 'maishapay' && (
            <RhMaishaPaySettings
              key={`mp-${summary?.providers.maishapay.enabled}-${summary?.activePayoutProvider}-${summary?.activePayinProvider}`}
              onSettingsUpdated={() => void loadSummary(false)}
            />
          )}
          {activeTab === 'saspay' && (
            <div className="space-y-4">
              <div className="flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/[0.04] px-4 py-3 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  Cet onglet gère la passerelle <strong>SasPay</strong> ainsi que les <strong>enveloppes globales de liquidité (Pro-Rata / FIFO)</strong> partagées pour tous les retraits collaborateurs.
                </span>
              </div>
              <RhSasPaySettings key={`sp-${summary?.providers.saspay.enabled}`} />
            </div>
          )}
          {activeTab === 'ledger' && (
            <FinancialMovementsHub canManage defaultKind="treasury" compactHeader />
          )}
        </section>
      </div>
    </div>
  );
}
