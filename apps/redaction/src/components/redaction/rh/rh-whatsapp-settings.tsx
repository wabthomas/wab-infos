'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, ExternalLink, KeyRound, Loader2, RefreshCw, Save, Send, ShieldCheck, XCircle } from 'lucide-react';
import { FlaticonWhatsAppIcon } from '@/components/ui/flaticon-social';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { readApiJsonResponse } from '@/lib/redaction/api-response';
import { useToast } from '@/components/ui/toast';
import { WHATSAPP_AUTH_TEMPLATE, WHATSAPP_TEMPLATES } from '@/lib/redaction/rh/whatsapp';

type WhatsAppSettings = {
  enabled: boolean;
  source: 'database' | 'environment' | 'none';
  phoneNumberId: string;
  businessAccountId: string;
  graphVersion: string;
  tokenSet: boolean;
  templateLanguage: string;
  amountInMessages: boolean;
  updatedAt: string | null;
};

type AccountCheck = { ok: boolean; displayPhone: string | null; verifiedName: string | null; qualityRating: string | null; error?: string };
type TemplateStatus = { name: string; language: string; status: string; category: string | null };

const inputClass = 'mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary';

const EMPTY: WhatsAppSettings = {
  enabled: false, source: 'none', phoneNumberId: '', businessAccountId: '',
  graphVersion: 'v23.0', tokenSet: false, templateLanguage: 'fr', amountInMessages: false, updatedAt: null,
};

const STATUS_LABEL: Record<string, string> = {
  APPROVED: 'approuvé',
  PENDING: 'en attente',
  REJECTED: 'refusé',
  PAUSED: 'en pause',
  DISABLED: 'désactivé',
  IN_APPEAL: 'en appel',
  PENDING_DELETION: 'suppression en cours',
};

function statusTone(status: string | undefined): string {
  if (status === 'APPROVED') return 'text-emerald-700 dark:text-emerald-300';
  if (status === 'REJECTED' || status === 'DISABLED') return 'text-red-700 dark:text-red-300';
  return 'text-amber-700 dark:text-amber-300';
}

export function RhWhatsAppSettings() {
  const toast = useToast();
  const [settings, setSettings] = useState<WhatsAppSettings>(EMPTY);
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [account, setAccount] = useState<AccountCheck | null>(null);
  const [templates, setTemplates] = useState<TemplateStatus[] | null>(null);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [testTo, setTestTo] = useState('');
  const [testTemplate, setTestTemplate] = useState(WHATSAPP_TEMPLATES[0]?.key ?? '');
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState('');
  const [testError, setTestError] = useState('');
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
          enabled: settings.enabled, phoneNumberId: settings.phoneNumberId,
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

  async function check() {
    setChecking(true); setError('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/parametres/whatsapp?check=1', { cache: 'no-store' });
      const data = await readApiJsonResponse<{ account?: AccountCheck; templates?: TemplateStatus[]; templatesError?: string | null; error?: string }>(response);
      if (!response.ok) throw new Error(data.error || 'Vérification impossible.');
      setAccount(data.account ?? null);
      setTemplates(data.templates ?? []);
      setTemplatesError(data.templatesError ?? null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Vérification impossible.'); }
    finally { setChecking(false); }
  }

  async function test() {
    setTesting(true); setTestError(''); setTestNotice('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/parametres/whatsapp/test', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testTo, template: testTemplate }),
      });
      const data = await readApiJsonResponse<{ error?: string; template?: string }>(response);
      if (!response.ok) throw new Error(data.error || 'Envoi de test refusé.');
      setTestNotice(`Message de test remis à Meta pour ${testTo} avec ${data.template}. Vérifiez le téléphone.`);
      toast.success('Test WhatsApp envoyé');
    } catch (cause) { setTestError(cause instanceof Error ? cause.message : 'Envoi de test impossible.'); }
    finally { setTesting(false); }
  }

  function statusFor(key: string): string | undefined {
    return templates?.find((item) => item.name === key)?.status;
  }

  const approved = templates?.filter((item) => item.status === 'APPROVED').length ?? 0;

  return <section className="rounded-xl border border-border bg-card p-5">
    <div className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><FlaticonWhatsAppIcon className="text-lg" /></span>
      <div>
        <h2 className="font-display text-lg font-bold">Notifications WhatsApp</h2>
        <p className="mt-1 text-sm text-muted-foreground">Compte WhatsApp Business de Wab-infos. Les collaborateurs concernés donnent leur accord depuis leur espace RH.</p>
      </div>
    </div>

    <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-5 text-amber-900 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>Meta n’autorise que des modèles approuvés, facturés par message (environ 0,004 USD vers la RDC). Un message libre n’est possible que dans les 24 h suivant un message du collaborateur. Sans consentement, Meta peut bloquer le numéro.</span>
    </div>

    {loading ? <p className="mt-4 text-sm text-muted-foreground">Chargement…</p> : <form onSubmit={save} className="mt-4 space-y-4">
      <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs leading-5">
        <p className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4 text-primary" /> Où trouver chaque valeur</p>
        <ul className="mt-1 space-y-1">
          <li><a className="font-semibold text-primary hover:underline" href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">Tableau de bord de l’application <ExternalLink className="inline h-3 w-3" /></a> → WhatsApp → API Setup : jeton temporaire (~24 h, commence par <span className="font-mono">EAA</span>), identifiant du numéro et WABA ID.</li>
          <li><a className="font-semibold text-primary hover:underline" href="https://business.facebook.com/latest/settings/system_users" target="_blank" rel="noreferrer">Utilisateurs système <ExternalLink className="inline h-3 w-3" /></a> : jeton permanent. Assigner « Full control » sur l’application et le compte WhatsApp, permissions <span className="font-mono">business_management</span>, <span className="font-mono">whatsapp_business_messaging</span>, <span className="font-mono">whatsapp_business_management</span>, expiration « Jamais ».</li>
          <li><a className="font-semibold text-primary hover:underline" href="https://business.facebook.com/latest/settings/whatsapp_accounts" target="_blank" rel="noreferrer">Comptes WhatsApp Business <ExternalLink className="inline h-3 w-3" /></a> : le WABA ID, si l’écran API Setup ne l’affiche pas.</li>
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
        <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={settings.enabled} onChange={(event) => patch({ enabled: event.target.checked })} /> Activer l’envoi WhatsApp</label>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" /> Source : {settings.source === 'database' ? 'Paramètres RH' : settings.source === 'environment' ? 'Variables serveur' : 'non configuré'}</span>
        {settings.tokenSet && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> jeton enregistré</span>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">Identifiant du numéro (phone number ID)
          <input required value={settings.phoneNumberId} placeholder="123456789012345" onChange={(event) => patch({ phoneNumberId: event.target.value })} className={inputClass} autoComplete="off" />
        </label>
        <label className="text-sm font-medium">Compte WhatsApp Business (WABA)
          <input value={settings.businessAccountId} placeholder="109876543210987" onChange={(event) => patch({ businessAccountId: event.target.value })} className={inputClass} autoComplete="off" />
        </label>
        <label className="text-sm font-medium">Version Graph
          <input value={settings.graphVersion} onChange={(event) => patch({ graphVersion: event.target.value })} className={inputClass} />
        </label>
        <label className="text-sm font-medium">Jeton d’accès permanent
          <input type="password" value={token} placeholder={settings.tokenSet ? 'Laisser vide pour conserver' : 'Jeton Meta'} onChange={(event) => setToken(event.target.value)} className={inputClass} autoComplete="new-password" />
        </label>
        <label className="text-sm font-medium">Langue des modèles
          <input required value={settings.templateLanguage} onChange={(event) => patch({ templateLanguage: event.target.value })} className={inputClass} />
        </label>
      </div>

      <label className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
        <input type="checkbox" className="mt-1" checked={settings.amountInMessages} onChange={(event) => patch({ amountInMessages: event.target.checked })} />
        <span><span className="font-semibold">Autoriser les montants dans les messages WhatsApp</span><span className="mt-0.5 block text-xs text-muted-foreground">Désactivé par défaut. Chaque collaborateur peut refuser les montants depuis ses préférences ; le message renvoie alors vers son espace RH.</span></span>
      </label>

      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">{notice}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Enregistrer WhatsApp</button>
        <span className="text-xs text-muted-foreground">Le jeton n’est jamais renvoyé au navigateur.</span>
      </div>
    </form>}

    <div className="mt-5 rounded-lg border border-dashed border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold"><CircleDashed className="h-4 w-4 text-emerald-600" /> Modèles à faire approuver par Meta</p>
        <button type="button" onClick={() => void check()} disabled={checking || !settings.tokenSet} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-semibold disabled:opacity-50">{checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Vérifier chez Meta</button>
      </div>

      {account && <p className={`mt-2 flex items-start gap-1.5 text-xs ${account.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
        {account.ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
        <span>{account.ok
          ? `Compte joignable : ${account.displayPhone ?? 'numéro inconnu'}${account.verifiedName ? ` — ${account.verifiedName}` : ''}${account.qualityRating ? ` · qualité ${account.qualityRating}` : ''}. ${approved} modèle(s) approuvé(s) sur ${templates?.length ?? 0}.`
          : account.error}</span>
      </p>}
      {templatesError && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{templatesError}</p>}

      <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
        {[...WHATSAPP_TEMPLATES, { key: WHATSAPP_AUTH_TEMPLATE.key, label: WHATSAPP_AUTH_TEMPLATE.label }].map((template) => {
          const status = statusFor(template.key);
          return <li key={template.key} className="flex items-center justify-between gap-2 rounded bg-muted/40 px-2 py-1">
            <span className="font-mono">{template.key}</span>
            {status ? <span className={`shrink-0 font-semibold ${statusTone(status)}`}>{STATUS_LABEL[status] ?? status.toLowerCase()}</span> : <span className="shrink-0 text-muted-foreground">{templates ? 'introuvable' : '—'}</span>}
          </li>;
        })}
      </ul>
      <p className="mt-2 rounded bg-muted/40 px-2.5 py-2 text-[11px] leading-5 text-muted-foreground">
        Modèle OTP de connexion (<span className="font-mono font-semibold text-foreground">{WHATSAPP_AUTH_TEMPLATE.key}</span>, langue <span className="font-semibold">{settings.templateLanguage}</span>, catégorie <span className="font-semibold">UTILITY</span> ou <span className="font-semibold">AUTHENTICATION</span>, 1 variable <span className="font-mono">{'{{1}}'}</span> = code à 6 chiffres) : <span className="italic">{WHATSAPP_AUTH_TEMPLATE.body}</span>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">Langue <span className="font-semibold">{settings.templateLanguage}</span>, catégorie Utility, aucun motif ni coordonnée dans le corps. La vérification lit l’état réel chez Meta ; elle ne crée pas les modèles.</p>
    </div>

    <div className="mt-4 rounded-lg border border-border p-3">
      <p className="flex items-center gap-2 text-sm font-semibold"><Send className="h-4 w-4 text-primary" /> Envoyer un test</p>
      <p className="mt-1 text-xs text-muted-foreground">Enregistrez les réglages avant de tester.</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <input type="tel" value={testTo} placeholder="+243 81 234 5678" onChange={(event) => setTestTo(event.target.value)} className="min-h-10 rounded-lg border border-border bg-background px-3 py-2 text-sm" autoComplete="tel" />
        <select value={testTemplate} onChange={(event) => setTestTemplate(event.target.value)} className={inputClass.replace('mt-1 block w-full', 'block w-full')}>
          {[...WHATSAPP_TEMPLATES, { key: WHATSAPP_AUTH_TEMPLATE.key }].map((template) => <option key={template.key} value={template.key}>{template.key}</option>)}
        </select>
      </div>
      <button type="button" onClick={() => void test()} disabled={testing || !testTo.trim() || !settings.tokenSet} className="mt-2 inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50">{testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Envoyer le test</button>
      {testError && <p role="alert" className="mt-2 rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{testError}</p>}
      {testNotice && <p role="status" className="mt-2 rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">{testNotice}</p>}
    </div>
  </section>;
}
