'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { EnvironmentModeControl, PaymentToggleCard } from './payment-toggle-card';
import { CallbackCopyField, GatewayHeroHeader, GatewaySubTabs, type GatewayBadge } from './rh-gateway-ui';
import { useRhSettingsNav } from './rh-settings-tabs';
import type { PayinProviderChoice, PayoutProviderChoice } from './rh-pawapay-settings';

interface KotaniPaySettingsDto {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  mode: 'sandbox' | 'live';
  hasSandboxApiKey: boolean;
  hasLiveApiKey: boolean;
  sandboxApiKeyMask: string;
  liveApiKeyMask: string;
  sandboxWalletId: string;
  liveWalletId: string;
  hasWebhookSecret: boolean;
  webhookSecretMask: string;
  defaultCountryCode: string;
  defaultCurrency: 'CDF' | 'USD';
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  updatedAt: string | null;
  updatedBy: string;
}

interface KotaniWalletDto {
  id: string;
  name: string;
  currency: string;
  country: string;
  balance: number;
  depositBalance: number;
  status: string;
}

interface PayinRowDto {
  id: string;
  reference: string;
  provider: string;
  source: 'soutenir' | 'admin_rh';
  channel: 'MOBILEMONEY' | 'CARD' | 'CRYPTO';
  operator: string;
  currency: 'USD' | 'CDF';
  amountMinor: number;
  phone: string;
  paymentPageUrl: string | null;
  status: 'pending' | 'paid' | 'failed';
  providerStatus: string | null;
  errorMessage: string | null;
  createdAt: string;
}

type KotaniSection = 'config' | 'payin';

function formatMinor(minor: number, currency: string) {
  return `${(minor / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export function RhKotaniPaySettings({
  onSettingsUpdated,
}: {
  onSettingsUpdated?: () => void;
} = {}) {
  const settingsNav = useRhSettingsNav();
  const [section, setSection] = useState<KotaniSection>('config');
  const [settings, setSettings] = useState<KotaniPaySettingsDto | null>(null);
  const [webhookUrls, setWebhookUrls] = useState<{ payin: string; payout: string } | null>(null);
  const [wallets, setWallets] = useState<KotaniWalletDto[] | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sandboxApiKey, setSandboxApiKey] = useState('');
  const [liveApiKey, setLiveApiKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');

  const [payinOperator, setPayinOperator] = useState('mpesa');
  const [payinCurrency, setPayinCurrency] = useState<'USD' | 'CDF'>('CDF');
  const [payinAmount, setPayinAmount] = useState('1000');
  const [payinPhone, setPayinPhone] = useState('');
  const [payinMotif, setPayinMotif] = useState('Encaissement Kotani Pay Wab-infos');
  const [submittingPayin, setSubmittingPayin] = useState(false);
  const [activePayin, setActivePayin] = useState<PayinRowDto | null>(null);
  const [recentPayins, setRecentPayins] = useState<PayinRowDto[]>([]);
  const [syncingRef, setSyncingRef] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, payinRes] = await Promise.all([
        fetch('/api/redaction/rh/parametres/kotanipay', { cache: 'no-store' }),
        fetch('/api/redaction/rh/payins', { cache: 'no-store' }),
      ]);
      if (cfgRes.ok) {
        const data = await cfgRes.json();
        setSettings(data.settings);
        setWebhookUrls(data.webhookUrls ?? null);
      }
      if (payinRes.ok) {
        const pData = await payinRes.json();
        const rows = Array.isArray(pData.payins)
          ? (pData.payins as PayinRowDto[]).filter((p) => p.provider === 'kotanipay')
          : [];
        setRecentPayins(rows);
      }
    } catch {
      setError('Impossible de charger les paramètres Kotani Pay.');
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
        if (data.payin) {
          setActivePayin(data.payin);
          if (data.payin.status !== 'pending') {
            void loadSettings();
          }
        }
      } catch {
        // ignore transient error
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [activePayin, loadSettings]);

  async function save(clear?: 'sandboxKey' | 'liveKey' | 'webhookSecret') {
    if (!settings) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/redaction/rh/parametres/kotanipay', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activePayoutProvider: settings.activePayoutProvider,
          activePayinProvider: settings.activePayinProvider,
          enabled: settings.enabled,
          mode: settings.mode,
          sandboxApiKey: sandboxApiKey.trim() || undefined,
          liveApiKey: liveApiKey.trim() || undefined,
          clearSandboxApiKey: clear === 'sandboxKey',
          clearLiveApiKey: clear === 'liveKey',
          sandboxWalletId: settings.sandboxWalletId,
          liveWalletId: settings.liveWalletId,
          webhookSecret: webhookSecret.trim() || undefined,
          clearWebhookSecret: clear === 'webhookSecret',
          defaultCountryCode: settings.defaultCountryCode,
          defaultCurrency: settings.defaultCurrency,
          autoPayoutEnabled: settings.autoPayoutEnabled,
          payinEnabled: settings.payinEnabled,
          publicSupportPayinEnabled: settings.publicSupportPayinEnabled,
          allowUsdToCdf: settings.allowUsdToCdf,
          usdToCdfRate: settings.usdToCdfRate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Enregistrement Kotani Pay impossible.');
        return;
      }
      setSettings(data.settings);
      setWebhookUrls(data.webhookUrls ?? null);
      setSandboxApiKey('');
      setLiveApiKey('');
      setWebhookSecret('');
      setNotice('Paramètres Kotani Pay enregistrés.');
      onSettingsUpdated?.();
    } catch {
      setError('Erreur réseau lors de l’enregistrement Kotani Pay.');
    } finally {
      setSaving(false);
    }
  }

  async function checkConnection() {
    setChecking(true);
    setWalletError(null);
    setError(null);
    try {
      const res = await fetch('/api/redaction/rh/parametres/kotanipay?check=1', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Vérification Kotani Pay impossible.');
        return;
      }
      if (data.settings) setSettings(data.settings);
      if (data.walletCheck) {
        setWallets(data.walletCheck.wallets ?? []);
        if (!data.walletCheck.ok) {
          setWalletError(data.walletCheck.error || 'Connexion Kotani Pay échouée.');
        } else {
          setNotice(`${(data.walletCheck.wallets ?? []).length} wallet(s) Fiat Kotani Pay détecté(s).`);
        }
      }
    } catch {
      setError('Impossible de joindre Kotani Pay API v3.');
    } finally {
      setChecking(false);
    }
  }

  async function submitPayin(e: FormEvent) {
    e.preventDefault();
    setSubmittingPayin(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/redaction/rh/payins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'kotanipay',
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
      void loadSettings();
      if (!res.ok) {
        setError(data.error || 'Initiation dépôt Kotani Pay impossible.');
        return;
      }
      setNotice('Demande Mobile Money Kotani Pay envoyée.');
    } catch {
      setError('Erreur réseau vers Kotani Pay.');
    } finally {
      setSubmittingPayin(false);
    }
  }

  async function syncPayin(reference: string) {
    setSyncingRef(reference);
    try {
      const res = await fetch(`/api/redaction/rh/payins?reference=${encodeURIComponent(reference)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && data.payin) {
        if (activePayin?.reference === reference) setActivePayin(data.payin);
        setNotice(`Statut dépôt ${reference} : ${data.payin.status}`);
        void loadSettings();
      }
    } finally {
      setSyncingRef(null);
    }
  }

  if (loading && !settings) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Chargement Kotani Pay...
      </div>
    );
  }

  if (!settings) return null;

  const badges: GatewayBadge[] = [
    { label: 'API v3 STABLECOIN ↔ MOBILE MONEY', tone: 'primary' },
    { label: settings.mode === 'live' ? 'Production Live' : 'Sandbox', tone: settings.mode === 'live' ? 'success' : 'warning' },
    ...(settings.activePayoutProvider === 'kotanipay' ? [{ label: 'Payout actif', tone: 'success' as const }] : []),
    ...(settings.activePayinProvider === 'kotanipay' ? [{ label: 'Payin /soutenir actif', tone: 'success' as const }] : []),
  ];

  return (
    <div className="space-y-5">
      <GatewayHeroHeader
        title="Kotani Pay — Pont Stablecoins ↔ Mobile Money Afrique (API v3)"
        subtitle={
          <>
            Encaissements Mobile Money (<code className="rounded bg-muted px-1">/deposit/mobile-money</code>) et décaissements collaborateurs depuis votre wallet Fiat Kotani Pay (<code className="rounded bg-muted px-1">/withdraw/mobile-money</code>).
          </>
        }
        accent="emerald"
        icon={<ArrowLeftRight className="h-5 w-5" />}
        badges={badges}
        enabled={settings.enabled}
        onToggleEnabled={(next) => setSettings({ ...settings, enabled: next })}
        onCheckBalances={() => void checkConnection()}
        checking={checking}
        checkLabel="Tester & Wallets"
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

      {(wallets || walletError) && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold">Wallets Fiat Kotani Pay ({settings.mode === 'live' ? 'Live' : 'Sandbox'})</span>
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
          {walletError && <p className="text-xs text-red-600">{walletError}</p>}
          {wallets && wallets.length === 0 && !walletError && (
            <p className="text-xs text-muted-foreground">Aucun wallet Fiat trouvé sur ce compte Kotani Pay.</p>
          )}
          {wallets && wallets.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {wallets.map((w) => (
                <div key={w.id} className="rounded-xl border border-border bg-muted/20 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{w.name}</span>
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                      {w.currency || '—'} · {w.country || '—'}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-foreground">
                    Solde : {w.balance.toLocaleString('fr-FR')} {w.currency}
                  </p>
                  <p className="truncate font-mono text-[10px] text-muted-foreground">{w.id}</p>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings(
                        settings.mode === 'live'
                          ? { ...settings, liveWalletId: w.id }
                          : { ...settings, sandboxWalletId: w.id },
                      )
                    }
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    Utiliser ce Wallet ID ({settings.mode === 'live' ? 'Live' : 'Sandbox'})
                  </button>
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
          { id: 'payin', label: 'Test encaissement (Payin)', badge: recentPayins.length ? String(recentPayins.length) : undefined },
        ]}
      />

      {section === 'config' && (
        <div className="space-y-5">
          <EnvironmentModeControl
            mode={settings.mode}
            onChange={(next) => setSettings({ ...settings, mode: next })}
            sandboxHint={settings.hasSandboxApiKey && settings.sandboxWalletId ? 'Clé + Wallet configurés (sandbox-api.kotanipay.io)' : 'Clé ou Wallet ID Sandbox manquant'}
            liveHint={settings.hasLiveApiKey && settings.liveWalletId ? 'Clé + Wallet configurés (api.kotanipay.io)' : 'Clé ou Wallet ID Live manquant'}
          />

          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <h5 className="text-sm font-bold">Règles Dépôt (Payin) & Retrait (Payout)</h5>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <PaymentToggleCard
                checked={settings.enabled}
                onChange={(next) => setSettings({ ...settings, enabled: next })}
                title="Passerelle Kotani Pay"
                subtitle="Autorise les retraits Mobile Money RH via Kotani Pay API v3."
              />
              <PaymentToggleCard
                checked={settings.autoPayoutEnabled}
                onChange={(next) => setSettings({ ...settings, autoPayoutEnabled: next })}
                title="Retrait automatique"
                subtitle="Déclenche le transfert Kotani Pay dès la demande du collaborateur."
              />
              <PaymentToggleCard
                checked={settings.allowUsdToCdf}
                onChange={(next) => setSettings({ ...settings, allowUsdToCdf: next })}
                title="Convertir USD → CDF"
                subtitle="Convertit les retraits USD en CDF avant envoi si votre wallet est en CDF."
              />
              <PaymentToggleCard
                checked={settings.payinEnabled}
                onChange={(next) => setSettings({ ...settings, payinEnabled: next })}
                title="Dépôts Kotani Pay (Payin)"
                subtitle="Autorise les encaissements Mobile Money côté Admin RH."
              />
              <PaymentToggleCard
                checked={settings.publicSupportPayinEnabled}
                onChange={(next) => setSettings({ ...settings, publicSupportPayinEnabled: next })}
                title="Dons /soutenir"
                subtitle="Active le paiement Mobile Money public si Kotani Pay est actif pour le Payin."
              />
              <div className="rounded-xl border border-border bg-background p-3.5 space-y-1.5">
                <label className="block text-xs font-bold text-foreground">Taux USD → CDF</label>
                <input
                  type="number"
                  min={100}
                  max={100000}
                  step="1"
                  value={settings.usdToCdfRate}
                  onChange={(e) => setSettings({ ...settings, usdToCdfRate: Number(e.target.value) || 2800 })}
                  className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-sm font-semibold"
                />
                <p className="text-[10px] text-muted-foreground">Taux utilisé pour convertir les retraits USD en CDF.</p>
              </div>
            </div>

            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-foreground">Code pays ISO par défaut</label>
                <input
                  value={settings.defaultCountryCode}
                  onChange={(e) => setSettings({ ...settings, defaultCountryCode: e.target.value.toUpperCase() })}
                  placeholder="CD"
                  maxLength={4}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm uppercase"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-foreground">Devise Wallet par défaut</label>
                <select
                  value={settings.defaultCurrency}
                  onChange={(e) => setSettings({ ...settings, defaultCurrency: e.target.value === 'USD' ? 'USD' : 'CDF' })}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
                >
                  <option value="CDF">CDF (Franc congolais)</option>
                  <option value="USD">USD (Dollar américain)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              <h5 className="text-sm font-bold">Identifiants API Kotani Pay v3</h5>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-foreground">
                    Clé API Sandbox (Bearer) {settings.hasSandboxApiKey && <span className="font-mono text-[10px] text-emerald-600">({settings.sandboxApiKeyMask})</span>}
                  </label>
                  {settings.hasSandboxApiKey && (
                    <button type="button" onClick={() => void save('sandboxKey')} className="text-[11px] font-semibold text-red-600 hover:underline">
                      Effacer
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={sandboxApiKey}
                  onChange={(e) => setSandboxApiKey(e.target.value)}
                  placeholder={settings.hasSandboxApiKey ? 'Laisser vide pour conserver la clé' : 'Bearer API Key Sandbox'}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-foreground">Wallet ID Fiat Sandbox</label>
                <input
                  value={settings.sandboxWalletId}
                  onChange={(e) => setSettings({ ...settings, sandboxWalletId: e.target.value })}
                  placeholder="UUID du wallet Fiat Sandbox"
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-foreground">
                    Clé API Live (Bearer) {settings.hasLiveApiKey && <span className="font-mono text-[10px] text-emerald-600">({settings.liveApiKeyMask})</span>}
                  </label>
                  {settings.hasLiveApiKey && (
                    <button type="button" onClick={() => void save('liveKey')} className="text-[11px] font-semibold text-red-600 hover:underline">
                      Effacer
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={liveApiKey}
                  onChange={(e) => setLiveApiKey(e.target.value)}
                  placeholder={settings.hasLiveApiKey ? 'Laisser vide pour conserver la clé' : 'Bearer API Key Production Live'}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-foreground">Wallet ID Fiat Live</label>
                <input
                  value={settings.liveWalletId}
                  onChange={(e) => setSettings({ ...settings, liveWalletId: e.target.value })}
                  placeholder="UUID du wallet Fiat Live"
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </div>

              <div className="space-y-1 md:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                    Secret Webhook (X-Kotani-Signature HMAC-SHA256)
                    {settings.hasWebhookSecret && <span className="font-mono text-[10px] text-emerald-600">({settings.webhookSecretMask})</span>}
                  </label>
                  {settings.hasWebhookSecret && (
                    <button type="button" onClick={() => void save('webhookSecret')} className="text-[11px] font-semibold text-red-600 hover:underline">
                      Effacer
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder={settings.hasWebhookSecret ? 'Laisser vide pour conserver le secret' : 'Secret webhook Kotani Pay (Settings → Webhooks)'}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </div>
            </div>

            {webhookUrls && (
              <div className="grid gap-3 border-t border-border pt-4 md:grid-cols-2">
                <CallbackCopyField label="Webhook Dépôt (Payin callback_url)" value={webhookUrls.payin} />
                <CallbackCopyField label="Webhook Retrait (Payout callbackUrl)" value={webhookUrls.payout} />
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'payin' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form onSubmit={submitPayin} className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <h5 className="text-sm font-bold">Tester un encaissement Mobile Money Kotani Pay</h5>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold">
                <span>Opérateur</span>
                <select
                  value={payinOperator}
                  onChange={(e) => setPayinOperator(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal"
                >
                  <option value="mpesa">Vodacom M-Pesa</option>
                  <option value="airtel">Airtel Money</option>
                  <option value="orange">Orange Money</option>
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span>Devise</span>
                <select
                  value={payinCurrency}
                  onChange={(e) => setPayinCurrency(e.target.value as 'USD' | 'CDF')}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal"
                >
                  <option value="CDF">CDF</option>
                  <option value="USD">USD</option>
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span>Montant</span>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={payinAmount}
                  onChange={(e) => setPayinAmount(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold">
                <span>Téléphone Mobile Money</span>
                <input
                  required
                  value={payinPhone}
                  onChange={(e) => setPayinPhone(e.target.value)}
                  placeholder="+243990000000 ou 0990000000"
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold sm:col-span-2">
                <span>Motif</span>
                <input
                  maxLength={180}
                  value={payinMotif}
                  onChange={(e) => setPayinMotif(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={submittingPayin}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submittingPayin ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowLeftRight className="h-3.5 w-3.5" />}
              Lancer l’encaissement
            </button>

            {activePayin && (
              <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold">{activePayin.reference}</span>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    {activePayin.status === 'paid' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                    {activePayin.status === 'failed' && <XCircle className="h-3.5 w-3.5 text-red-600" />}
                    {activePayin.status === 'pending' && <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />}
                    {activePayin.status}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  {formatMinor(activePayin.amountMinor, activePayin.currency)} · {activePayin.phone}
                </p>
                {activePayin.errorMessage && <p className="text-red-600">{activePayin.errorMessage}</p>}
              </div>
            )}
          </form>

          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-3">
            <h5 className="text-sm font-bold">Derniers dépôts Kotani Pay</h5>
            {recentPayins.length === 0 ? (
              <p className="text-xs text-muted-foreground">Aucun dépôt Kotani Pay enregistré pour le moment.</p>
            ) : (
              <div className="divide-y divide-border/70">
                {recentPayins.slice(0, 8).map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-foreground">{p.reference}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {formatMinor(p.amountMinor, p.currency)} · {p.phone || p.operator} · {p.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={syncingRef === p.reference}
                      onClick={() => void syncPayin(p.reference)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${syncingRef === p.reference ? 'animate-spin' : ''}`} />
                      Vérifier
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
