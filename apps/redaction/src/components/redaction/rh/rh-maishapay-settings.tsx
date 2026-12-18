'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { EnvironmentModeControl, PaymentToggleCard } from './payment-toggle-card';
import { CallbackCopyField, GatewayHeroHeader, GatewaySubTabs, type GatewayBadge } from './rh-gateway-ui';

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

type MaishaPaySection = 'config' | 'payin';

function formatMinor(minor: number, currency: string) {
  const num = (minor / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${num} ${currency}`;
}

export function RhMaishaPaySettings({
  onProviderChanged,
  onSettingsUpdated,
}: {
  onProviderChanged?: (provider: GatewayProvider) => void;
  onSettingsUpdated?: () => void;
}) {
  const [section, setSection] = useState<MaishaPaySection>('config');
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
          setRecentPayins((prev) => [data.payin, ...prev.filter((p) => p.id !== data.payin.id)]);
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
      onSettingsUpdated?.();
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

  if (loading && !settings) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Chargement MaishaPay...
      </div>
    );
  }

  if (!settings) return null;

  const badges: GatewayBadge[] = [
    { label: settings.mode === 'live' ? 'LIVE (1)' : 'SANDBOX (0)', tone: settings.mode === 'live' ? 'primary' : 'neutral' },
  ];

  return (
    <div className="space-y-5">
      <GatewayHeroHeader
        title="MaishaPay — Payin & Payout RDC"
        subtitle="Retraits Mobile Money en USD & CDF (Airtel, M-Pesa, Orange, Africell) et encaissements Payin RH / Carte bancaire."
        accent="emerald"
        icon={<CreditCard className="h-5 w-5" />}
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
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {balances.map((b) => (
                <div key={`${b.wallet}-${b.currency}`} className="rounded-xl border border-border bg-muted/20 p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {b.wallet} ({b.currency})
                  </p>
                  {b.ok ? (
                    <p className="mt-0.5 text-sm font-bold text-foreground">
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

      <GatewaySubTabs
        value={section}
        onChange={setSection}
        items={[
          { id: 'config', label: 'Configuration & clés' },
          { id: 'payin', label: 'Encaisser & Payins', badge: recentPayins.length ? String(recentPayins.length) : undefined },
        ]}
      />

      {section === 'config' && (
        <div className="space-y-5">
          {/* Environnement + comportements */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <h5 className="text-sm font-bold">Environnement & options de paiement</h5>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <EnvironmentModeControl
                mode={settings.mode}
                onChange={(next) => setSettings({ ...settings, mode: next })}
                sandboxHint="gatewayMode = 0 (Test)"
                liveHint="gatewayMode = 1 (Production)"
              />
              <PaymentToggleCard
                checked={settings.enabled}
                onChange={(next) => setSettings({ ...settings, enabled: next })}
                title="Payouts MaishaPay"
                subtitle="Autorise les transferts B2C Mobile Money depuis Retraits."
              />
              <PaymentToggleCard
                checked={settings.autoPayoutEnabled}
                onChange={(next) => setSettings({ ...settings, autoPayoutEnabled: next })}
                title="Retrait collaborateur auto"
                subtitle="Déclenche MaishaPay automatiquement (si actif dans Routage)."
              />
              <PaymentToggleCard
                checked={settings.payinEnabled}
                onChange={(next) => setSettings({ ...settings, payinEnabled: next })}
                title="Payin MaishaPay"
                subtitle="Autorise les encaissements Mobile Money et Carte vers Collect."
              />
              <PaymentToggleCard
                checked={settings.publicSupportPayinEnabled}
                onChange={(next) => setSettings({ ...settings, publicSupportPayinEnabled: next })}
                title="Payin public sur /soutenir"
                subtitle="Permet aux lecteurs de payer par Mobile Money / Carte."
              />
              <PaymentToggleCard
                checked={settings.allowUsdToCdf}
                onChange={(next) => setSettings({ ...settings, allowUsdToCdf: next })}
                title="Convertir USD → CDF au payout"
                subtitle="Sinon MaishaPay verse les retraits USD directement en USD."
              />
            </div>

            <div className="max-w-xs space-y-1 border-t border-border pt-4">
              <label htmlFor="mp-rate" className="block text-xs font-bold">
                Taux USD → CDF MaishaPay
              </label>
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
          </div>

          {/* Clés API + Callbacks */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <h5 className="flex items-center gap-2 text-sm font-bold">
              <KeyRound className="h-4 w-4 text-primary" /> Clés d’API MaishaPay
            </h5>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold">Clés Sandbox (Test)</p>
                  {settings.hasSandboxPublicKey && settings.hasSandboxSecretKey && (
                    <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-semibold">
                      Configurées
                    </span>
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

              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold">Clés Live (Production)</p>
                  {settings.hasLivePublicKey && settings.hasLiveSecretKey && (
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Configurées
                    </span>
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

            {webhookUrls && (
              <div className="grid gap-3 border-t border-border pt-4 md:grid-cols-2">
                <CallbackCopyField label="Callback Payout MaishaPay" value={webhookUrls.payout} />
                <CallbackCopyField label="Callback Payin MaishaPay" value={webhookUrls.payin} />
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'payin' && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h5 className="text-sm font-bold">Encaisser ou tester un Payin MaishaPay</h5>
              <p className="text-xs text-muted-foreground">
                Reçoit un paiement Mobile Money ou Carte vers le portefeuille Collect.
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
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3.5">
              <div className="flex items-center gap-2.5 text-xs">
                {activePayin.status === 'paid' ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                ) : activePayin.status === 'failed' ? (
                  <XCircle className="h-5 w-5 shrink-0 text-red-600" />
                ) : (
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin text-amber-600" />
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
      )}
    </div>
  );
}
