'use client';
import { useRhNotice } from './use-rh-notice';
import { useEffect, useState, type FormEvent } from 'react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import type { RhFeatureKey } from '@/lib/redaction/rh/flags';
import {
  DEFAULT_CHAT_MAX_CHARS,
  DEFAULT_DISPUTE_MAX_CHARS,
  MAX_MESSAGE_MAX_CHARS,
  MIN_MESSAGE_MAX_CHARS,
  parseMessageCharLimit,
} from '@/lib/redaction/rh/message-limits-config';

const order: RhFeatureKey[] = [
  'rhEnabled',
  'financeEnabled',
  'withdrawalsEnabled',
  'documentsEnabled',
  'contractsEnabled',
  'disputesEnabled',
  'notificationsEnabled',
  'rolesEnabled',
  'serviceCardsEnabled',
  'chatEnabled',
  'cvEnabled',
  'paymentSheetsVisible',
  'rhScreenshotsAllowed',
];

const descriptions: Record<RhFeatureKey, string> = {
  rhEnabled: 'Active ou suspend l’espace RH des collaborateurs et les opérations RH ordinaires. La page Paramètres reste disponible aux super-administrateurs.',
  financeEnabled: 'Affiche et autorise les rémunérations.',
  withdrawalsEnabled: 'Active les retraits, demandes et paiements (nécessite Rémunérations).',
  documentsEnabled: 'Active les dépôts et consultations de documents RH.',
  contractsEnabled: 'Active les brouillons, propositions et accords visuels de contrats CDD/CDI. Migration et revue juridique requises avant activation.',
  disputesEnabled: 'Active les contestations et leur traitement.',
  notificationsEnabled: 'Active la boîte de notifications RH et ses push.',
  rolesEnabled: 'Autorise les rôles RH délégués déjà attribués.',
  serviceCardsEnabled: 'Active les cartes de service collaborateur.',
  chatEnabled: 'Active le chat de groupe et les conversations privées.',
  cvEnabled: 'Active le module CV des collaborateurs : CV administratifs validés par la RH, CV libres, signature et vérification QR. Le CV reste sans effet sur la paie, les contrats ou les évaluations.',
  paymentSheetsVisible: 'Affiche la fiche PDF à classer des paiements chez le collaborateur. Le téléchargement est aussi bloqué côté API si masqué ; les fiches admin restent disponibles.',
  rhScreenshotsAllowed: 'Activé : captures autorisées. Désactivé : Android bloque captures et enregistrements d’écran sur les pages RH de la nouvelle APK Rédaction. Un navigateur ou appareil externe ne peut pas être bloqué.',
};

const LIMIT_PRESETS = [5000, 10000, 20000, 50000];

export function FeatureSettings() {
  const [settings, setSettings] = useState<Record<RhFeatureKey, boolean> | null>(null);
  const [labels, setLabels] = useState<Record<RhFeatureKey, string>>({} as Record<RhFeatureKey, string>);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<RhFeatureKey | null>(null);
  const [error, setError] = useRhNotice('error');
  const [notice, setNotice] = useRhNotice('success');

  const [disputeMaxChars, setDisputeMaxChars] = useState(String(DEFAULT_DISPUTE_MAX_CHARS));
  const [chatMaxChars, setChatMaxChars] = useState(String(DEFAULT_CHAT_MAX_CHARS));
  const [limitsLoading, setLimitsLoading] = useState(true);
  const [limitsSaving, setLimitsSaving] = useState(false);
  const [limitsError, setLimitsError] = useRhNotice('error');
  const [limitsNotice, setLimitsNotice] = useRhNotice('success');

  useEffect(() => {
    fetchRedaction('/api/redaction/rh/parametres', { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setSettings(d.settings);
        setLabels(d.labels);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Paramètres indisponibles.'))
      .finally(() => setLoading(false));

    fetchRedaction('/api/redaction/rh/organisation', { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        const org = (d.settings ?? {}) as Record<string, unknown>;
        setDisputeMaxChars(String(parseMessageCharLimit(org.disputeMaxChars, DEFAULT_DISPUTE_MAX_CHARS)));
        setChatMaxChars(String(parseMessageCharLimit(org.chatMaxChars, DEFAULT_CHAT_MAX_CHARS)));
      })
      .catch(() => undefined)
      .finally(() => setLimitsLoading(false));
  }, []);

  async function toggle(key: RhFeatureKey) {
    if (!settings) return;
    const value = !settings[key];
    setBusy(key);
    setError('');
    setNotice('');
    try {
      const r = await fetchRedaction('/api/redaction/rh/parametres', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: { [key]: value } }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setSettings(d.settings);
      setNotice(`${labels[key]} ${value ? 'activé' : 'désactivé'}.`);
      if (key === 'rhScreenshotsAllowed') window.dispatchEvent(new Event('rh-screenshot-policy-changed'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Modification impossible.');
    } finally {
      setBusy(null);
    }
  }

  async function saveLimits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const disputeLimit = Number.parseInt(disputeMaxChars.trim(), 10);
    const chatLimit = Number.parseInt(chatMaxChars.trim(), 10);
    if (
      !Number.isFinite(disputeLimit) ||
      disputeLimit < MIN_MESSAGE_MAX_CHARS ||
      disputeLimit > MAX_MESSAGE_MAX_CHARS ||
      !Number.isFinite(chatLimit) ||
      chatLimit < MIN_MESSAGE_MAX_CHARS ||
      chatLimit > MAX_MESSAGE_MAX_CHARS
    ) {
      setLimitsError(`Chaque limite doit être comprise entre ${MIN_MESSAGE_MAX_CHARS} et ${MAX_MESSAGE_MAX_CHARS.toLocaleString('fr-FR')} caractères.`);
      return;
    }
    setLimitsSaving(true);
    setLimitsError('');
    setLimitsNotice('');
    try {
      const r = await fetchRedaction('/api/redaction/rh/organisation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings: {
            disputeMaxChars: String(disputeLimit),
            chatMaxChars: String(chatLimit),
          },
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Enregistrement impossible.');
      setDisputeMaxChars(String(disputeLimit));
      setChatMaxChars(String(chatLimit));
      setLimitsNotice(`Limites enregistrées : Contestations ${disputeLimit.toLocaleString('fr-FR')} car., Chat RH ${chatLimit.toLocaleString('fr-FR')} car.`);
    } catch (e) {
      setLimitsError(e instanceof Error ? e.message : 'Enregistrement impossible.');
    } finally {
      setLimitsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div>
          <h2 className="font-display text-lg font-bold">Fonctionnalités RH</h2>
          <p className="mt-1 text-sm text-muted-foreground">Activez ou suspendez les modules de l’espace RH.</p>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="text-sm text-primary">{notice}</p>}
        {loading ? (
          <p className="text-sm">Chargement…</p>
        ) : (
          settings && (
            <div className="divide-y divide-border">
              {order.map((key) => (
                <label key={key} className="flex cursor-pointer items-start gap-3 py-3">
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    disabled={busy !== null || (key === 'withdrawalsEnabled' && !settings.financeEnabled)}
                    onChange={() => void toggle(key)}
                    className="mt-1 h-4 w-4 accent-primary"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{labels[key]}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{descriptions[key]}</span>
                    {key === 'withdrawalsEnabled' && !settings.financeEnabled && (
                      <span className="text-xs text-amber-700">Activez d’abord Rémunérations.</span>
                    )}
                  </span>
                  <span
                    className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                      settings[key] ? 'bg-emerald-500/10 text-emerald-700' : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {settings[key] ? 'Actif' : 'Inactif'}
                  </span>
                </label>
              ))}
            </div>
          )
        )}
        <p className="rounded-lg bg-amber-500/10 p-3 text-xs leading-5 text-amber-900 dark:text-amber-200">
          Les captures d’écran sont contrôlées uniquement dans l’APK Rédaction mise à jour. Le Web, un navigateur externe, un appareil photo et les PDF exportés ne peuvent pas être protégés par ce réglage. Les autres options masquent leurs modules sans effacer leurs données.
        </p>
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div>
          <h2 className="font-display text-lg font-bold">Limites de caractères (Messages)</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Définissez la longueur maximale autorisée dans les Contestations et le Chat RH (5 000 par défaut, ajustable au-delà jusqu’à {MAX_MESSAGE_MAX_CHARS.toLocaleString('fr-FR')} caractères).
          </p>
        </div>
        {limitsError && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700">{limitsError}</p>}
        {limitsNotice && <p role="status" className="text-sm text-primary">{limitsNotice}</p>}
        {limitsLoading ? (
          <p className="text-sm">Chargement…</p>
        ) : (
          <form onSubmit={(event) => void saveLimits(event)} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3.5">
              <label htmlFor="rh-dispute-max-chars" className="block text-sm font-semibold">
                Contestations (caractères max.)
              </label>
              <input
                id="rh-dispute-max-chars"
                type="number"
                min={MIN_MESSAGE_MAX_CHARS}
                max={MAX_MESSAGE_MAX_CHARS}
                step={100}
                value={disputeMaxChars}
                onChange={(e) => { setDisputeMaxChars(e.target.value); setLimitsNotice(''); }}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5">
                {LIMIT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => { setDisputeMaxChars(String(preset)); setLimitsNotice(''); }}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      Number(disputeMaxChars) === preset
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {preset.toLocaleString('fr-FR')}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3.5">
              <label htmlFor="rh-chat-max-chars" className="block text-sm font-semibold">
                Chat RH (caractères max.)
              </label>
              <input
                id="rh-chat-max-chars"
                type="number"
                min={MIN_MESSAGE_MAX_CHARS}
                max={MAX_MESSAGE_MAX_CHARS}
                step={100}
                value={chatMaxChars}
                onChange={(e) => { setChatMaxChars(e.target.value); setLimitsNotice(''); }}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5">
                {LIMIT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => { setChatMaxChars(String(preset)); setLimitsNotice(''); }}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      Number(chatMaxChars) === preset
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {preset.toLocaleString('fr-FR')}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
              <p className="text-xs text-muted-foreground">
                Plage acceptée : {MIN_MESSAGE_MAX_CHARS} à {MAX_MESSAGE_MAX_CHARS.toLocaleString('fr-FR')} caractères. Applicable immédiatement à la rédaction et à l’API.
              </p>
              <button
                type="submit"
                disabled={limitsSaving}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
              >
                {limitsSaving ? 'Enregistrement…' : 'Enregistrer les limites'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
