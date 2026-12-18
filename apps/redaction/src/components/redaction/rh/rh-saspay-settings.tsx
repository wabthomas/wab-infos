'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  KeyRound,
  Loader2,
  Save,
  ShieldCheck,
  WalletCards,
} from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { readApiJsonResponse } from '@/lib/redaction/api-response';
import { useToast } from '@/components/ui/toast';
import { formatMinorUnits } from '@/lib/redaction/rh/money';
import { CallbackCopyField, GatewayHeroHeader, GatewaySubTabs, type GatewayBadge } from './rh-gateway-ui';

type AllocationMode = 'prorata' | 'fifo';

type AllocationRow = {
  collaboratorId: string;
  fullName: string;
  cycleNeedCdfMinor: string;
  quotaCdfMinor: string;
  consumedCdfMinor: string;
  remainingCdfMinor: string;
};

type AllocationPreview = {
  allocationMode: AllocationMode;
  totalNeedCdfMinor: string;
  capCdfMinor: string | null;
  remainingGlobalCdfMinor: string | null;
  rows: AllocationRow[];
};

type SasPaySettings = {
  enabled: boolean;
  mode: 'sandbox' | 'live';
  source: 'database' | 'environment' | 'none';
  sandboxKeySet: boolean;
  sandboxWebhookSecretSet: boolean;
  liveKeySet: boolean;
  liveWebhookSecretSet: boolean;
  autoPayoutEnabled: boolean;
  allowUsdToCdf: boolean;
  usdToCdfRate: number;
  autoMaxPerWithdrawalCdf: string;
  autoMaxDailyCdf: string;
  treasuryCapCdf: string;
  allocationMode: AllocationMode;
  treasuryRemainingCdf: string | null;
  treasuryCapUpdatedAt: string | null;
  updatedAt: string | null;
};

type BalanceEntry = { country: string; currency: string; availableAmount: string; pendingAmount: string; isFrozen: boolean };
type BalanceCheck = { ok: boolean; balances: BalanceEntry[]; error?: string };
type SasPaySection = 'config' | 'allocation';

const EMPTY: SasPaySettings = {
  enabled: false,
  mode: 'sandbox',
  source: 'none',
  sandboxKeySet: false,
  sandboxWebhookSecretSet: false,
  liveKeySet: false,
  liveWebhookSecretSet: false,
  autoPayoutEnabled: false,
  allowUsdToCdf: false,
  usdToCdfRate: 2800,
  autoMaxPerWithdrawalCdf: '',
  autoMaxDailyCdf: '',
  treasuryCapCdf: '',
  allocationMode: 'prorata',
  treasuryRemainingCdf: null,
  treasuryCapUpdatedAt: null,
  updatedAt: null,
};

const inputClass = 'mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-primary';

export function RhSasPaySettings() {
  const toast = useToast();
  const [section, setSection] = useState<SasPaySection>('config');
  const [settings, setSettings] = useState<SasPaySettings>(EMPTY);
  const [rateText, setRateText] = useState('2800');
  const [sandboxSecretKey, setSandboxSecretKey] = useState('');
  const [sandboxWebhookSecret, setSandboxWebhookSecret] = useState('');
  const [liveSecretKey, setLiveSecretKey] = useState('');
  const [liveWebhookSecret, setLiveWebhookSecret] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notifying, setNotifying] = useState(false);
  const [resetCycle, setResetCycle] = useState(false);
  const [allocationPreview, setAllocationPreview] = useState<AllocationPreview | null>(null);
  const [balanceCheck, setBalanceCheck] = useState<BalanceCheck | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetchRedaction('/api/redaction/rh/parametres/saspay', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Réglages SasPay indisponibles.');
        if (!active) return;
        setSettings(data.settings);
        setAllocationPreview(data.allocationPreview ?? null);
        setRateText(String(data.settings.usdToCdfRate ?? 2800));
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Réglages SasPay indisponibles.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  function patch(next: Partial<SasPaySettings>) {
    setSettings((current) => ({ ...current, ...next }));
    setNotice('');
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/parametres/saspay', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: settings.enabled,
          mode: settings.mode,
          autoPayoutEnabled: settings.autoPayoutEnabled,
          allowUsdToCdf: settings.allowUsdToCdf,
          usdToCdfRate: rateText,
          autoMaxPerWithdrawalCdf: settings.autoMaxPerWithdrawalCdf,
          autoMaxDailyCdf: settings.autoMaxDailyCdf,
          treasuryCapCdf: settings.treasuryCapCdf,
          allocationMode: settings.allocationMode,
          resetTreasuryCycle: resetCycle,
          ...(sandboxSecretKey.trim() ? { sandboxSecretKey: sandboxSecretKey.trim() } : {}),
          ...(sandboxWebhookSecret.trim() ? { sandboxWebhookSecret: sandboxWebhookSecret.trim() } : {}),
          ...(liveSecretKey.trim() ? { liveSecretKey: liveSecretKey.trim() } : {}),
          ...(liveWebhookSecret.trim() ? { liveWebhookSecret: liveWebhookSecret.trim() } : {}),
        }),
      });
      const data = await readApiJsonResponse<{ settings?: SasPaySettings; allocationPreview?: AllocationPreview | null; error?: string }>(response);
      if (!response.ok || !data.settings) throw new Error(data.error || 'Enregistrement impossible.');
      setSettings(data.settings);
      if (data.allocationPreview !== undefined) setAllocationPreview(data.allocationPreview ?? null);
      setResetCycle(false);
      setRateText(String(data.settings.usdToCdfRate));
      setSandboxSecretKey('');
      setSandboxWebhookSecret('');
      setLiveSecretKey('');
      setLiveWebhookSecret('');
      setNotice(`Réglages SasPay enregistrés (mode ${data.settings.mode === 'live' ? 'Live' : 'Sandbox'}).`);
      toast.success('Paramètres SasPay enregistrés');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  async function checkBalances() {
    setChecking(true);
    setError('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/parametres/saspay?check=1', { cache: 'no-store' });
      const data = await readApiJsonResponse<{ balanceCheck?: BalanceCheck; error?: string }>(response);
      if (!response.ok) throw new Error(data.error || 'Vérification impossible.');
      setBalanceCheck(data.balanceCheck ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Vérification impossible.');
    } finally {
      setChecking(false);
    }
  }

  async function notifyFunds() {
    setNotifying(true);
    setError('');
    setNotice('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/parametres/saspay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'notify_funds_available' }),
      });
      const data = await readApiJsonResponse<{ ok?: boolean; notified?: number; error?: string }>(response);
      if (!response.ok) throw new Error(data.error || 'Notification impossible.');
      setNotice(`${data.notified ?? 0} collaborateur(s) ayant un solde disponible notifié(s).`);
      toast.success('Collaborateurs notifiés');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Notification impossible.');
    } finally {
      setNotifying(false);
    }
  }

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/redaction/rh/retraits/webhook/saspay`
      : 'https://app.wab-infos.com/api/redaction/rh/retraits/webhook/saspay';

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Chargement des paramètres SasPay…
      </div>
    );
  }

  const badges: GatewayBadge[] = [
    { label: settings.mode === 'live' ? 'LIVE' : 'SANDBOX', tone: settings.mode === 'live' ? 'primary' : 'neutral' },
    ...(settings.treasuryRemainingCdf !== null
      ? [{ label: `Enveloppe : ${settings.treasuryRemainingCdf} CDF`, tone: 'warning' as const }]
      : []),
  ];

  return (
    <form onSubmit={save} className="space-y-5">
      <GatewayHeroHeader
        title="SasPay — Mobile Money RDC & Enveloppes"
        subtitle="Décaissements CDF (M-Pesa, Airtel Money, Orange Money) et gestion globale de liquidité Pro-Rata / FIFO pour les retraits."
        accent="primary"
        icon={<WalletCards className="h-5 w-5" />}
        badges={badges}
        enabled={settings.enabled}
        onToggleEnabled={(next) => patch({ enabled: next })}
        onCheckBalances={() => void checkBalances()}
        checking={checking}
        checkLabel="Tester & soldes"
        saveType="submit"
        saving={saving}
        saveLabel={saving ? 'Enregistrement…' : 'Enregistrer'}
      />

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs font-medium text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {notice}
        </p>
      )}

      {balanceCheck && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          {balanceCheck.ok ? (
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                {balanceCheck.balances.length
                  ? balanceCheck.balances.map((b) => `${b.country || 'Wallet'}: ${b.availableAmount} ${b.currency}${b.isFrozen ? ' (gelé)' : ''}`).join(' · ')
                  : 'Connexion OK (aucun solde remonté)'}
              </span>
              {balanceCheck.balances.some((b) => b.country === 'CD' && Number(b.availableAmount) <= 0) &&
                balanceCheck.balances.some((b) => b.country !== 'CD' && Number(b.availableAmount) > 0) && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    Les retraits RDC débitent le wallet <strong>CD (CDF)</strong>. Transférez vos fonds vers le wallet <strong>CD</strong> depuis SasPay → Wallet → Transferts interwallet.
                  </p>
                )}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
              <AlertTriangle className="h-4 w-4" /> {balanceCheck.error}
            </span>
          )}
        </div>
      )}

      <GatewaySubTabs
        value={section}
        onChange={setSection}
        items={[
          { id: 'config', label: 'Configuration & clés' },
          {
            id: 'allocation',
            label: 'Règles auto & enveloppes',
            badge: allocationPreview?.rows.length ? String(allocationPreview.rows.length) : undefined,
          },
        ]}
      />

      {section === 'config' && (
        <div className="space-y-5">
          <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h5 className="text-sm font-bold">Environnement SasPay</h5>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => patch({ mode: 'sandbox' })}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  settings.mode === 'sandbox'
                    ? 'border-amber-500 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                    : 'border-border bg-background hover:bg-muted/40'
                }`}
              >
                <p className="text-xs font-bold">Mode Sandbox / Test</p>
                <p className="mt-0.5 text-[11px] opacity-80">
                  Utilise <code className="rounded bg-background/60 px-1">sandbox-api.saspay.me</code> · Aucun débit réel.
                </p>
              </button>
              <button
                type="button"
                onClick={() => patch({ mode: 'live' })}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  settings.mode === 'live'
                    ? 'border-emerald-600 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                    : 'border-border bg-background hover:bg-muted/40'
                }`}
              >
                <p className="text-xs font-bold">Mode Live / Production</p>
                <p className="mt-0.5 text-[11px] opacity-80">
                  Utilise <code className="rounded bg-background/60 px-1">api.saspay.me</code> · Vrais virements depuis votre wallet.
                </p>
              </button>
            </div>

            {settings.mode === 'live' && (
              <p className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Assurez-vous que l’IP sortante de votre serveur N0C est ajoutée dans la liste blanche IP de votre tableau de bord SasPay (sinon erreur 403).
                </span>
              </p>
            )}
          </section>

          <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h5 className="flex items-center gap-2 text-sm font-bold">
              <KeyRound className="h-4 w-4 text-primary" /> Clés d’API & Secrets Webhook
            </h5>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-4">
                <p className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                  <KeyRound className="h-3.5 w-3.5" /> Clés Sandbox (Test)
                </p>
                <label className="block text-xs font-medium">
                  Clé secrète Sandbox ({settings.sandboxKeySet ? 'enregistrée' : 'absente'})
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder={settings.sandboxKeySet ? 'Laisser vide pour conserver' : 'sk_test_...'}
                    value={sandboxSecretKey}
                    onChange={(event) => setSandboxSecretKey(event.target.value)}
                    className={inputClass}
                  />
                </label>
                <label className="block text-xs font-medium">
                  Secret Webhook Sandbox ({settings.sandboxWebhookSecretSet ? 'enregistré' : 'absent'})
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder={settings.sandboxWebhookSecretSet ? 'Laisser vide pour conserver' : 'whsec_...'}
                    value={sandboxWebhookSecret}
                    onChange={(event) => setSandboxWebhookSecret(event.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>

              <div className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-4">
                <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <KeyRound className="h-3.5 w-3.5" /> Clés Live (Production)
                </p>
                <label className="block text-xs font-medium">
                  Clé secrète Live ({settings.liveKeySet ? 'enregistrée' : 'absente'})
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder={settings.liveKeySet ? 'Laisser vide pour conserver' : 'sk_live_...'}
                    value={liveSecretKey}
                    onChange={(event) => setLiveSecretKey(event.target.value)}
                    className={inputClass}
                  />
                </label>
                <label className="block text-xs font-medium">
                  Secret Webhook Live ({settings.liveWebhookSecretSet ? 'enregistré' : 'absent'})
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder={settings.liveWebhookSecretSet ? 'Laisser vide pour conserver' : 'whsec_...'}
                    value={liveWebhookSecret}
                    onChange={(event) => setLiveWebhookSecret(event.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <CallbackCopyField
                label="URL Webhook SasPay (settlement.success, settlement.failed, transaction.success, transaction.failed)"
                value={webhookUrl}
              />
            </div>
          </section>
        </div>
      )}

      {section === 'allocation' && (
        <div className="space-y-5">
          <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h5 className="text-sm font-bold">Règles de paiement automatique & Conversion USD → CDF</h5>

            <label className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/20 p-3.5 text-xs">
              <input
                type="checkbox"
                checked={settings.autoPayoutEnabled}
                onChange={(event) => patch({ autoPayoutEnabled: event.target.checked })}
                className="mt-0.5"
              />
              <span>
                <strong className="block text-xs font-bold">Paiement automatique dès la demande du collaborateur</strong>
                Les retraits Mobile Money éligibles (plafonds et fonds disponibles respectés) sont crédités automatiquement via SasPay sans attente.
              </span>
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/20 p-3.5 text-xs">
                <input
                  type="checkbox"
                  checked={settings.allowUsdToCdf}
                  onChange={(event) => patch({ allowUsdToCdf: event.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  <strong className="block text-xs font-bold">Convertir les retraits USD → CDF</strong>
                  SasPay RDC verse uniquement en CDF. Sinon, les retraits USD passent en validation manuelle.
                </span>
              </label>
              <label className="block text-xs font-medium">
                Taux de conversion (1 USD = X CDF)
                <input
                  required
                  inputMode="decimal"
                  value={rateText}
                  onChange={(event) => { setRateText(event.target.value); setNotice(''); }}
                  className={inputClass}
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-medium">
                Plafond auto par retrait (CDF, vide = sans plafond)
                <input
                  inputMode="decimal"
                  placeholder="ex. 250000"
                  value={settings.autoMaxPerWithdrawalCdf}
                  onChange={(event) => patch({ autoMaxPerWithdrawalCdf: event.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block text-xs font-medium">
                Plafond auto journalier / collaborateur (CDF, vide = sans plafond)
                <input
                  inputMode="decimal"
                  placeholder="ex. 500000"
                  value={settings.autoMaxDailyCdf}
                  onChange={(event) => patch({ autoMaxDailyCdf: event.target.value })}
                  className={inputClass}
                />
              </label>
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="text-sm font-bold">Disponibilité des fonds & Retraits partiels (global RH)</h5>
                <p className="text-xs text-muted-foreground">
                  Limitez les demandes aux fonds disponibles en caisse ; le solde restant du collaborateur reste intact.
                </p>
              </div>
              {settings.treasuryRemainingCdf !== null && (
                <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                  Enveloppe restante : {settings.treasuryRemainingCdf} CDF
                </span>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => patch({ allocationMode: 'prorata' })}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  settings.allocationMode === 'prorata'
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border bg-background hover:bg-muted/40'
                }`}
              >
                <p className="text-xs font-bold">Répartition automatique au prorata (Recommandé)</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Calcule la part de chacun selon ce qui lui est dû (enveloppe × dû collaborateur ÷ total dû équipe).
                </p>
              </button>
              <button
                type="button"
                onClick={() => patch({ allocationMode: 'fifo' })}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  settings.allocationMode === 'fifo'
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border bg-background hover:bg-muted/40'
                }`}
              >
                <p className="text-xs font-bold">Caisse commune (premier arrivé)</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Les collaborateurs retirent librement dans l’enveloppe commune jusqu’à épuisement des fonds.
                </p>
              </button>
            </div>

            <label className="block text-xs font-medium">
              Enveloppe de fonds disponibles au retrait (CDF, vide = illimité selon solde personnel)
              <input
                inputMode="decimal"
                placeholder="ex. 1000000 (ou 0 pour bloquer temporairement)"
                value={settings.treasuryCapCdf}
                onChange={(event) => patch({ treasuryCapCdf: event.target.value })}
                className={inputClass}
              />
              <span className="mt-1 block text-[11px] text-muted-foreground">
                {(() => {
                  const capNum = Number(String(settings.treasuryCapCdf ?? '').replace(',', '.'));
                  const rateNum = Number(String(rateText ?? '').replace(',', '.'));
                  const usdEq = Number.isFinite(capNum) && capNum > 0 && Number.isFinite(rateNum) && rateNum > 0
                    ? `≈ ${(capNum / rateNum).toFixed(2)} USD au taux actuel · `
                    : '';
                  return `${usdEq}Modifier ce montant (ou cocher nouveau cycle) réinitialise le compteur de répartition depuis maintenant.`;
                })()}
              </span>
            </label>

            {settings.treasuryCapCdf.trim() !== '' && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={resetCycle}
                  onChange={(event) => setResetCycle(event.target.checked)}
                />
                Démarrer un nouveau cycle de répartition dès maintenant (utile lors d’un réapprovisionnement du même montant)
              </label>
            )}

            {allocationPreview && allocationPreview.rows.length > 0 && (
              <div className="rounded-xl border border-border/80 bg-muted/15 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold">
                    Aperçu de la répartition ({allocationPreview.allocationMode === 'prorata' ? 'Prorata des soldes dus' : 'Caisse commune'})
                  </span>
                  <span className="text-muted-foreground">
                    Total dû équipe : {formatMinorUnits(BigInt(allocationPreview.totalNeedCdfMinor), 'CDF')}
                  </span>
                </div>
                <div className="mt-2.5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border text-[11px] text-muted-foreground">
                      <tr>
                        <th className="py-1.5 pr-3">Collaborateur</th>
                        <th className="py-1.5 pr-3">Dû sur ce cycle</th>
                        <th className="py-1.5 pr-3">Part autorisée</th>
                        <th className="py-1.5 pr-3">Déjà retiré</th>
                        <th className="py-1.5 font-semibold text-primary">Reste retirable</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {allocationPreview.rows.map((row) => (
                        <tr key={row.collaboratorId}>
                          <td className="py-1.5 pr-3 font-medium">{row.fullName}</td>
                          <td className="py-1.5 pr-3">{formatMinorUnits(BigInt(row.cycleNeedCdfMinor), 'CDF')}</td>
                          <td className="py-1.5 pr-3">{formatMinorUnits(BigInt(row.quotaCdfMinor), 'CDF')}</td>
                          <td className="py-1.5 pr-3 text-muted-foreground">{formatMinorUnits(BigInt(row.consumedCdfMinor), 'CDF')}</td>
                          <td className="py-1.5 font-bold text-primary">{formatMinorUnits(BigInt(row.remainingCdfMinor), 'CDF')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 p-3.5">
              <div className="text-xs">
                <p className="font-semibold">Notifier les collaborateurs après réapprovisionnement</p>
                <p className="text-muted-foreground">Envoie une notification RH (push + e-mail) à ceux qui ont encore un solde disponible.</p>
              </div>
              <button
                type="button"
                disabled={notifying}
                onClick={() => void notifyFunds()}
                className="inline-flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs font-bold text-primary hover:bg-primary/15 disabled:opacity-60"
              >
                {notifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
                Notifier (fonds disponibles)
              </button>
            </div>
          </section>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-sm disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? 'Enregistrement…' : 'Enregistrer les paramètres SasPay'}
        </button>
      </div>
    </form>
  );
}
