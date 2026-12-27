'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Coins,
  ExternalLink,
  GitBranch,
  KeyRound,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { PaymentToggleCard } from './payment-toggle-card';
import { CallbackCopyField, GatewayHeroHeader, GatewaySubTabs, type GatewayBadge } from './rh-gateway-ui';
import { useRhSettingsNav } from './rh-settings-tabs';
import type { PayinProviderChoice, PayoutProviderChoice } from '@/lib/redaction/rh/pawapay-settings';

interface CryptomusSettingsDto {
  activePayoutProvider: PayoutProviderChoice;
  activePayinProvider: PayinProviderChoice;
  enabled: boolean;
  merchantUuid: string;
  hasPaymentApiKey: boolean;
  hasPayoutApiKey: boolean;
  paymentApiKeyMask: string;
  payoutApiKeyMask: string;
  defaultPayoutCurrency: string;
  defaultPayoutNetwork: string;
  payoutIsSubtract: boolean;
  autoPayoutEnabled: boolean;
  payinEnabled: boolean;
  publicSupportPayinEnabled: boolean;
  usdToCdfRate: number;
  updatedAt: string | null;
  updatedBy: string;
}

interface CryptomusBalanceEntry {
  uuid: string;
  currencyCode: string;
  balance: string;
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
  paymentPageUrl: string | null;
  status: 'pending' | 'paid' | 'failed';
  providerStatus: string | null;
  errorMessage: string | null;
  createdAt: string;
}

type CryptomusSection = 'config' | 'payin';

const CRYPTO_NETWORK_OPTIONS = [
  { id: 'usdt_trc20', label: 'USDT (TRC-20 / TRON)', currency: 'USDT', network: 'TRON' },
  { id: 'usdt_bep20', label: 'USDT (BEP-20 / BSC)', currency: 'USDT', network: 'BSC' },
  { id: 'usdt_erc20', label: 'USDT (ERC-20 / Ethereum)', currency: 'USDT', network: 'ETH' },
  { id: 'usdt_ton', label: 'USDT (TON)', currency: 'USDT', network: 'TON' },
  { id: 'btc', label: 'Bitcoin (BTC)', currency: 'BTC', network: 'BTC' },
  { id: 'eth', label: 'Ethereum (ETH)', currency: 'ETH', network: 'ETH' },
  { id: 'trx', label: 'TRON (TRX)', currency: 'TRX', network: 'TRON' },
  { id: 'ton', label: 'Toncoin (TON)', currency: 'TON', network: 'TON' },
  { id: 'sol', label: 'Solana (SOL)', currency: 'SOL', network: 'SOL' },
];

function formatMinor(minor: number, currency: string) {
  return `${(minor / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export function RhCryptomusSettings({
  onSettingsUpdated,
}: {
  onSettingsUpdated?: () => void;
} = {}) {
  const settingsNav = useRhSettingsNav();
  const [section, setSection] = useState<CryptomusSection>('config');
  const [settings, setSettings] = useState<CryptomusSettingsDto | null>(null);
  const [webhookUrls, setWebhookUrls] = useState<{ payin: string; payout: string } | null>(null);
  const [balances, setBalances] = useState<CryptomusBalanceEntry[] | null>(null);
  const [checkMeta, setCheckMeta] = useState<{ paymentOk: boolean; payoutOk: boolean; error?: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [paymentApiKey, setPaymentApiKey] = useState('');
  const [payoutApiKey, setPayoutApiKey] = useState('');

  const [payinCurrency, setPayinCurrency] = useState<'USD' | 'CDF'>('USD');
  const [payinAmount, setPayinAmount] = useState('10');
  const [payinCrypto, setPayinCrypto] = useState('usdt_trc20');
  const [payinMotif, setPayinMotif] = useState('Dépôt Crypto Wab-infos');
  const [submittingPayin, setSubmittingPayin] = useState(false);
  const [activePayin, setActivePayin] = useState<PayinRowDto | null>(null);
  const [recentPayins, setRecentPayins] = useState<PayinRowDto[]>([]);
  const [syncingRef, setSyncingRef] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, payinRes] = await Promise.all([
        fetch('/api/redaction/rh/parametres/cryptomus', { cache: 'no-store' }),
        fetch('/api/redaction/rh/payins', { cache: 'no-store' }),
      ]);
      if (cfgRes.ok) {
        const data = await cfgRes.json();
        setSettings(data.settings);
        setWebhookUrls(data.webhookUrls ?? null);
      }
      if (payinRes.ok) {
        const pData = await payinRes.json();
        const rows = (pData.payins ?? []) as PayinRowDto[];
        setRecentPayins(rows.filter((r) => r.provider === 'cryptomus'));
      }
    } catch {
      setError('Impossible de charger la configuration Cryptomus.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function save(clearKey?: 'payment' | 'payout') {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/redaction/rh/parametres/cryptomus', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...settings,
          paymentApiKey: paymentApiKey.trim() || undefined,
          payoutApiKey: payoutApiKey.trim() || undefined,
          clearPaymentApiKey: clearKey === 'payment',
          clearPayoutApiKey: clearKey === 'payout',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Enregistrement impossible.');
        return;
      }
      setSettings(data.settings);
      setWebhookUrls(data.webhookUrls ?? null);
      setPaymentApiKey('');
      setPayoutApiKey('');
      setNotice('Paramètres Cryptomus enregistrés.');
      onSettingsUpdated?.();
    } catch {
      setError('Erreur réseau lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  }

  async function checkConnection() {
    setChecking(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/redaction/rh/parametres/cryptomus?check=1&full=1', {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.connectionCheck) {
        setBalances(data.connectionCheck.balances ?? []);
        setCheckMeta({
          paymentOk: Boolean(data.connectionCheck.paymentOk),
          payoutOk: Boolean(data.connectionCheck.payoutOk),
          error: data.connectionCheck.error,
        });
        if (data.connectionCheck.ok) {
          setNotice('Connexion Cryptomus vérifiée (Payin & Payout opérationnels).');
        } else if (data.connectionCheck.error) {
          setError(data.connectionCheck.error);
        }
      }
    } catch {
      setError('Impossible d’interroger l’API Cryptomus.');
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
          provider: 'cryptomus',
          channel: 'CRYPTO',
          operator: payinCrypto,
          currency: payinCurrency,
          amount: Number(payinAmount),
          motif: payinMotif,
        }),
      });
      const data = await res.json();
      if (data.payin) setActivePayin(data.payin);
      void loadSettings();
      if (!res.ok) {
        setError(data.error || 'Création facture Cryptomus impossible.');
        return;
      }
      setNotice('Lien de dépôt Cryptomus généré.');
    } catch {
      setError('Erreur réseau vers Cryptomus.');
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
        <Loader2 className="h-4 w-4 animate-spin" /> Chargement Cryptomus...
      </div>
    );
  }

  if (!settings) return null;

  const badges: GatewayBadge[] = [
    { label: 'CRYPTO API v1', tone: 'primary' },
    ...(settings.activePayoutProvider === 'cryptomus' ? [{ label: 'Payout actif', tone: 'success' as const }] : []),
    ...(settings.activePayinProvider === 'cryptomus' ? [{ label: 'Payin /soutenir actif', tone: 'success' as const }] : []),
  ];

  return (
    <div className="space-y-5">
      <GatewayHeroHeader
        title="Cryptomus — Dépôts & Retraits Crypto (USDT, BTC, ETH, TON, SOL)"
        subtitle={
          <>
            Encaissements via facture hébergée Cryptomus (<code className="rounded bg-muted px-1">/v1/payment</code>) et décaissements collaborateurs vers portefeuille crypto (<code className="rounded bg-muted px-1">/v1/payout</code>).
          </>
        }
        accent="primary"
        icon={<Coins className="h-5 w-5" />}
        badges={badges}
        enabled={settings.enabled}
        onToggleEnabled={(next) => setSettings({ ...settings, enabled: next })}
        onCheckBalances={() => void checkConnection()}
        checking={checking}
        checkLabel="Tester & Soldes"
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

      {(balances || checkMeta) && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-xs font-bold">
              <span>Portefeuilles Cryptomus</span>
              {checkMeta && (
                <>
                  <span className={checkMeta.paymentOk ? 'text-emerald-600' : 'text-red-600'}>
                    Payment Key : {checkMeta.paymentOk ? 'OK' : 'Échec'}
                  </span>
                  <span className={checkMeta.payoutOk ? 'text-emerald-600' : 'text-amber-600'}>
                    Payout Key : {checkMeta.payoutOk ? 'OK' : 'Non vérifiée'}
                  </span>
                </>
              )}
            </div>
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
          {balances && balances.length === 0 && (
            <p className="text-xs text-muted-foreground">Aucun solde retourné sur ce compte marchand.</p>
          )}
          {balances && balances.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {balances.map((b, idx) => (
                <div key={`${b.uuid}-${b.currencyCode}-${idx}`} className="rounded-xl border border-border bg-muted/20 p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">{b.currencyCode}</p>
                  <p className="mt-0.5 text-sm font-bold text-foreground">
                    {b.balance} {b.currencyCode}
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
          { id: 'payin', label: 'Dépôt (Payin Crypto)', badge: recentPayins.length ? String(recentPayins.length) : undefined },
        ]}
      />

      {section === 'config' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <h5 className="text-sm font-bold">Règles Dépôt (Payin) & Retrait (Payout)</h5>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <PaymentToggleCard
                checked={settings.enabled}
                onChange={(next) => setSettings({ ...settings, enabled: next })}
                title="Passerelle Cryptomus"
                subtitle="Autorise les retraits crypto RH via Cryptomus Payout."
              />
              <PaymentToggleCard
                checked={settings.autoPayoutEnabled}
                onChange={(next) => setSettings({ ...settings, autoPayoutEnabled: next })}
                title="Retrait crypto automatique"
                subtitle="Envoie le transfert crypto automatiquement dès la demande."
              />
              <PaymentToggleCard
                checked={settings.payoutIsSubtract}
                onChange={(next) => setSettings({ ...settings, payoutIsSubtract: next })}
                title="Déduire les frais réseau"
                subtitle="Si actif, les frais blockchain sont déduits du montant envoyé."
              />
              <PaymentToggleCard
                checked={settings.payinEnabled}
                onChange={(next) => setSettings({ ...settings, payinEnabled: next })}
                title="Dépôts Cryptomus (Payin)"
                subtitle="Autorise la création de factures de dépôt crypto."
              />
              <PaymentToggleCard
                checked={settings.publicSupportPayinEnabled}
                onChange={(next) => setSettings({ ...settings, publicSupportPayinEnabled: next })}
                title="Dons Crypto sur /soutenir"
                subtitle="Active le paiement crypto public si Cryptomus est actif."
              />
              <div className="rounded-xl border border-border bg-background p-3.5 space-y-1.5">
                <label className="block text-xs font-bold text-foreground">Taux de conversion USD → CDF</label>
                <input
                  type="number"
                  min={100}
                  max={100000}
                  step="1"
                  value={settings.usdToCdfRate}
                  onChange={(e) => setSettings({ ...settings, usdToCdfRate: Number(e.target.value) || 2800 })}
                  className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-sm font-semibold"
                />
                <p className="text-[10px] text-muted-foreground">Utilisé pour convertir les montants CDF en USD.</p>
              </div>
            </div>

            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-foreground">Crypto / Réseau Payout par défaut</label>
                <select
                  value={`${settings.defaultPayoutCurrency}:${settings.defaultPayoutNetwork}`}
                  onChange={(e) => {
                    const [cur, net] = e.target.value.split(':');
                    setSettings({
                      ...settings,
                      defaultPayoutCurrency: cur || 'USDT',
                      defaultPayoutNetwork: net || 'TRON',
                    });
                  }}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
                >
                  {CRYPTO_NETWORK_OPTIONS.map((opt) => (
                    <option key={opt.id} value={`${opt.currency}:${opt.network}`}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              <h5 className="text-sm font-bold">Identifiants API Cryptomus</h5>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-foreground">Merchant UUID</label>
                <input
                  value={settings.merchantUuid}
                  onChange={(e) => setSettings({ ...settings, merchantUuid: e.target.value })}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-foreground">
                    Payment API Key {settings.hasPaymentApiKey && <span className="font-mono text-[10px] text-emerald-600">({settings.paymentApiKeyMask})</span>}
                  </label>
                  {settings.hasPaymentApiKey && (
                    <button
                      type="button"
                      onClick={() => void save('payment')}
                      className="text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      Effacer
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={paymentApiKey}
                  onChange={(e) => setPaymentApiKey(e.target.value)}
                  placeholder={settings.hasPaymentApiKey ? 'Laisser vide pour conserver la clé' : 'Clé API Payment Cryptomus'}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-foreground">
                    Payout API Key {settings.hasPayoutApiKey && <span className="font-mono text-[10px] text-emerald-600">({settings.payoutApiKeyMask})</span>}
                  </label>
                  {settings.hasPayoutApiKey && (
                    <button
                      type="button"
                      onClick={() => void save('payout')}
                      className="text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      Effacer
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={payoutApiKey}
                  onChange={(e) => setPayoutApiKey(e.target.value)}
                  placeholder={settings.hasPayoutApiKey ? 'Laisser vide pour conserver la clé' : 'Clé API Payout Cryptomus'}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </div>
            </div>

            {webhookUrls && (
              <div className="grid gap-3 border-t border-border pt-4 md:grid-cols-2">
                <CallbackCopyField label="Webhook Dépôt (Payin url_callback)" value={webhookUrls.payin} />
                <CallbackCopyField label="Webhook Retrait (Payout url_callback)" value={webhookUrls.payout} />
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'payin' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form onSubmit={submitPayin} className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
            <h5 className="text-sm font-bold">Générer un dépôt Crypto Cryptomus</h5>
            <div className="grid gap-3 sm:grid-cols-2">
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
                <span>Devise de référence</span>
                <select
                  value={payinCurrency}
                  onChange={(e) => setPayinCurrency(e.target.value as 'USD' | 'CDF')}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal"
                >
                  <option value="USD">USD</option>
                  <option value="CDF">CDF (converti en USD)</option>
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold sm:col-span-2">
                <span>Crypto / Réseau préféré (optionnel)</span>
                <select
                  value={payinCrypto}
                  onChange={(e) => setPayinCrypto(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-normal"
                >
                  <option value="">Choix libre sur la page Cryptomus</option>
                  {CRYPTO_NETWORK_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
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
              {submittingPayin ? <Loader2 className="h-4 w-4 animate-spin" /> : <Coins className="h-4 w-4" />}
              Créer la facture Crypto
            </button>

            {activePayin && (
              <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold">{activePayin.reference}</span>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">
                    {activePayin.status}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  Montant : <strong className="text-foreground">{formatMinor(activePayin.amountMinor, activePayin.currency)}</strong>
                </p>
                <div className="flex flex-wrap gap-2">
                  {activePayin.paymentPageUrl && (
                    <a
                      href={activePayin.paymentPageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      Ouvrir page de paiement <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void syncPayin(activePayin.reference)}
                    disabled={syncingRef === activePayin.reference}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-semibold hover:bg-muted"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncingRef === activePayin.reference ? 'animate-spin' : ''}`} />
                    Vérifier statut
                  </button>
                </div>
              </div>
            )}
          </form>

          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h5 className="text-sm font-bold">Derniers dépôts Cryptomus</h5>
              <button
                type="button"
                onClick={() => void loadSettings()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <RefreshCw className="h-3 w-3" /> Actualiser
              </button>
            </div>
            {recentPayins.length === 0 ? (
              <p className="rounded-xl bg-muted/40 p-4 text-xs text-muted-foreground">
                Aucun dépôt Cryptomus enregistré pour le moment.
              </p>
            ) : (
              <div className="space-y-2 max-h-[24rem] overflow-y-auto pr-1">
                {recentPayins.map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono font-bold truncate">{row.reference}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {formatMinor(row.amountMinor, row.currency)} · {row.operator.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {row.status === 'paid' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : row.status === 'failed' ? (
                        <XCircle className="h-4 w-4 text-red-600" />
                      ) : (
                        <button
                          type="button"
                          onClick={() => void syncPayin(row.reference)}
                          disabled={syncingRef === row.reference}
                          className="rounded-lg border border-border px-2 py-1 text-[11px] font-semibold hover:bg-muted"
                        >
                          {syncingRef === row.reference ? '…' : 'Sync'}
                        </button>
                      )}
                      {row.paymentPageUrl && row.status === 'pending' && (
                        <a
                          href={row.paymentPageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline"
                          title="Ouvrir le lien de paiement"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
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
