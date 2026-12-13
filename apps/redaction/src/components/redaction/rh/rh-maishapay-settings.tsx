'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  RefreshCw,
  Smartphone,
  Wallet,
  XCircle,
} from 'lucide-react';

export type GatewayProvider = 'saspay' | 'maishapay';

export interface MaishaPaySettingsDto {
  activeProvider: GatewayProvider;
  enabled: boolean;
  mode: 'sandbox' | 'live';
  hasSandboxPublicKey: boolean;
  hasSandboxSecretKey: boolean;
  hasLivePublicKey: boolean;
  hasLiveSecretKey: boolean;
  sandboxPublicKeyMask: string;
  sandboxSecretKeyMask: string;
  livePublicKeyMask: string;
  liveSecretKeyMask: string;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  updatedAt: string | null;
  updatedBy: string;
}

interface BalanceEntry {
  wallet: 'Transfert' | 'Collect';
  currency: 'USD' | 'CDF';
  balanceDecimal: number;
  merchant: string | null;
  gatewayMode: string | null;
  ok: boolean;
  error?: string;
}

interface PayinRowDto {
  id: string;
  reference: string;
  source: 'soutenir' | 'admin_rh';
  channel: 'MOBILEMONEY' | 'CARD';
  operator: string;
  currency: 'USD' | 'CDF';
  amountMinor: number;
  phone: string;
  customerName: string;
  motif: string;
  providerTxId: string | null;
  paymentPageUrl: string | null;
  status: 'pending' | 'paid' | 'failed';
  errorMessage: string | null;
  createdAt: string;
}

function formatMinor(minor: number, currency: string) {
  const num = (minor / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${num} ${currency}`;
}

export function RhMaishaPaySettings({
  onProviderChanged,
}: {
  onProviderChanged?: (provider: GatewayProvider) => void;
}) {
  const [settings, setSettings] = useState<MaishaPaySettingsDto | null>(null);
  const [webhookUrls, setWebhookUrls] = useState<{ payout: string; payin: string } | null>(null);
  const [balances, setBalances] = useState<BalanceEntry[] | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sandboxPublicKey, setSandboxPublicKey] = useState('');
  const [sandboxSecretKey, setSandboxSecretKey] = useState('');
  const [livePublicKey, setLivePublicKey] = useState('');
  const [liveSecretKey, setLiveSecretKey] = useState('');

  // Admin Payin form & history
  const [payinChannel, setPayinChannel] = useState<'MOBILEMONEY' | 'CARD'>('MOBILEMONEY');
  const [payinOperator, setPayinOperator] = useState('airtel');
  const [payinCurrency, setPayinCurrency] = useState<'USD' | 'CDF'>('USD');
  const [payinAmount, setPayinAmount] = useState('1');
  const [payinPhone, setPayinPhone] = useState('');
  const [payinMotif, setPayinMotif] = useState('Approvisionnement Collect MaishaPay');
  const [submittingPayin, setSubmittingPayin] = useState(false);
  const [activePayin, setActivePayin] = useState<PayinRowDto | null>(null);
  const [recentPayins, setRecentPayins] = useState<PayinRowDto[]>([]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [mpRes, listRes] = await Promise.all([
        fetch('/api/redaction/rh/parametres/maishapay', { cache: 'no-store' }),
        fetch('/api/redaction/rh/payins', { cache: 'no-store' }),
      ]);
      if (mpRes.ok) {
        const data = await mpRes.json();
        setSettings(data.settings);
        setWebhookUrls(data.webhookUrls ?? null);
        if (data.settings?.activeProvider) {
          onProviderChanged?.(data.settings.activeProvider);
        }
      }
      if (listRes.ok) {
        const data = await listRes.json();
        setRecentPayins(data.payins ?? []);
      }
    } catch {
      setError('Impossible de charger les paramètres MaishaPay.');
    } finally {
      setLoading(false);
    }
  }, [onProviderChanged]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  // Poll live status if an Admin test payin is pending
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
            setRecentPayins((prev) => [
              data.payin,
              ...prev.filter((p) => p.id !== data.payin.id),
            ]);
          }
        }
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
      const res = await fetch('/api/redaction/rh/parametres/maishapay', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeProvider: settings.activeProvider,
          enabled: settings.enabled,
          mode: settings.mode,
          sandboxPublicKey: sandboxPublicKey.trim() || undefined,
          sandboxSecretKey: sandboxSecretKey.trim() || undefined,
          livePublicKey: livePublicKey.trim() || undefined,
          liveSecretKey: liveSecretKey.trim() || undefined,
          clearSandboxKeys: clearFlags?.clearSandbox ?? false,
          clearLiveKeys: clearFlags?.clearLive ?? false,
          autoPayoutEnabled: settings.autoPayoutEnabled,
          payinEnabled: settings.payinEnabled,
          publicSupportPayinEnabled: settings.publicSupportPayinEnabled,
          allowUsdToCdf: settings.allowUsdToCdf,
          usdToCdfRate: settings.usdToCdfRate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Échec de l’enregistrement MaishaPay');
        return;
      }
      setSettings(data.settings);
      setWebhookUrls(data.webhookUrls ?? webhookUrls);
      setSandboxPublicKey('');
      setSandboxSecretKey('');
      setLivePublicKey('');
      setLiveSecretKey('');
      onProviderChanged?.(data.settings.activeProvider);
      setNotice('Paramètres MaishaPay enregistrés.');
    } catch {
      setError('Erreur réseau lors de l’enregistrement MaishaPay.');
    } finally {
      setSaving(false);
    }
  }

  async function checkBalances() {
    setChecking(true);
    setBalanceError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/redaction/rh/parametres/maishapay?check=1', { cache: 'no-store' });
      const data = await res.json();
      if (data.balanceCheck?.ok) {
        setBalances(data.balanceCheck.balances ?? []);
        setNotice('Connexion MaishaPay vérifiée.');
      } else {
        setBalances(data.balanceCheck?.balances ?? []);
        setBalanceError(data.balanceCheck?.error || 'Impossible de récupérer les soldes MaishaPay.');
      }
    } catch {
      setBalanceError('Erreur réseau vers MaishaPay.');
    } finally {
      setChecking(false);
    }
  }

  async function startAdminPayin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmittingPayin(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/redaction/rh/payins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: payinChannel,
          operator: payinChannel === 'MOBILEMONEY' ? payinOperator : undefined,
          currency: payinCurrency,
          amount: Number(payinAmount),
          phone: payinPhone,
          motif: payinMotif,
        }),
      });
      const data = await res.json();
      if (data.payin) {
        setActivePayin(data.payin);
        setRecentPayins((prev) => [data.payin, ...prev.filter((p) => p.id !== data.payin.id)]);
      }
      if (!res.ok) {
        setError(data.error || 'Échec d’initiation du Payin MaishaPay.');
        return;
      }
      setNotice(
        data.payin?.channel === 'CARD'
          ? 'Lien de paiement carte prêt.'
          : 'Demande de paiement envoyée sur le téléphone.',
      );
    } catch {
      setError('Erreur réseau lors de l’initiation du Payin.');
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
        <Loader2 className="h-4 w-4 animate-spin" /> Chargement MaishaPay...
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

      <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/[0.04] via-card to-card p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-base font-bold">MaishaPay — Payin & Payout RDC</h4>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${settings.mode === 'live' ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>
                {settings.mode === 'live' ? 'LIVE (1)' : 'SANDBOX (0)'}
              </span>
              {settings.activeProvider === 'maishapay' && (
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  Prestataire Payout actif
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Gère les retraits Mobile Money en USD et CDF (Airtel, M-Pesa, Orange, Africell) ainsi que les encaissements Payin RH et /soutenir.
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
              Soldes MaishaPay
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Enregistrer MaishaPay
            </button>
          </div>
        </div>

        {/* Sélecteur prestataire Payout actif */}
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setSettings({ ...settings, activeProvider: 'maishapay' })}
            className={`rounded-xl border p-3.5 text-left transition ${
              settings.activeProvider === 'maishapay'
                ? 'border-emerald-500 bg-emerald-500/10'
                : 'border-border bg-background hover:bg-muted/40'
            }`}
          >
            <p className="text-sm font-bold">Utiliser MaishaPay pour les retraits</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Supporte USD natif + CDF, M-Pesa, Airtel, Orange et Africell sans conversion obligatoire.
            </p>
          </button>
          <button
            type="button"
            onClick={() => setSettings({ ...settings, activeProvider: 'saspay' })}
            className={`rounded-xl border p-3.5 text-left transition ${
              settings.activeProvider === 'saspay'
                ? 'border-primary bg-primary/10'
                : 'border-border bg-background hover:bg-muted/40'
            }`}
          >
            <p className="text-sm font-bold">Utiliser SasPay pour les retraits</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Bascule le paiement automatique et le bouton admin sur SasPay (CDF RDC).
            </p>
          </button>
        </div>

        {/* Soldes MaishaPay */}
        {(balances || balanceError) && (
          <div className="rounded-xl border border-border bg-background p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Portefeuilles MaishaPay ({settings.mode.toUpperCase()})
              </p>
              {balances?.find((b) => b.merchant)?.merchant ? (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Marchand : {balances.find((b) => b.merchant)?.merchant}
                </span>
              ) : null}
            </div>
            {balanceError && <p className="text-xs text-red-600">{balanceError}</p>}
            {balances && balances.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-4">
                {balances.map((b) => (
                  <div key={`${b.wallet}-${b.currency}`} className="rounded-lg border border-border p-2.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      {b.wallet} ({b.currency})
                    </p>
                    {b.ok ? (
                      <p className="mt-0.5 text-sm font-bold">
                        {b.balanceDecimal.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {b.currency}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[11px] text-red-600">{b.error || 'Indisponible'}</p>
                    )}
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
              <strong className="block text-sm">Payouts MaishaPay activés</strong>
              Autorise les transferts B2C Mobile Money depuis Paramètres / Retraits.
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
              Déclenche MaishaPay automatiquement à la demande du collaborateur (si prestataire actif).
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
              <strong className="block text-sm">Payin MaishaPay activé</strong>
              Autorise les encaissements Mobile Money et Carte vers votre compte Collect.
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
              Permet aux lecteurs de payer directement par Mobile Money / Carte sur /soutenir.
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
              Sinon MaishaPay verse les retraits USD directement en dollars USD.
            </span>
          </label>
          <div className="rounded-xl border border-border p-3 space-y-1.5">
            <label htmlFor="mp-mode" className="block text-xs font-bold">Environnement MaishaPay</label>
            <select
              id="mp-mode"
              value={settings.mode}
              onChange={(e) => setSettings({ ...settings, mode: e.target.value === 'live' ? 'live' : 'sandbox' })}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
            >
              <option value="sandbox">Sandbox / Test (gatewayMode = 0)</option>
              <option value="live">Live / Production (gatewayMode = 1)</option>
            </select>
          </div>
        </div>

        {/* Clés API */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">Clés Sandbox (Test)</p>
              {settings.hasSandboxPublicKey && settings.hasSandboxSecretKey && (
                <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold">Configurées</span>
              )}
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium">Public API Key Sandbox (MP-SBPK-...)</label>
              <input
                value={sandboxPublicKey}
                onChange={(e) => setSandboxPublicKey(e.target.value)}
                placeholder={settings.sandboxPublicKeyMask || 'MP-SBPK-...'}
                autoComplete="off"
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium">Secret API Key Sandbox (MP-SBSK-...)</label>
              <input
                type="password"
                value={sandboxSecretKey}
                onChange={(e) => setSandboxSecretKey(e.target.value)}
                placeholder={settings.sandboxSecretKeyMask || 'MP-SBSK-...'}
                autoComplete="new-password"
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
              />
            </div>
            {(settings.hasSandboxPublicKey || settings.hasSandboxSecretKey) && (
              <button type="button" onClick={() => void save({ clearSandbox: true })} className="text-xs font-semibold text-red-600 hover:underline">
                Effacer clés Sandbox
              </button>
            )}
          </div>

          <div className="rounded-xl border border-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">Clés Live (Production)</p>
              {settings.hasLivePublicKey && settings.hasLiveSecretKey && (
                <span className="rounded-full border border-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Configurées</span>
              )}
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium">Public API Key Live (MP-LIVEPK-...)</label>
              <input
                value={livePublicKey}
                onChange={(e) => setLivePublicKey(e.target.value)}
                placeholder={settings.livePublicKeyMask || 'MP-LIVEPK-...'}
                autoComplete="off"
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium">Secret API Key Live (MP-LIVESK-...)</label>
              <input
                type="password"
                value={liveSecretKey}
                onChange={(e) => setLiveSecretKey(e.target.value)}
                placeholder={settings.liveSecretKeyMask || 'MP-LIVESK-...'}
                autoComplete="new-password"
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
              />
            </div>
            {(settings.hasLivePublicKey || settings.hasLiveSecretKey) && (
              <button type="button" onClick={() => void save({ clearLive: true })} className="text-xs font-semibold text-red-600 hover:underline">
                Effacer clés Live
              </button>
            )}
          </div>
        </div>

        {/* Taux + URLs Callback */}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="mp-rate" className="block text-xs font-bold">Taux USD → CDF MaishaPay</label>
            <input
              id="mp-rate"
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
                <label className="block text-xs font-bold">Callback Payout MaishaPay</label>
                <div className="flex gap-1.5">
                  <input readOnly value={webhookUrls.payout} className="h-9 w-full rounded-lg border border-border bg-muted/40 px-2.5 text-xs font-mono" />
                  <button type="button" onClick={() => copyUrl(webhookUrls.payout)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border hover:bg-muted" title="Copier">
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold">Callback Payin MaishaPay</label>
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

      {/* Module Encaissement / Test Payin Admin */}
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h4 className="text-sm font-bold">Encaisser ou tester un Payin MaishaPay</h4>
            <p className="text-xs text-muted-foreground">
              Permet de recevoir un paiement Mobile Money ou Carte vers le portefeuille Collect (ou tester le flux en Sandbox/Live).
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

        <form onSubmit={startAdminPayin} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end">
          <div className="space-y-1">
            <label className="block text-xs font-medium">Canal</label>
            <select
              value={payinChannel}
              onChange={(e) => setPayinChannel(e.target.value === 'CARD' ? 'CARD' : 'MOBILEMONEY')}
              className="h-9 w-full rounded-lg border border-border bg-background px-2 text-xs"
            >
              <option value="MOBILEMONEY">Mobile Money</option>
              <option value="CARD">Carte Visa / Mastercard</option>
            </select>
          </div>

          {payinChannel === 'MOBILEMONEY' && (
            <div className="space-y-1">
              <label className="block text-xs font-medium">Opérateur</label>
              <select
                value={payinOperator}
                onChange={(e) => setPayinOperator(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-xs"
              >
                <option value="airtel">Airtel Money</option>
                <option value="mpesa">M-Pesa</option>
                <option value="orange">Orange Money</option>
                <option value="africell">Africell Money</option>
              </select>
            </div>
          )}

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
              min={payinCurrency === 'USD' ? '0.5' : '150'}
              step={payinCurrency === 'USD' ? '0.5' : '100'}
              value={payinAmount}
              onChange={(e) => setPayinAmount(e.target.value)}
              required
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
            />
          </div>

          {payinChannel === 'MOBILEMONEY' && (
            <div className="space-y-1">
              <label className="block text-xs font-medium">Téléphone (+243...)</label>
              <input
                value={payinPhone}
                onChange={(e) => setPayinPhone(e.target.value)}
                placeholder="+243990000000"
                required
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
              />
            </div>
          )}

          <div className="space-y-1 sm:col-span-2 lg:col-span-1">
            <button
              type="submit"
              disabled={submittingPayin}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {submittingPayin ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : payinChannel === 'CARD' ? (
                <CreditCard className="h-3.5 w-3.5" />
              ) : (
                <Smartphone className="h-3.5 w-3.5" />
              )}
              Encaisser
            </button>
          </div>

          <div className="sm:col-span-2 lg:col-span-6 space-y-1">
            <label className="block text-xs font-medium">Motif (optionnel)</label>
            <input
              value={payinMotif}
              onChange={(e) => setPayinMotif(e.target.value)}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
            />
          </div>
        </form>

        {activePayin && (
          <div className="rounded-xl border border-border bg-muted/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              {activePayin.status === 'paid' ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              ) : activePayin.status === 'failed' ? (
                <XCircle className="h-5 w-5 text-red-600 shrink-0" />
              ) : (
                <Loader2 className="h-5 w-5 animate-spin text-amber-600 shrink-0" />
              )}
              <div>
                <p className="font-bold">
                  {activePayin.reference} — {formatMinor(activePayin.amountMinor, activePayin.currency)}
                </p>
                <p className="text-muted-foreground">
                  {activePayin.status === 'paid'
                    ? 'Encaissement confirmé.'
                    : activePayin.status === 'failed'
                      ? activePayin.errorMessage || 'Paiement échoué.'
                      : activePayin.paymentPageUrl
                        ? 'En attente de validation sur la page carte MaishaPay.'
                        : 'En attente de validation PIN sur le téléphone du client...'}
                </p>
              </div>
            </div>
            {activePayin.paymentPageUrl && activePayin.status === 'pending' && (
              <a
                href={activePayin.paymentPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground"
              >
                Ouvrir le paiement carte <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}

        {recentPayins.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="p-2.5">Référence</th>
                  <th className="p-2.5">Source</th>
                  <th className="p-2.5">Canal</th>
                  <th className="p-2.5">Montant</th>
                  <th className="p-2.5">Statut</th>
                  <th className="p-2.5">Date</th>
                </tr>
              </thead>
              <tbody>
                {recentPayins.slice(0, 10).map((p) => (
                  <tr key={p.id} className="border-t border-border">
                    <td className="p-2.5 font-mono">{p.reference}</td>
                    <td className="p-2.5">
                      <span className="rounded-full border border-border px-2 py-0.5 text-[10px]">
                        {p.source === 'soutenir' ? '/soutenir' : 'Admin RH'}
                      </span>
                    </td>
                    <td className="p-2.5">{p.operator || p.channel}</td>
                    <td className="p-2.5 font-semibold">{formatMinor(p.amountMinor, p.currency)}</td>
                    <td className="p-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          p.status === 'paid'
                            ? 'bg-emerald-600 text-white'
                            : p.status === 'failed'
                              ? 'bg-red-600 text-white'
                              : 'bg-muted text-foreground'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="p-2.5 text-muted-foreground">
                      {new Date(p.createdAt).toLocaleString('fr-FR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
