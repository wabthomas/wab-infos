'use client';

/**
 * Page « Préférences » (révision 3, B) au style de la capture : groupes en cartes à liseré coloré,
 * interrupteurs ou valeur + chevron, bouton « Enregistrer » fixé en bas.
 * - Notifications : une catégorie par interrupteur (push + e-mail ; « Mes notifications » reste complet).
 * - Sécurité : mot de passe ; biométrie seulement si l’appareil la propose réellement (APK à venir).
 * - Apparence : thème appliqué tout de suite sur l’appareil. Langue : uniquement les langues disponibles.
 */
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useTheme } from 'next-themes';
import {
  ArrowDownUp, Bell, BellRing, CalendarDays, Check, ChevronRight, ClipboardList, Fingerprint, FileLock2, Globe, KeyRound, Languages,
  LockKeyhole, Loader2, MessageCircle, MessageSquare, Monitor, Moon, Palette, ShieldCheck, Smartphone, SunMoon, Sun, UserCheck, X,
} from 'lucide-react';
import { ProfilePushSettings } from '@/components/redaction/profile-push-settings';
import { RhFormModal } from '@/components/redaction/rh/rh-form-modal';
import { WhatsAppConsentPanel } from '@/components/redaction/rh/whatsapp-consent';
import { useToast } from '@/components/ui/toast';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { getLocalPushPermission } from '@/lib/redaction/register-editor-push';
import { useUnsavedChangesGuard } from '@/lib/redaction/rh/back-navigation';
import type { NotificationCategory, NotificationCategoryInfo } from '@/lib/redaction/rh/notification-preferences';

export type PreferenceCategory = NotificationCategoryInfo & { enabled: boolean };
export interface PreferencesData { manager: boolean; categories: PreferenceCategory[] }

const CATEGORY_ICONS: Record<NotificationCategory, typeof Bell> = {
  conges: CalendarDays, prestations: ClipboardList, paiements: ArrowDownUp, documents: FileLock2,
  presence: UserCheck, contestations: MessageSquare, chat: MessageCircle, demandes_gestion: BellRing,
};
const THEMES = [
  { value: 'light', label: 'Clair', icon: Sun },
  { value: 'dark', label: 'Sombre', icon: Moon },
  { value: 'system', label: 'Système', icon: Monitor },
] as const;
/** Seules les langues réellement disponibles dans l’application (aucune langue factice). */
const LANGUAGES = [{ value: 'fr', label: 'Français' }] as const;
const PERMISSION_LABEL = { granted: 'Activées', denied: 'Bloquées', default: 'Non activées', unsupported: 'Non disponibles' } as const;

type Panel = 'push' | 'whatsapp' | 'password' | 'theme' | 'language' | null;

/** Biométrie : uniquement si le pont natif de l’APK l’annonce (étape séparée, nouvelle version de l’APK). */
function useBiometricAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const bridge = (window as unknown as { AndroidBridge?: { biometricAvailable?: () => boolean } }).AndroidBridge;
    try { setAvailable(Boolean(bridge?.biometricAvailable?.())); } catch { setAvailable(false); }
  }, []);
  return available;
}

function Group({ id, icon: Icon, title, children }: { id?: string; icon: typeof Bell; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-20 overflow-hidden rounded-3xl border border-border border-l-4 border-l-primary bg-card shadow-sm">
      <div className="flex items-center gap-3 border-b border-border/70 px-4 py-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <h2 className="text-base font-bold">{title}</h2>
      </div>
      <ul className="divide-y divide-border/70">{children}</ul>
    </section>
  );
}

function RowText({ icon: Icon, label, text }: { icon: typeof Bell; label: string; text?: string }) {
  return <>
    <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-semibold leading-snug">{label}</span>
      {text && <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{text}</span>}
    </span>
  </>;
}

function SwitchRow({ icon, label, text, checked, onChange }: { icon: typeof Bell; label: string; text?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <li>
      <label className="flex min-h-[4.25rem] cursor-pointer items-center gap-4 px-4 py-3">
        <RowText icon={icon} label={label} text={text} />
        <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-muted-foreground/30'}`}>
          <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-[left] ${checked ? 'left-7' : 'left-1'}`} />
        </button>
      </label>
    </li>
  );
}

function ValueRow({ icon, label, value, onClick }: { icon: typeof Bell; label: string; value: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex min-h-[4.25rem] w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-muted/60 active:bg-muted">
        <RowText icon={icon} label={label} text={value} />
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
      </button>
    </li>
  );
}

function PanelFrame({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <>
    <div className="flex items-center justify-between border-b border-border px-5 py-4">
      <h3 className="font-display text-lg font-bold">{title}</h3>
      <button type="button" onClick={onClose} aria-label="Fermer" className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted"><X className="h-5 w-5" /></button>
    </div>
    <div className="min-h-0 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
  </>;
}

function ChoiceList<T extends string>({ options, value, onChange }: { options: ReadonlyArray<{ value: T; label: string; icon?: typeof Bell }>; value: T; onChange: (value: T) => void }) {
  return (
    <ul role="radiogroup" className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border">
      {options.map(({ value: option, label, icon: Icon }) => (
        <li key={option}>
          <button type="button" role="radio" aria-checked={value === option} onClick={() => onChange(option)}
            className={`flex min-h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-semibold ${value === option ? 'text-primary' : ''}`}>
            {Icon && <Icon className="h-5 w-5" aria-hidden="true" />}
            <span className="flex-1">{label}</span>
            {value === option && <Check className="h-5 w-5" aria-hidden="true" />}
          </button>
        </li>
      ))}
    </ul>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/mon-espace/parametres/mot-de-passe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, newPassword: next, confirmPassword: confirm }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Modification impossible.');
      toast.success('Mot de passe modifié', 'Utilisez-le à la prochaine connexion.');
      onDone();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Modification impossible.'); }
    finally { setBusy(false); }
  }

  const input = 'mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2.5';
  return (
    <form onSubmit={submit} className="grid gap-3">
      <p className="text-sm text-muted-foreground">8 caractères minimum. Le nouveau mot de passe s’applique à votre compte Wab-infos.</p>
      <label className="text-sm font-medium">Mot de passe actuel<input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className={input} /></label>
      <label className="text-sm font-medium">Nouveau mot de passe<input type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} className={input} /></label>
      <label className="text-sm font-medium">Confirmer<input type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} /></label>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      <button type="submit" disabled={busy} className="mt-1 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy ? 'Modification…' : 'Modifier le mot de passe'}</button>
    </form>
  );
}

export function MySettings({ initial }: { /** Données connues (aperçu) : pas de chargement réseau. */ initial?: PreferencesData } = {}) {
  const toast = useToast();
  const { theme, setTheme } = useTheme();
  const biometric = useBiometricAvailable();
  const [data, setData] = useState<PreferencesData | null>(initial ?? null);
  const [values, setValues] = useState<Record<string, boolean>>(() => Object.fromEntries((initial?.categories ?? []).map((item) => [item.key, item.enabled])));
  const [saved, setSaved] = useState<Record<string, boolean>>(values);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [mounted, setMounted] = useState(false);
  const [permission, setPermission] = useState<keyof typeof PERMISSION_LABEL | null>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => { void getLocalPushPermission().then(setPermission).catch(() => setPermission('unsupported')); }, [panel]);
  useEffect(() => {
    if (initial) return;
    let active = true;
    fetchRedaction('/api/redaction/rh/mon-espace/preferences', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Préférences indisponibles.');
        if (!active) return;
        const next = Object.fromEntries((body.categories as PreferenceCategory[]).map((item) => [item.key, item.enabled]));
        setData(body); setValues(next); setSaved(next);
      })
      .catch((error) => { if (active) setLoadError(error instanceof Error ? error.message : 'Préférences indisponibles.'); });
    return () => { active = false; };
  }, [initial]);

  const changes = useMemo(() => Object.fromEntries(Object.entries(values).filter(([key, value]) => saved[key] !== value)), [values, saved]);
  const dirty = Object.keys(changes).length > 0;
  useUnsavedChangesGuard(dirty);

  async function save() {
    if (!dirty) return;
    setSaving(true);
    try {
      if (!initial) {
        const response = await fetchRedaction('/api/redaction/rh/mon-espace/preferences', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ preferences: changes }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || 'Enregistrement impossible.');
      }
      setSaved(values);
      toast.success('Préférences enregistrées');
    } catch (error) {
      toast.error('Enregistrement impossible', error instanceof Error ? error.message : undefined);
    } finally { setSaving(false); }
  }

  const themeLabel = THEMES.find((item) => item.value === (theme ?? 'system'))?.label ?? 'Système';

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-24">
      <Group id="notifications" icon={Bell} title="Notifications">
        <ValueRow icon={Smartphone} label="Notifications sur cet appareil" value={permission ? PERMISSION_LABEL[permission] : 'Vérification…'} onClick={() => setPanel('push')} />
        <ValueRow icon={MessageCircle} label="Notifications WhatsApp" value="Activées par défaut · réglages" onClick={() => setPanel('whatsapp')} />
        {data ? data.categories.map((item) => (
          <SwitchRow key={item.key} icon={CATEGORY_ICONS[item.key]} label={item.label} text={item.text}
            checked={values[item.key] ?? true} onChange={(value) => setValues((current) => ({ ...current, [item.key]: value }))} />
        )) : <li className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground">
          {loadError ? <span role="alert" className="text-red-700 dark:text-red-300">{loadError}</span> : <><Loader2 className="h-4 w-4 animate-spin" /> Chargement des réglages…</>}
        </li>}
        <li className="px-4 py-3 text-xs text-muted-foreground">Une catégorie coupée n’envoie plus d’alerte ni d’e-mail ; l’événement reste toujours visible dans « Mes notifications ».</li>
      </Group>

      <Group icon={ShieldCheck} title="Sécurité">
        <ValueRow icon={KeyRound} label="Changer le mot de passe" value="8 caractères minimum" onClick={() => setPanel('password')} />
        {biometric && <>
          <SwitchRow icon={Fingerprint} label="Connexion biométrique" text="Empreinte / Face ID au lieu du mot de passe" checked={false} onChange={() => undefined} />
          <SwitchRow icon={LockKeyhole} label="Protéger paiements et documents" text="Empreinte / Face ID pour ouvrir rémunérations, retraits, reçus et documents" checked={false} onChange={() => undefined} />
        </>}
      </Group>

      <Group icon={Palette} title="Apparence">
        <ValueRow icon={SunMoon} label="Thème" value={mounted ? themeLabel : '…'} onClick={() => setPanel('theme')} />
      </Group>

      <Group icon={Languages} title="Langue">
        <ValueRow icon={Globe} label="Langue" value={LANGUAGES[0].label} onClick={() => setPanel('language')} />
      </Group>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-background/90 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
        <button type="button" onClick={() => void save()} disabled={!dirty || saving}
          className="mx-auto flex w-full max-w-2xl items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-[15px] font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-opacity disabled:opacity-45">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>

      <RhFormModal open={panel !== null} onClose={() => setPanel(null)}>
        {panel === 'push' && <PanelFrame title="Notifications sur cet appareil" onClose={() => setPanel(null)}><ProfilePushSettings /></PanelFrame>}
        {panel === 'whatsapp' && <PanelFrame title="Notifications WhatsApp" onClose={() => setPanel(null)}><WhatsAppConsentPanel onClose={() => setPanel(null)} /></PanelFrame>}
        {panel === 'password' && <PanelFrame title="Changer le mot de passe" onClose={() => setPanel(null)}><PasswordForm onDone={() => setPanel(null)} /></PanelFrame>}
        {panel === 'theme' && <PanelFrame title="Thème" onClose={() => setPanel(null)}>
          <ChoiceList options={THEMES} value={(theme ?? 'system') as typeof THEMES[number]['value']} onChange={(value) => setTheme(value)} />
          <p className="mt-3 text-xs text-muted-foreground">Appliqué tout de suite sur cet appareil.</p>
        </PanelFrame>}
        {panel === 'language' && <PanelFrame title="Langue" onClose={() => setPanel(null)}>
          <ChoiceList options={LANGUAGES} value="fr" onChange={() => setPanel(null)} />
          <p className="mt-3 text-xs text-muted-foreground">Le français est la seule langue disponible pour le moment.</p>
        </PanelFrame>}
      </RhFormModal>
    </div>
  );
}
