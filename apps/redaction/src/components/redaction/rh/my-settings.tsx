'use client';

/**
 * Page « Préférences » / Paramètres :
 * - Carte Profil en tête : photo cliquable avec recadrage, ID client copiable, type de compte, membre depuis l'année.
 * - Notifications, Sécurité (PIN, mot de passe, 2FA, Passkeys, Biométrie), Système (fuseau horaire, purge cache),
 *   Apparence et Langue.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTheme } from 'next-themes';
import {
  ArrowDownUp,
  Bell,
  BellRing,
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  ClipboardList,
  Clock,
  Copy,
  DatabaseZap,
  FileLock2,
  Fingerprint,
  Globe,
  KeyRound,
  Languages,
  Loader2,
  LockKeyhole,
  MessageCircle,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  ScanFace,
  ShieldCheck,
  Smartphone,
  Sun,
  SunMoon,
  UserCheck,
  X,
} from 'lucide-react';
import { ProfilePushSettings } from '@/components/redaction/profile-push-settings';
import { ProfilePhotoCropper } from '@/components/redaction/rh/profile-photo-cropper';
import { RhFormModal } from '@/components/redaction/rh/rh-form-modal';
import { WhatsAppConsentPanel } from '@/components/redaction/rh/whatsapp-consent';
import { useToast } from '@/components/ui/toast';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { getLocalPushPermission } from '@/lib/redaction/register-editor-push';
import { useUnsavedChangesGuard } from '@/lib/redaction/rh/back-navigation';
import { invalidateMyRhPhoto, useMyRhPhoto } from '@/lib/redaction/rh/my-photo-client';
import type { NotificationCategory, NotificationCategoryInfo } from '@/lib/redaction/rh/notification-preferences';
import type { UserSecuritySummary } from '@/lib/redaction/rh/user-security-db';

export type PreferenceCategory = NotificationCategoryInfo & { enabled: boolean };
export interface PreferencesData {
  manager: boolean;
  categories: PreferenceCategory[];
}

export interface MySettingsProfile {
  fullName: string;
  email: string;
  clientId: string;
  accountType: string;
  memberSinceYear: string;
  hasPhoto: boolean;
  canEditPhoto: boolean;
}

const CATEGORY_ICONS: Record<NotificationCategory, typeof Bell> = {
  conges: CalendarDays,
  prestations: ClipboardList,
  paiements: ArrowDownUp,
  documents: FileLock2,
  presence: UserCheck,
  contestations: MessageSquare,
  chat: MessageCircle,
  demandes_gestion: BellRing,
};
const THEMES = [
  { value: 'light', label: 'Clair', icon: Sun },
  { value: 'dark', label: 'Sombre', icon: Moon },
  { value: 'system', label: 'Système', icon: Monitor },
] as const;
/** Seules les langues réellement disponibles dans l’application (aucune langue factice). */
const LANGUAGES = [{ value: 'fr', label: 'Français' }] as const;
const PERMISSION_LABEL = {
  granted: 'Activées',
  denied: 'Bloquées',
  default: 'Non activées',
  unsupported: 'Non disponibles',
} as const;

type Panel = 'push' | 'whatsapp' | 'theme' | 'language' | null;

/** Biométrie : pont natif APK (les options complètes Empreinte & Face ID ont leur propre page). */
function useBiometricAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const bridge = (window as unknown as { AndroidBridge?: { biometricAvailable?: () => boolean } }).AndroidBridge;
    try {
      setAvailable(Boolean(bridge?.biometricAvailable?.()));
    } catch {
      setAvailable(false);
    }
  }, []);
  return available;
}

function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'W'
  );
}

function Group({
  id,
  icon: Icon,
  title,
  children,
}: {
  id?: string;
  icon: typeof Bell;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-label={title}
      className="scroll-mt-20 overflow-hidden rounded-3xl border border-border border-l-4 border-l-primary bg-card shadow-sm"
    >
      <div className="flex items-center gap-3 border-b border-border/70 px-4 py-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <h2 className="text-base font-bold">{title}</h2>
      </div>
      <ul className="divide-y divide-border/70">{children}</ul>
    </section>
  );
}

function RowText({ icon: Icon, label, text }: { icon: typeof Bell; label: string; text?: string }) {
  return (
    <>
      <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-snug">{label}</span>
        {text && <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{text}</span>}
      </span>
    </>
  );
}

function SwitchRow({
  icon,
  label,
  text,
  checked,
  onChange,
}: {
  icon: typeof Bell;
  label: string;
  text?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <li>
      <label className="flex min-h-[4.25rem] cursor-pointer items-center gap-4 px-4 py-3">
        <RowText icon={icon} label={label} text={text} />
        <button
          type="button"
          role="switch" aria-checked={checked}
          aria-label={label}
          onClick={() => onChange(!checked)}
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-muted-foreground/30'}`}
        >
          <span
            className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-[left] ${checked ? 'left-7' : 'left-1'}`}
          />
        </button>
      </label>
    </li>
  );
}

function ValueRow({
  icon,
  label,
  value,
  onClick,
}: {
  icon: typeof Bell;
  label: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-[4.25rem] w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-muted/60 active:bg-muted"
      >
        <RowText icon={icon} label={label} text={value} />
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
      </button>
    </li>
  );
}

function LinkRow({
  href,
  icon,
  label,
  value,
}: {
  href: string;
  icon: typeof Bell;
  label: string;
  value: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-[4.25rem] w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-muted/60 active:bg-muted"
      >
        <RowText icon={icon} label={label} text={value} />
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
      </Link>
    </li>
  );
}

function PanelFrame({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <>
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <h3 className="font-display text-lg font-bold">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
    </>
  );
}

function ChoiceList<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<{ value: T; label: string; icon?: typeof Bell }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ul role="radiogroup" className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border">
      {options.map(({ value: option, label, icon: Icon }) => (
        <li key={option}>
          <button
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(option)}
            className={`flex min-h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-semibold ${value === option ? 'text-primary' : ''}`}
          >
            {Icon && <Icon className="h-5 w-5" aria-hidden="true" />}
            <span className="flex-1">{label}</span>
            {value === option && <Check className="h-5 w-5" aria-hidden="true" />}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function MySettings({
  initial,
  profile,
  security,
}: {
  /** Données connues (aperçu) : pas de chargement réseau. */
  initial?: PreferencesData;
  profile?: MySettingsProfile;
  security?: UserSecuritySummary;
} = {}) {
  const toast = useToast();
  const { theme, setTheme } = useTheme();
  const biometric = useBiometricAvailable();
  const loadedPhoto = useMyRhPhoto(Boolean(profile?.hasPhoto));
  const [data, setData] = useState<PreferencesData | null>(initial ?? null);
  const [values, setValues] = useState<Record<string, boolean>>(() =>
    Object.fromEntries((initial?.categories ?? []).map((item) => [item.key, item.enabled])),
  );
  const [saved, setSaved] = useState<Record<string, boolean>>(values);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [mounted, setMounted] = useState(false);
  const [permission, setPermission] = useState<keyof typeof PERMISSION_LABEL | null>(null);
  const [copiedClientId, setCopiedClientId] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    void getLocalPushPermission().then(setPermission).catch(() => setPermission('unsupported'));
  }, [panel]);
  useEffect(() => {
    if (initial) return;
    let active = true;
    fetchRedaction('/api/redaction/rh/mon-espace/preferences', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Préférences indisponibles.');
        if (!active) return;
        const next = Object.fromEntries(
          (body.categories as PreferenceCategory[]).map((item) => [item.key, item.enabled]),
        );
        setData(body);
        setValues(next);
        setSaved(next);
      })
      .catch((error) => {
        if (active) setLoadError(error instanceof Error ? error.message : 'Préférences indisponibles.');
      });
    return () => {
      active = false;
    };
  }, [initial]);

  const changes = useMemo(
    () => Object.fromEntries(Object.entries(values).filter(([key, value]) => saved[key] !== value)),
    [values, saved],
  );
  const dirty = Object.keys(changes).length > 0;
  useUnsavedChangesGuard(dirty);

  async function save() {
    if (!dirty) return;
    setSaving(true);
    try {
      if (!initial) {
        const response = await fetchRedaction('/api/redaction/rh/mon-espace/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preferences: changes }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || 'Enregistrement impossible.');
      }
      setSaved(values);
      toast.success('Préférences enregistrées');
    } catch (error) {
      toast.error('Enregistrement impossible', error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  function onPhotoFileSelected(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5_000_000) {
      toast.error('Fichier invalide', 'Choisissez une image JPG, PNG ou WebP (5 Mo max).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCropSource(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function copyClientId(id: string) {
    void navigator.clipboard.writeText(id);
    setCopiedClientId(true);
    toast.success('ID client copié', id);
    window.setTimeout(() => setCopiedClientId(false), 1800);
  }

  const themeLabel = THEMES.find((item) => item.value === (theme ?? 'system'))?.label ?? 'Système';
  const biometricText = security
    ? [security.biometricFingerprint && 'Empreinte', security.biometricFaceId && 'Face ID']
        .filter(Boolean)
        .join(' · ') || 'Empreinte digitale & Face ID'
    : 'Empreinte digitale & Face ID';

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-24">
      {profile && (
        <section
          aria-label="Profil du compte"
          className="overflow-hidden rounded-3xl border border-border bg-card p-5 shadow-sm"
        >
          <div className="flex items-center gap-4">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => {
                onPhotoFileSelected(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={!profile.canEditPhoto}
              onClick={() => photoInputRef.current?.click()}
              aria-label="Choisir et recadrer la photo de profil"
              className="group relative shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {loadedPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={loadedPhoto}
                  alt=""
                  className="h-20 w-20 rounded-full object-cover ring-2 ring-border transition group-hover:opacity-90"
                />
              ) : (
                <span className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary/70 text-xl font-bold text-primary-foreground ring-2 ring-border">
                  {initialsOf(profile.fullName)}
                </span>
              )}
              {profile.canEditPhoto && (
                <span className="absolute bottom-0 right-0 grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground shadow ring-2 ring-card">
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              )}
            </button>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-display text-lg font-bold text-foreground">
                  {profile.fullName}
                </h2>
                <span className="inline-flex rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                  {profile.accountType}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-mono font-semibold text-foreground">
                  ID : {profile.clientId}
                </span>
                <button
                  type="button"
                  onClick={() => copyClientId(profile.clientId)}
                  aria-label="Copier l’ID client"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-semibold text-foreground transition hover:bg-muted"
                >
                  {copiedClientId ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedClientId ? 'Copié' : 'Copier'}
                </button>
              </div>

              <p className="text-xs text-muted-foreground">
                Membre depuis {profile.memberSinceYear}
                {profile.email ? ` · ${profile.email}` : ''}
              </p>
            </div>
          </div>
        </section>
      )}

      <Group id="notifications" icon={Bell} title="Notifications">
        <ValueRow
          icon={Smartphone}
          label="Notifications sur cet appareil"
          value={permission ? PERMISSION_LABEL[permission] : 'Vérification…'}
          onClick={() => setPanel('push')}
        />
        <ValueRow
          icon={MessageCircle}
          label="Notifications WhatsApp"
          value="Activées par défaut · réglages"
          onClick={() => setPanel('whatsapp')}
        />
        {data ? (
          data.categories.map((item) => (
            <SwitchRow
              key={item.key}
              icon={CATEGORY_ICONS[item.key]}
              label={item.label}
              text={item.text}
              checked={values[item.key] ?? true}
              onChange={(value) => setValues((current) => ({ ...current, [item.key]: value }))}
            />
          ))
        ) : (
          <li className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground">
            {loadError ? (
              <span role="alert" className="text-red-700 dark:text-red-300">
                {loadError}
              </span>
            ) : (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Chargement des réglages…
              </>
            )}
          </li>
        )}
        <li className="px-4 py-3 text-xs text-muted-foreground">
          Une catégorie coupée n’envoie plus d’alerte ni d’e-mail ; l’événement reste toujours visible dans « Mes notifications ».
        </li>
      </Group>

      <Group icon={ShieldCheck} title="Sécurité">
        <LinkRow
          href="/mon-rh/parametres/pin"
          icon={LockKeyhole}
          label="Code PIN"
          value={security?.pinEnabled ? 'Configuré (4–6 chiffres)' : 'Non configuré'}
        />
        <LinkRow
          href="/mon-rh/parametres/mot-de-passe"
          icon={KeyRound}
          label="Changer le mot de passe"
          value="8 caractères minimum"
        />
        <LinkRow
          href="/mon-rh/parametres/2fa"
          icon={ShieldCheck}
          label="Double authentification (2FA)"
          value={security?.totpEnabled ? 'Activée (TOTP)' : 'Non activée'}
        />
        <LinkRow
          href="/mon-rh/parametres/passkeys"
          icon={Smartphone}
          label="Passkeys"
          value={
            security?.passkeys.length
              ? `${security.passkeys.length} clé${security.passkeys.length > 1 ? 's' : ''} enregistrée${security.passkeys.length > 1 ? 's' : ''}`
              : 'Ajouter une clé d’accès'
          }
        />
        <LinkRow
          href="/mon-rh/parametres/biometrie"
          icon={ScanFace}
          label="Authentification biométrique"
          value={biometricText}
        />
        {biometric && <>
          <SwitchRow icon={Fingerprint} label="Connexion biométrique" text="Empreinte / Face ID au lieu du mot de passe" checked={Boolean(security?.biometricFingerprint || security?.biometricFaceId)} onChange={() => undefined} />
          <SwitchRow icon={LockKeyhole} label="Protéger paiements et documents" text="Empreinte / Face ID pour ouvrir rémunérations, retraits, reçus et documents" checked={Boolean(security?.biometricProtectSensitive)} onChange={() => undefined} />
        </>}
      </Group>

      <Group icon={Clock} title="Système et cache">
        <LinkRow
          href="/mon-rh/parametres/fuseau-horaire"
          icon={Clock}
          label="Fuseau horaire"
          value={security?.timezone || 'Africa/Kinshasa'}
        />
        <LinkRow
          href="/mon-rh/parametres/cache"
          icon={DatabaseZap}
          label="Purger le cache"
          value="Nettoyer les ressources hors-ligne de cet appareil"
        />
      </Group>

      <Group icon={Palette} title="Apparence">
        <ValueRow icon={SunMoon} label="Thème" value={mounted ? themeLabel : '…'} onClick={() => setPanel('theme')} />
      </Group>

      <Group icon={Languages} title="Langue">
        <ValueRow icon={Globe} label="Langue" value={LANGUAGES[0].label} onClick={() => setPanel('language')} />
      </Group>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-background/90 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || saving}
          className="mx-auto flex w-full max-w-2xl items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-[15px] font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-opacity disabled:opacity-45"
        >
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>

      <RhFormModal open={panel !== null} onClose={() => setPanel(null)}>
        {panel === 'push' && (
          <PanelFrame title="Notifications sur cet appareil" onClose={() => setPanel(null)}>
            <ProfilePushSettings />
          </PanelFrame>
        )}
        {panel === 'whatsapp' && (
          <PanelFrame title="Notifications WhatsApp" onClose={() => setPanel(null)}>
            <WhatsAppConsentPanel onClose={() => setPanel(null)} />
          </PanelFrame>
        )}
        {panel === 'theme' && (
          <PanelFrame title="Thème" onClose={() => setPanel(null)}>
            <ChoiceList
              options={THEMES}
              value={(theme ?? 'system') as (typeof THEMES)[number]['value']}
              onChange={(value) => setTheme(value)}
            />
            <p className="mt-3 text-xs text-muted-foreground">Appliqué tout de suite sur cet appareil.</p>
          </PanelFrame>
        )}
        {panel === 'language' && (
          <PanelFrame title="Langue" onClose={() => setPanel(null)}>
            <ChoiceList options={LANGUAGES} value="fr" onChange={() => setPanel(null)} />
            <p className="mt-3 text-xs text-muted-foreground">Le français est la seule langue disponible pour le moment.</p>
          </PanelFrame>
        )}
      </RhFormModal>

      {cropSource && (
        <ProfilePhotoCropper
          initialSrc={cropSource}
          onClose={() => setCropSource(null)}
          onUploaded={(photoDataUrl) => {
            invalidateMyRhPhoto(photoDataUrl);
            setCropSource(null);
            toast.success('Photo de profil mise à jour');
          }}
        />
      )}
    </div>
  );
}
