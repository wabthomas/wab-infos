'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GitBranch,
  KeyRound,
  Loader2,
  RefreshCw,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { EnvironmentModeControl, PaymentToggleCard } from './payment-toggle-card';
import { CallbackCopyField, GatewayHeroHeader, GatewaySubTabs, type GatewayBadge } from './rh-gateway-ui';
import { useRhSettingsNav } from './rh-settings-tabs';
import type { FinancialLedgerSnapshot, FinancialMovementEntry } from '@/lib/redaction/rh/financial-ledger';
import type { PawaPayStatementResult, PawaPayWalletBreakdownItem } from '@/lib/redaction/rh/pawapay';

export type PayoutProviderChoice = 'saspay' | 'maishapay' | 'pawapay' | 'cryptomus' | 'kotanipay';
export type PayinProviderChoice = 'maishapay' | 'pawapay' | 'cryptomus' | 'kotanipay';

interface PawaPaySettingsDto {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  mode: 'sandbox' | 'live';
  hasSandboxToken: boolean;
  hasLiveToken: boolean;
  sandboxTokenMask: string;
  liveTokenMask: string;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  updatedAt: string | null;
  updatedBy: string;
}

interface PawaPayBalanceDto {
  country: string;
  currency: string;
  balanceDecimal: number;
  balanceRaw: string;
}

interface PayinRowDto {
  id: string;
  reference: string;
  provider: string;
  source: 'soutenir' | 'admin_rh';
  channel: 'MOBILEMONEY' | 'CARD';
  operator: string;
  currency: 'USD' | 'CDF';
  amountMinor: number;
  phone: string;
  status: 'pending' | 'paid' | 'failed';
  errorMessage: string | null;
  createdAt: string;
}

type PawaPaySection = 'config' | 'payin' | 'history';

function defaultHistoryRange() {
  const now = new Date();
  const to = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
  const from = new Date(now.getTime() - 29 * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
  return { from, to };
}

function formatMinor(minor: number | string, currency: string) {
  const raw = typeof minor === 'string' ? Number(minor) : minor;
  const num = ((Number.isFinite(raw) ? raw : 0) / 100).toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${num} ${currency}`;
}

export function RhPawaPaySettings({
  onSettingsUpdated,
}: {
  onSettingsUpdated?: () => void;
} = {}) {
  const settingsNav = useRhSettingsNav();
  const initialRange = defaultHistoryRange();
  const [section, setSection] = useState<PawaPaySection>('config');
  const [settings, setSettings] = useState<PawaPaySettingsDto | null>(null);
  const [webhookUrls, setWebhookUrls] = useState<{ payout: string; payin: string } | null>(null);
  const [balances, setBalances] = useState<PawaPayBalanceDto[] | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sandboxToken, setSandboxToken] = useState('');
  const [liveToken, setLiveToken] = useState('');

  const [payinOperator, setPayinOperator] = useState('airtel');
  const [payinCurrency, setPayinCurrency] = useState<'USD' | 'CDF'>('USD');
  const [payinAmount, setPayinAmount] = useState('1');
  const [payinPhone, setPayinPhone] = useState('');
  const [payinMotif, setPayinMotif] = useState('Collect Wab infos');
  const [submittingPayin, setSubmittingPayin] = useState(false);
  const [activePayin, setActivePayin] = useState<PayinRowDto | null>(null);

  const [historyKind, setHistoryKind] = useState<'treasury' | 'deposit' | 'withdrawal'>('treasury');
  const [historyMode, setHistoryMode] = useState<'all' | 'sandbox' | 'live'>('all');
  const [historyFrom, setHistoryFrom] = useState(initialRange.from);
  const [historyTo, setHistoryTo] = useState(initialRange.to);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [ledger, setLedger] = useState<FinancialLedgerSnapshot | null>(null);
  const [breakdowns, setBreakdowns] = useState<PawaPayWalletBreakdownItem[] | null>(null);
  const [breakdownError, setBreakdownError] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [statementJob, setStatementJob] = useState<PawaPayStatementResult | null>(null);
  const [statementBusy, setStatementBusy] = useState(false);

  const loadHistory = useCallback(
    async (withBreakdowns = false) => {
      setHistoryLoading(true);
      try {
        const params = new URLSearchParams({
          kind: historyKind,
          mode: historyMode,
          ...(historyFrom ? { from: historyFrom } : {}),
          ...(historyTo ? { to: historyTo } : {}),
          ...(withBreakdowns ? { breakdowns: '1' } : {}),
        });
        const res = await fetch(`/api/redaction/rh/parametres/pawapay/history?${params.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.ledger) setLedger(data.ledger as FinancialLedgerSnapshot);
        if (data.balanceCheck?.ok) {
          setBalances(data.balanceCheck.balances ?? []);
          setBalanceError(null);
        } else if (data.balanceCheck?.error) {
          setBalanceError((prev) => prev || data.balanceCheck.error);
        }
        if (withBreakdowns && data.breakdownCheck) {
          if (data.breakdownCheck.ok) {
            setBreakdowns(data.breakdownCheck.wallets ?? []);
            setBreakdownError(null);
          } else {
            setBreakdowns([]);
            setBreakdownError(data.breakdownCheck.error || 'Synthèse pawaPay indisponible.');
          }
        }
      } catch {
        // ignore transient network glitch
      } finally {
        setHistoryLoading(false);
      }
    },
    [historyKind, historyMode, historyFrom, historyTo],
  );

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/redaction/rh/parametres/pawapay', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setSettings(data.settings);
        setWebhookUrls(data.webhookUrls ?? null);
      }
    } catch {
      setError('Impossible de charger les paramètres pawaPay.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    void loadHistory(false);
  }, [loadHistory]);

  useEffect(() => {
    if (!activePayin || activePayin.status !== 'pending') return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/redaction/rh/payins?reference=${encodeURIComponent(activePayin.reference)}`,
          { cache: 'no-store' },
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.payin) {
          setActivePayin(data.payin);
          if (data.payin.status !== 'pending') {
            void loadHistory(false);
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activePayin, loadHistory]);

  async function save(clearFlags?: { clearSandbox?: boolean; clearLive?: boolean }) {
    if (!settings) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/redaction/rh/parametres/pawapay', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activePayoutProvider: settings.activePayoutProvider,
          activePayinProvider: settings.activePayinProvider,
          enabled: settings.enabled,
          mode: settings.mode,
          sandboxToken: sandboxToken.trim() || undefined,
          liveToken: liveToken.trim() || undefined,
          clearSandboxToken: clearFlags?.clearSandbox ?? false,
          clearLiveToken: clearFlags?.clearLive ?? false,
          autoPayoutEnabled: settings.autoPayoutEnabled,
          payinEnabled: settings.payinEnabled,
          publicSupportPayinEnabled: settings.publicSupportPayinEnabled,
          allowUsdToCdf: settings.allowUsdToCdf,
          usdToCdfRate: settings.usdToCdfRate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Échec de l’enregistrement pawaPay');
        return;
      }
      setSettings(data.settings);
      setWebhookUrls(data.webhookUrls ?? webhookUrls);
      setSandboxToken('');
      setLiveToken('');
      onSettingsUpdated?.();
      setNotice('Paramètres pawaPay enregistrés.');
      void loadHistory(false);
    } catch {
      setError('Erreur réseau lors de l’enregistrement pawaPay.');
    } finally {
      setSaving(false);
    }
  }

  async function checkBalances() {
    setChecking(true);
    setBalanceError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/redaction/rh/parametres/pawapay?check=1', { cache: 'no-store' });
      const data = await res.json();
      if (data.balanceCheck?.ok) {
        setBalances(data.balanceCheck.balances ?? []);
        setNotice('Connexion pawaPay vérifiée.');
      } else {
        setBalances([]);
        setBalanceError(data.balanceCheck?.error || 'Impossible de récupérer les soldes pawaPay.');
      }
    } catch {
      setBalanceError('Erreur réseau vers pawaPay.');
    } finally {
      setChecking(false);
    }
  }

  async function startPawaPayPayin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmittingPayin(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/redaction/rh/payins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'pawapay',
          channel: 'MOBILEMONEY',
          operator: payinOperator,
          currency: payinCurrency,
          amount: Number(payinAmount),
          phone: payinPhone,
          motif: payinMotif,
        }),
      });
      const data = await res.json();
      if (data.payin) setActivePayin(data.payin);
      void loadHistory(false);
      if (!res.ok) {
        setError(data.error || 'Échec du dépôt pawaPay.');
        return;
      }
      setNotice('Demande de dépôt pawaPay envoyée sur le téléphone.');
    } catch {
      setError('Erreur réseau pawaPay.');
    } finally {
      setSubmittingPayin(false);
    }
  }

  async function syncMovement(entry: FinancialMovementEntry) {
    setSyncingId(entry.id);
    setError(null);
    try {
      const payload =
        entry.kind === 'deposit'
          ? { action: 'sync_deposit', reference: entry.reference }
          : { action: 'sync_payout', withdrawalId: entry.id.replace(/^withdrawal:/, '') };
      const res = await fetch('/api/redaction/rh/parametres/pawapay/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Synchronisation pawaPay impossible.');
        return;
      }
      setNotice('Statut synchronisé avec pawaPay.');
      void loadHistory(false);
    } catch {
      setError('Erreur réseau lors de la synchronisation.');
    } finally {
      setSyncingId(null);
    }
  }

  async function requestStatement(currency?: 'USD' | 'CDF') {
    setStatementBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/redaction/rh/parametres/pawapay/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_statement',
          startDate: historyFrom,
          endDate: historyTo,
          currency,
        }),
      });
      const data = await res.json();
      if (data.statement) setStatementJob(data.statement);
      if (!res.ok) {
        setError(data.error || 'Impossible de demander le relevé pawaPay.');
        return;
      }
      setNotice('Génération du relevé pawaPay lancée.');
    } catch {
      setError('Erreur réseau vers pawaPay.');
    } finally {
      setStatementBusy(false);
    }
  }

  async function refreshStatement() {
    if (!statementJob?.statementId) return;
    setStatementBusy(true);
    try {
      const res = await fetch('/api/redaction/rh/parametres/pawapay/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'check_statement',
          statementId: statementJob.statementId,
        }),
      });
      const data = await res.json();
      if (data.statement) setStatementJob(data.statement);
    } catch {
      // ignore transient error
    } finally {
      setStatementBusy(false);
    }
  }

  if (loading && !settings) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Chargement pawaPay...
      </div>
    );
  }

  if (!settings) return null;

  const badges: GatewayBadge[] = [
    { label: settings.mode === 'live' ? 'LIVE' : 'SANDBOX', tone: settings.mode === 'live' ? 'primary' : 'neutral' },
    ...(settings.activePayoutProvider === 'pawapay' ? [{ label: 'Payout actif', tone: 'success' as const }] : []),
    ...(settings.activePayinProvider === 'pawapay' ? [{ label: 'Payin /soutenir actif', tone: 'success' as const }] : []),
  ];

  return (
    <div className="space-y-5">
      <GatewayHeroHeader
        title="pawaPay — API v2 Payin & Payout RDC"
        subtitle={
          <>
            Vodacom M-Pesa, Airtel Money et Orange Money en RDC (<code className="rounded bg-muted px-1">COD</code>) en USD et CDF natifs · Portail{' '}
            <span className="font-mono font-semibold text-foreground">
              {settings.mode === 'live' ? 'dashboard.pawapay.io' : 'dashboard.sandbox.pawapay.io'}
            </span>
          </>
        }
        accent="sky"
        icon={<Smartphone className="h-5 w-5" />}
        badges={badges}
        enabled={settings.enabled}
        onToggleEnabled={(next) => setSettings({ ...settings, enabled: next })}
        onCheckBalances={() => void checkBalances()}
        checking={checking}
        checkLabel="Soldes"
        onSave={() => void save()}
        saving={saving}
        saveLabel="Enregistrer"
      />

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

      {(balances || balanceError) && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-foreground">
              Portefeuilles pawaPay ({settings.mode === 'live' ? 'Production' : 'Sandbox'})
            </p>
            {settingsNav && (
              <button
                type="button"
                onClick={() => settingsNav.selectTab('mobile-money-routing')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
              >
                <GitBranch className="h-3 w-3" /> Changer passerelle active
              </button>
            )}
          </div>
          {balanceError && <p className="text-xs text-red-600">{balanceError}</p>}
          {balances && balances.length === 0 && !balanceError && (
            <p className="text-xs text-muted-foreground">Aucun solde COD retourné pour ce mode.</p>
          )}
          {balances && balances.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {balances.map((b, idx) => (
                <div key={`${b.country}-${b.currency}-${idx}`} className="rounded-xl border border-border bg-muted/20 p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {b.country} ({b.currency})
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-foreground">
                    {b.balanceDecimal.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {b.currency}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <GatewaySubTabs
        value={section}
        onChange={setSection}
        items={[
          { id: 'config', label: 'Configuration & clés' },
          { id: 'payin', label: 'Encaisser (Dépôt)' },
          {
            id: 'history',
            label: 'Historique & relevés',
            badge: ledger ? String(ledger.movements.length) : undefined,
          },
        ]}
      />

      {section === 'config' && (
        <div className="space-y-5">
          {/* Environnement + comportements */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <h5 className="text-sm font-bold">Environnement & règles de fonctionnement</h5>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <EnvironmentModeControl
                mode={settings.mode}
                onChange={(next) => setSettings({ ...settings, mode: next })}
                sandboxHint="api.sandbox.pawapay.io"
                liveHint="api.pawapay.io (réel)"
              />
              <PaymentToggleCard
                checked={settings.enabled}
                onChange={(next) => setSettings({ ...settings, enabled: next })}
                title="Payouts pawaPay"
                subtitle="Autorise les transferts Mobile Money sortants via pawaPay v2."
              />
              <PaymentToggleCard
                checked={settings.autoPayoutEnabled}
                onChange={(next) => setSettings({ ...settings, autoPayoutEnabled: next })}
                title="Retrait collaborateur auto"
                subtitle="Déclenche pawaPay automatiquement dès la demande."
              />
              <PaymentToggleCard
                checked={settings.payinEnabled}
                onChange={(next) => setSettings({ ...settings, payinEnabled: next })}
                title="Payin pawaPay (Dépôts)"
                subtitle="Autorise les encaissements Mobile Money (/v2/deposits)."
              />
              <PaymentToggleCard
                checked={settings.publicSupportPayinEnabled}
                onChange={(next) => setSettings({ ...settings, publicSupportPayinEnabled: next })}
                title="Payin public sur /soutenir"
                subtitle="Permet aux lecteurs de payer via pawaPay sur /soutenir."
              />
              <PaymentToggleCard
                checked={settings.allowUsdToCdf}
                onChange={(next) => setSettings({ ...settings, allowUsdToCdf: next })}
                title="Convertir USD → CDF au payout"
                subtitle="Sinon pawaPay envoie les retraits USD directement en USD."
              />
            </div>

            <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="pp-rate" className="block text-xs font-bold">
                  Taux USD → CDF pawaPay
                </label>
                <input
                  id="pp-rate"
                  type="number"
                  min={100}
                  max={100000}
                  step="1"
                  value={settings.usdToCdfRate}
                  onChange={(e) => setSettings({ ...settings, usdToCdfRate: Number(e.target.value) || 2800 })}
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="pp-payout-choice" className="block text-xs font-bold">
                    Passerelle Payout active
                  </label>
                  <select
                    id="pp-payout-choice"
                    value={settings.activePayoutProvider}
                    onChange={(e) => setSettings({ ...settings, activePayoutProvider: e.target.value as PayoutProviderChoice })}
                    className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                  >
                    <option value="pawapay">pawaPay (USD + CDF)</option>
                    <option value="maishapay">MaishaPay (USD + CDF)</option>
                    <option value="saspay">SasPay (CDF)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="pp-payin-choice" className="block text-xs font-bold">
                    Passerelle /soutenir
                  </label>
                  <select
                    id="pp-payin-choice"
                    value={settings.activePayinProvider}
                    onChange={(e) => setSettings({ ...settings, activePayinProvider: e.target.value as PayinProviderChoice })}
                    className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                  >
                    <option value="pawapay">pawaPay</option>
                    <option value="maishapay">MaishaPay</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Tokens API */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <h5 className="flex items-center gap-2 text-sm font-bold">
              <KeyRound className="h-4 w-4 text-primary" /> Clés d’API Bearer pawaPay
            </h5>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold">API Token Sandbox (Bearer)</p>
                  {settings.hasSandboxToken && (
                    <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-semibold">
                      Configuré
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  value={sandboxToken}
                  onChange={(e) => setSandboxToken(e.target.value)}
                  placeholder={settings.sandboxTokenMask || 'Coller votre API Token Sandbox pawaPay'}
                  autoComplete="new-password"
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
                />
                {settings.hasSandboxToken && (
                  <button type="button" onClick={() => void save({ clearSandbox: true })} className="text-xs font-semibold text-red-600 hover:underline">
                    Effacer token Sandbox
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold">API Token Live (Bearer)</p>
                  {settings.hasLiveToken && (
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Configuré
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  value={liveToken}
                  onChange={(e) => setLiveToken(e.target.value)}
                  placeholder={settings.liveTokenMask || 'Coller votre API Token Production pawaPay'}
                  autoComplete="new-password"
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
                />
                {settings.hasLiveToken && (
                  <button type="button" onClick={() => void save({ clearLive: true })} className="text-xs font-semibold text-red-600 hover:underline">
                    Effacer token Live
                  </button>
                )}
              </div>
            </div>

            {webhookUrls && (
              <div className="grid gap-3 border-t border-border pt-4 md:grid-cols-2">
                <CallbackCopyField label="Callback Payouts pawaPay" value={webhookUrls.payout} />
                <CallbackCopyField label="Callback Deposits pawaPay" value={webhookUrls.payin} />
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'payin' && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h5 className="text-sm font-bold">Encaisser ou tester un Dépôt pawaPay (Payin)</h5>
              <p className="text-xs text-muted-foreground">
                Envoie une demande push STK Mobile Money via pawaPay (<code className="rounded bg-muted px-1">POST /v2/deposits</code>).
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSettings()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold hover:bg-muted"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Actualiser
            </button>
          </div>

          <form onSubmit={startPawaPayPayin} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
            <div className="space-y-1">
              <label className="block text-xs font-medium">Opérateur RDC</label>
              <select
                value={payinOperator}
                onChange={(e) => setPayinOperator(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-xs"
              >
                <option value="airtel">Airtel Money (AIRTEL_COD)</option>
                <option value="mpesa">M-Pesa (VODACOM_MPESA_COD)</option>
                <option value="orange">Orange Money (ORANGE_COD)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium">Devise</label>
              <select
                value={payinCurrency}
                onChange={(e) => setPayinCurrency(e.target.value === 'CDF' ? 'CDF' : 'USD')}
                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-xs"
              >
                <option value="USD">USD</option>
                <option value="CDF">CDF</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium">Montant</label>
              <input
                type="number"
                min={payinCurrency === 'USD' ? '0.5' : '100'}
                step={payinCurrency === 'USD' ? '0.5' : '100'}
                value={payinAmount}
                onChange={(e) => setPayinAmount(e.target.value)}
                required
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium">Téléphone (243...)</label>
              <input
                value={payinPhone}
                onChange={(e) => setPayinPhone(e.target.value)}
                placeholder="+243990000000"
                required
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
              />
            </div>
            <div>
              <button
                type="submit"
                disabled={submittingPayin}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {submittingPayin ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />}
                Encaisser pawaPay
              </button>
            </div>
            <div className="sm:col-span-2 lg:col-span-5 space-y-1">
              <label className="block text-xs font-medium">Message client (max 22 car. alphanumériques)</label>
              <input
                value={payinMotif}
                onChange={(e) => setPayinMotif(e.target.value)}
                maxLength={22}
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
              />
            </div>
          </form>

          {activePayin && (
            <div className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/30 p-3.5 text-xs">
              {activePayin.status === 'paid' ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              ) : activePayin.status === 'failed' ? (
                <XCircle className="h-5 w-5 shrink-0 text-red-600" />
              ) : (
                <Loader2 className="h-5 w-5 shrink-0 animate-spin text-sky-600" />
              )}
              <div>
                <p className="font-bold">
                  {activePayin.reference} — {formatMinor(activePayin.amountMinor, activePayin.currency)}
                </p>
                <p className="text-muted-foreground">
                  {activePayin.status === 'paid'
                    ? 'Dépôt pawaPay confirmé.'
                    : activePayin.status === 'failed'
                      ? activePayin.errorMessage || 'Dépôt refusé.'
                      : 'En attente de validation PIN sur le téléphone...'}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {section === 'history' && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
            <div>
              <h5 className="text-sm font-bold">Historique & Relevés pawaPay (Dépôts et Retraits)</h5>
              <p className="text-xs text-muted-foreground">
                Suivi des encaissements et décaissements pawaPay, vérification API en direct et relevé officiel pawaPay (<code className="rounded bg-muted px-1">COD</code>).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void loadHistory(true)}
                disabled={historyLoading}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:bg-muted disabled:opacity-50"
              >
                {historyLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Charger synthèse pawaPay
              </button>
              <button
                type="button"
                onClick={() => void requestStatement()}
                disabled={statementBusy}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {statementBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
                Relevé pawaPay API
              </button>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-muted-foreground">Type d’opération</label>
              <select
                value={historyKind}
                onChange={(e) => setHistoryKind(e.target.value as 'treasury' | 'deposit' | 'withdrawal')}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-medium"
              >
                <option value="treasury">Dépôts + Retraits pawaPay</option>
                <option value="deposit">Dépôts (Payins) uniquement</option>
                <option value="withdrawal">Retraits (Payouts) uniquement</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-muted-foreground">Environnement</label>
              <select
                value={historyMode}
                onChange={(e) => setHistoryMode(e.target.value as 'all' | 'sandbox' | 'live')}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-medium"
              >
                <option value="all">Tous (Sandbox + Live)</option>
                <option value="live">Production (Live)</option>
                <option value="sandbox">Test (Sandbox)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-muted-foreground">Du</label>
              <input
                type="date"
                value={historyFrom}
                onChange={(e) => setHistoryFrom(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-muted-foreground">Au</label>
              <input
                type="date"
                value={historyTo}
                onChange={(e) => setHistoryTo(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
          </div>

          {statementJob && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] px-4 py-3 text-xs">
              <div>
                <p className="font-bold">
                  Relevé pawaPay ({statementJob.status})
                  {statementJob.statementId ? ` · #${statementJob.statementId.slice(0, 8)}` : ''}
                </p>
                <p className="text-muted-foreground">{statementJob.message}</p>
              </div>
              <div className="flex items-center gap-2">
                {statementJob.downloadUrl ? (
                  <a
                    href={statementJob.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" /> Télécharger CSV pawaPay <ExternalLink className="h-3 w-3" />
                  </a>
                ) : statementJob.statementId ? (
                  <button
                    type="button"
                    onClick={() => void refreshStatement()}
                    disabled={statementBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Vérifier disponibilité
                  </button>
                ) : null}
              </div>
            </div>
          )}

          {(breakdowns || breakdownError) && (
            <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3.5">
              <p className="text-xs font-bold text-muted-foreground">
                Synthèse officielle pawaPay ({historyFrom} → {historyTo})
              </p>
              {breakdownError && <p className="text-xs text-amber-700 dark:text-amber-300">{breakdownError}</p>}
              {breakdowns && breakdowns.length === 0 && !breakdownError && (
                <p className="text-xs text-muted-foreground">Aucun mouvement retourné par pawaPay pour cette période.</p>
              )}
              {breakdowns && breakdowns.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {breakdowns.map((b, i) => (
                    <div key={`${b.country}-${b.currency}-${i}`} className="space-y-1 rounded-lg border border-border bg-card p-3 text-xs">
                      <div className="flex items-center justify-between font-bold">
                        <span>{b.country} · {b.currency}</span>
                        <span>Clôture : {b.closingBalance} {b.currency}</span>
                      </div>
                      <p className="text-muted-foreground">
                        Ouverture : {b.openingBalance} · Dépôts : +{b.totalDeposits} · Payouts : -{b.totalPayouts} · Frais : {b.totalFees}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {ledger && (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {(['USD', 'CDF'] as const).map((cur) => {
                const t = ledger.totalsByCurrency[cur];
                return (
                  <div key={`pp-in-${cur}`} className="rounded-xl border border-border bg-muted/20 p-3">
                    <p className="text-[11px] font-semibold text-muted-foreground">Dépôts pawaPay ({cur})</p>
                    <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      +{formatMinor(t.depositsPaidMinor, cur)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {t.depositsCount} op. · En attente : {formatMinor(t.depositsPendingMinor, cur)}
                    </p>
                  </div>
                );
              })}
              {(['USD', 'CDF'] as const).map((cur) => {
                const t = ledger.totalsByCurrency[cur];
                return (
                  <div key={`pp-out-${cur}`} className="rounded-xl border border-border bg-muted/20 p-3">
                    <p className="text-[11px] font-semibold text-muted-foreground">Retraits pawaPay ({cur})</p>
                    <p className="mt-1 text-sm font-bold text-foreground">
                      -{formatMinor(t.withdrawalsPaidMinor, cur)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {t.withdrawalsCount} op. · En cours : {formatMinor(t.withdrawalsPendingMinor, cur)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {historyLoading && !ledger ? (
            <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Chargement de l’historique pawaPay...
            </div>
          ) : !ledger || ledger.movements.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
              Aucun dépôt ni retrait pawaPay trouvé sur cette période.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="p-2.5">Type</th>
                    <th className="p-2.5">Référence / Tiers</th>
                    <th className="p-2.5">Opérateur</th>
                    <th className="p-2.5">Montant</th>
                    <th className="p-2.5">Statut</th>
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.movements.map((m) => (
                    <tr key={m.id} className="border-t border-border">
                      <td className="p-2.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            m.kind === 'deposit'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          {m.kind === 'deposit' ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                          {m.kind === 'deposit' ? 'Dépôt' : 'Retrait'}
                        </span>
                        {m.gatewayMode && (
                          <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                            {m.gatewayMode}
                          </span>
                        )}
                      </td>
                      <td className="p-2.5">
                        <p className="font-mono font-semibold">{m.reference}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {m.counterparty}{m.accountHint ? ` · ${m.accountHint}` : ''}
                        </p>
                      </td>
                      <td className="p-2.5">{m.channelLabel}</td>
                      <td className="p-2.5 font-bold whitespace-nowrap">
                        {m.direction === 'in' ? '+' : '-'}{formatMinor(m.amountMinor, m.currency)}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            m.statusBucket === 'settled'
                              ? 'bg-emerald-600 text-white'
                              : m.statusBucket === 'failed'
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          {m.statusBucket === 'settled' ? 'Confirmé' : m.statusBucket === 'failed' ? 'Échoué' : 'En cours'}
                        </span>
                        {m.note && m.statusBucket === 'failed' && (
                          <p className="mt-0.5 max-w-[180px] truncate text-[10px] text-red-600" title={m.note}>
                            {m.note}
                          </p>
                        )}
                      </td>
                      <td className="p-2.5 text-muted-foreground whitespace-nowrap">
                        {new Date(m.occurredAt).toLocaleString('fr-FR')}
                      </td>
                      <td className="p-2.5 text-right">
                        {m.canSyncGateway ? (
                          <button
                            type="button"
                            onClick={() => void syncMovement(m)}
                            disabled={syncingId === m.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
                          >
                            {syncingId === m.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                            Sync
                          </button>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
