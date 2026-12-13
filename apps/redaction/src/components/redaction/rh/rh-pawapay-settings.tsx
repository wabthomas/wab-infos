'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  Smartphone,
  Wallet,
  XCircle,
} from 'lucide-react';

export type PayoutProviderChoice = 'saspay' | 'maishapay' | 'pawapay';
export type PayinProviderChoice = 'maishapay' | 'pawapay';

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

function formatMinor(minor: number, currency: string) {
  const num = (minor / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${num} ${currency}`;
}

export function RhPawaPaySettings() {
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

  // Formulaire Payin test/admin pawaPay
  const [payinOperator, setPayinOperator] = useState('airtel');
  const [payinCurrency, setPayinCurrency] = useState<'USD' | 'CDF'>('USD');
  const [payinAmount, setPayinAmount] = useState('1');
  const [payinPhone, setPayinPhone] = useState('');
  const [payinMotif, setPayinMotif] = useState('Collect Wab infos');
  const [submittingPayin, setSubmittingPayin] = useState(false);
  const [activePayin, setActivePayin] = useState<PayinRowDto | null>(null);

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
    if (!activePayin || activePayin.status !== 'pending') return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/redaction/rh/payins?reference=${encodeURIComponent(activePayin.reference)}`,
          { cache: 'no-store' },
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.payin) setActivePayin(data.payin);
      } catch {
        // ignore transient poll error
      }
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activePayin]);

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
      setNotice('Paramètres pawaPay enregistrés.');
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

  function copyUrl(url: string) {
    navigator.clipboard.writeText(url).then(
      () => setNotice('URL copiée dans le presse-papiers.'),
      () => setError('Copie impossible.'),
    );
  }

  if (loading && !settings) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Chargement pawaPay...
      </div>
    );
  }

  if (!settings) return null;

  return (
    <div className="space-y-5">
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

      <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-br from-sky-500/[0.04] via-card to-card p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-base font-bold">pawaPay — API v2 Payin & Payout RDC</h4>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${settings.mode === 'live' ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>
                {settings.mode === 'live' ? 'LIVE' : 'SANDBOX'}
              </span>
              {settings.activePayoutProvider === 'pawapay' && (
                <span className="rounded-full bg-sky-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  Payout actif
                </span>
              )}
              {settings.activePayinProvider === 'pawapay' && (
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  Payin /soutenir actif
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Prend en charge Vodacom M-Pesa, Airtel Money et Orange Money en RDC (`COD`) en USD et CDF natifs.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void checkBalances()}
              disabled={checking}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-bold hover:bg-muted disabled:opacity-50"
            >
              {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />}
              Soldes pawaPay
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Enregistrer pawaPay
            </button>
          </div>
        </div>

        {/* Sélecteurs passerelle active Payout & Payin */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="pp-payout-choice" className="block text-xs font-bold">
              Passerelle active pour les retraits RH (Payouts)
            </label>
            <select
              id="pp-payout-choice"
              value={settings.activePayoutProvider}
              onChange={(e) => setSettings({ ...settings, activePayoutProvider: e.target.value as PayoutProviderChoice })}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs font-semibold"
            >
              <option value="pawapay">pawaPay (USD + CDF — Airtel, M-Pesa, Orange)</option>
              <option value="maishapay">MaishaPay (USD + CDF — Airtel, M-Pesa, Orange, Africell)</option>
              <option value="saspay">SasPay (CDF RDC)</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pp-payin-choice" className="block text-xs font-bold">
              Passerelle active sur /soutenir (Payins)
            </label>
            <select
              id="pp-payin-choice"
              value={settings.activePayinProvider}
              onChange={(e) => setSettings({ ...settings, activePayinProvider: e.target.value as PayinProviderChoice })}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs font-semibold"
            >
              <option value="pawapay">pawaPay (Mobile Money direct)</option>
              <option value="maishapay">MaishaPay (Mobile Money + Carte)</option>
            </select>
          </div>
        </div>

        {/* Soldes */}
        {(balances || balanceError) && (
          <div className="rounded-xl border border-border bg-background p-4 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Soldes portefeuille pawaPay ({settings.mode.toUpperCase()})
            </p>
            {balanceError && <p className="text-xs text-red-600">{balanceError}</p>}
            {balances && balances.length === 0 && !balanceError && (
              <p className="text-xs text-muted-foreground">Aucun solde COD retourné pour ce mode.</p>
            )}
            {balances && balances.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-3">
                {balances.map((b, idx) => (
                  <div key={`${b.country}-${b.currency}-${idx}`} className="rounded-lg border border-border p-2.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      {b.country} ({b.currency})
                    </p>
                    <p className="mt-0.5 text-sm font-bold">
                      {b.balanceDecimal.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {b.currency}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Interrupteurs */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              <strong className="block text-sm">Payouts pawaPay activés</strong>
              Autorise les paiements Mobile Money sortants via pawaPay v2.
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoPayoutEnabled}
              onChange={(e) => setSettings({ ...settings, autoPayoutEnabled: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              <strong className="block text-sm">Retrait collaborateur auto</strong>
              Déclenche pawaPay à la demande du collaborateur (si pawaPay actif).
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={settings.payinEnabled}
              onChange={(e) => setSettings({ ...settings, payinEnabled: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              <strong className="block text-sm">Payin pawaPay activé</strong>
              Autorise les dépôts Mobile Money (v2/deposits).
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={settings.publicSupportPayinEnabled}
              onChange={(e) => setSettings({ ...settings, publicSupportPayinEnabled: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              <strong className="block text-sm">Payin public sur /soutenir</strong>
              Utilisé quand pawaPay est la passerelle Payin active.
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={settings.allowUsdToCdf}
              onChange={(e) => setSettings({ ...settings, allowUsdToCdf: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              <strong className="block text-sm">Convertir USD → CDF au payout</strong>
              Sinon pawaPay envoie les retraits USD directement en USD.
            </span>
          </label>
          <div className="rounded-xl border border-border p-3 space-y-1.5">
            <label htmlFor="pp-mode" className="block text-xs font-bold">Environnement pawaPay</label>
            <select
              id="pp-mode"
              value={settings.mode}
              onChange={(e) => setSettings({ ...settings, mode: e.target.value === 'live' ? 'live' : 'sandbox' })}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
            >
              <option value="sandbox">Sandbox (api.sandbox.pawapay.io)</option>
              <option value="live">Live (api.pawapay.io)</option>
            </select>
          </div>
        </div>

        {/* Tokens API */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">API Token Sandbox (Bearer)</p>
              {settings.hasSandboxToken && (
                <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold">Configuré</span>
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

          <div className="rounded-xl border border-border p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">API Token Live (Bearer)</p>
              {settings.hasLiveToken && (
                <span className="rounded-full border border-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Configuré</span>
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

        {/* Taux + URLs Callback */}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="pp-rate" className="block text-xs font-bold">Taux USD → CDF pawaPay</label>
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
          {webhookUrls && (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-bold">Callback Payouts pawaPay</label>
                <div className="flex gap-1.5">
                  <input readOnly value={webhookUrls.payout} className="h-9 w-full rounded-lg border border-border bg-muted/40 px-2.5 text-xs font-mono" />
                  <button type="button" onClick={() => copyUrl(webhookUrls.payout)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border hover:bg-muted" title="Copier">
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold">Callback Deposits pawaPay</label>
                <div className="flex gap-1.5">
                  <input readOnly value={webhookUrls.payin} className="h-9 w-full rounded-lg border border-border bg-muted/40 px-2.5 text-xs font-mono" />
                  <button type="button" onClick={() => copyUrl(webhookUrls.payin)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border hover:bg-muted" title="Copier">
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Test / Encaissement Deposit pawaPay */}
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h4 className="text-sm font-bold">Encaisser ou tester un Dépôt pawaPay (Payin)</h4>
            <p className="text-xs text-muted-foreground">
              Envoie une demande push STK Mobile Money via pawaPay (`POST /v2/deposits`).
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
          <div className="rounded-xl border border-border bg-muted/30 p-3.5 flex items-center gap-2.5 text-xs">
            {activePayin.status === 'paid' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            ) : activePayin.status === 'failed' ? (
              <XCircle className="h-5 w-5 text-red-600 shrink-0" />
            ) : (
              <Loader2 className="h-5 w-5 animate-spin text-sky-600 shrink-0" />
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
    </div>
  );
}
