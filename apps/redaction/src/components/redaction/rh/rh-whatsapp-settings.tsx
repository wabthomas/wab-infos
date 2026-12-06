'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, MessageCircle, Save, ShieldCheck } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { readApiJsonResponse } from '@/lib/redaction/api-response';
import { useToast } from '@/components/ui/toast';

type WhatsAppSettings = {
  enabled: boolean;
  provider: 'meta' | 'twilio';
  source: 'database' | 'environment' | 'none';
  phoneNumberId: string;
  businessAccountId: string;
  graphVersion: string;
  tokenSet: boolean;
  templateLanguage: string;
  amountInMessages: boolean;
  updatedAt: string | null;
};

const inputClass = 'mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary';

const EMPTY: WhatsAppSettings = {
  enabled: false, provider: 'meta', source: 'none', phoneNumberId: '', businessAccountId: '',
  graphVersion: 'v23.0', tokenSet: false, templateLanguage: 'fr', amountInMessages: false, updatedAt: null,
};

const TEMPLATES = [
  'wab_rh_paiement',
  'wab_rh_rapport_disponible',
  'wab_rh_retrait_reussi',
  'wab_rh_retrait_echoue',
  'wab_rh_retrait_annule',
  'wab_rh_nouveau_message',
];

export function RhWhatsAppSettings() {
  const toast = useToast();
  const [settings, setSettings] = useState<WhatsAppSettings>(EMPTY);
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetchRedaction('/api/redaction/rh/parametres/whatsapp', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Réglages indisponibles.');
        if (active) setSettings(data.settings);
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Réglages indisponibles.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function patch(next: Partial<WhatsAppSettings>) {
    setSettings((current) => ({ ...current, ...next }));
    setNotice('');
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/parametres/whatsapp', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: settings.enabled, provider: settings.provider, phoneNumberId: settings.phoneNumberId,
          businessAccountId: settings.businessAccountId, graphVersion: settings.graphVersion,
          templateLanguage: settings.templateLanguage, amountInMessages: settings.amountInMessages,
          ...(token ? { token } : {}),
        }),
      });
      const data = await readApiJsonResponse<{ settings?: WhatsAppSettings; error?: string }>(response);
      if (!response.ok || !data.settings) throw new Error(data.error || 'Enregistrement impossible.');
      setSettings(data.settings); setToken('');
      setNotice(settings.enabled ? 'Notifications WhatsApp activées.' : 'Réglages enregistrés ; l’envoi reste désactivé.');
      toast.success('WhatsApp RH enregistré');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); }
    finally { setSaving(false); }
  }

  const meta = settings.provider === 'meta';

  return <section className="rounded-xl border border-border bg-card p-5">
    <div className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><MessageCircle className="h-5 w-5" /></span>
      <div>
        <h2 className="font-display text-lg font-bold">Notifications WhatsApp</h2>
        <p className="mt-1 text-sm text-muted-foreground">Compte WhatsApp Business de Wab-infos. Les modèles sont envoyés via l’API officielle ; les collaborateurs concernés donnent leur accord depuis leur espace RH.</p>
      </div>
    </div>

    <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-5 text-amber-900 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>Meta n’autorise que des modèles approuvés, facturés par message (environ 0,004 USD vers la RDC). Un message libre n’est possible que dans les 24 h suivant un message du collaborateur. Sans consentement, Meta peut bloquer le numéro.</span>
    </div>

    {loading ? <p className="mt-4 text-sm text-muted-foreground">Chargement…</p> : <form onSubmit={save} className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
        <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={settings.enabled} onChange={(event) => patch({ enabled: event.target.checked })} /> Activer l’envoi WhatsApp</label>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" /> Source : {settings.source === 'database' ? 'Paramètres RH' : settings.source === 'environment' ? 'Variables serveur' : 'non configuré'}</span>
        {settings.tokenSet && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> jeton enregistré</span>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">Fournisseur
          <select value={settings.provider} onChange={(event) => patch({ provider: event.target.value === 'twilio' ? 'twilio' : 'meta' })} className={inputClass}>
            <option value="meta">Meta Cloud API (direct)</option>
            <option value="twilio">Twilio WhatsApp</option>
          </select>
        </label>
        <label className="text-sm font-medium">{meta ? 'Identifiant du numéro (phone number ID)' : 'Numéro expéditeur (sans indicatif +)'}
          <input required value={settings.phoneNumberId} placeholder={meta ? '123456789012345' : '14155238886'} onChange={(event) => patch({ phoneNumberId: event.target.value })} className={inputClass} autoComplete="off" />
        </label>
        <label className="text-sm font-medium">{meta ? 'Compte WhatsApp Business (facultatif)' : 'Account SID Twilio'}
          <input value={settings.businessAccountId} placeholder={meta ? '109876543210987' : 'AC…'} onChange={(event) => patch({ businessAccountId: event.target.value })} className={inputClass} autoComplete="off" />
        </label>
        <label className="text-sm font-medium">{meta ? 'Version Graph' : 'Version de l’API'}
          <input value={meta ? settings.graphVersion : '2010-04-01'} disabled={!meta} onChange={(event) => patch({ graphVersion: event.target.value })} className={inputClass} />
        </label>
        <label className="text-sm font-medium">Jeton d’accès
          <input type="password" value={token} placeholder={settings.tokenSet ? 'Laisser vide pour conserver' : meta ? 'Jeton permanent Meta' : 'Auth token Twilio'} onChange={(event) => setToken(event.target.value)} className={inputClass} autoComplete="new-password" />
        </label>
        <label className="text-sm font-medium">Langue des modèles
          <input required value={settings.templateLanguage} onChange={(event) => patch({ templateLanguage: event.target.value })} className={inputClass} />
        </label>
      </div>

      <label className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
        <input type="checkbox" className="mt-1" checked={settings.amountInMessages} onChange={(event) => patch({ amountInMessages: event.target.checked })} />
        <span><span className="font-semibold">Autoriser les montants dans les messages WhatsApp</span><span className="mt-0.5 block text-xs text-muted-foreground">Désactivé par défaut. Chaque collaborateur peut refuser les montants depuis ses préférences ; le message renvoie alors vers son espace RH.</span></span>
      </label>

      <div className="rounded-lg border border-dashed border-border p-3">
        <p className="flex items-center gap-2 text-sm font-semibold"><MessageCircle className="h-4 w-4 text-emerald-600" /> Modèles à faire approuver par Meta</p>
        <p className="mt-1 text-xs text-muted-foreground">Catégorie « Utility », langue <span className="font-semibold">{settings.templateLanguage}</span>, aucun montant ni motif dans le corps.</p>
        <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
          {TEMPLATES.map((name) => <li key={name} className="rounded bg-muted/40 px-2 py-1 font-mono">{name}</li>)}
        </ul>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">{notice}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Enregistrer WhatsApp</button>
        <span className="text-xs text-muted-foreground">Le jeton n’est jamais renvoyé au navigateur.</span>
      </div>
    </form>}
  </section>;
}
