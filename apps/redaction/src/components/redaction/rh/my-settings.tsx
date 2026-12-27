'use client';

/**
 * Page « Préférences » (/mon-rh/parametres) :
 * consacrée aux notifications (appareil, WhatsApp et catégories d’alertes RH).
 * Le profil, la sécurité, le système, l’apparence et la langue sont regroupés dans Mon compte (/mon-rh/plus).
 */
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import {
  ArrowDownUp,
  Bell,
  BellRing,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  FileLock2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Palette,
  Smartphone,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { FlaticonWhatsAppIcon } from '@/components/ui/flaticon-social';
import { WhatsAppAppearancePicker, useAppTheme } from '@/components/redaction/app-theme-picker';
import { ProfilePushSettings } from '@/components/redaction/profile-push-settings';
import { RhFormModal } from '@/components/redaction/rh/rh-form-modal';
import { WhatsAppConsentPanel } from '@/components/redaction/rh/whatsapp-consent';
import { useToast } from '@/components/ui/toast';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { getLocalPushPermission } from '@/lib/redaction/register-editor-push';
import { useUnsavedChangesGuard } from '@/lib/redaction/rh/back-navigation';
import type { NotificationCategory, NotificationCategoryInfo } from '@/lib/redaction/rh/notification-preferences';

export type PreferenceCategory = NotificationCategoryInfo & { enabled: boolean };
export interface PreferencesData {
  manager: boolean;
  categories: PreferenceCategory[];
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
const PERMISSION_LABEL = {
  granted: 'Activées',
  denied: 'Bloquées',
  default: 'Non activées',
  unsupported: 'Non disponibles',
} as const;

type Panel = 'push' | 'whatsapp' | 'appearance' | null;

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

function RowText({
  icon: Icon,
  label,
  text,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  text?: string;
}) {
  return (
    <>
      <Icon className="h-5 w-5 shrink-0 text-lg text-muted-foreground" aria-hidden="true" />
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
          role="switch"
          aria-checked={checked}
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
  icon: ComponentType<{ className?: string }>;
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

export function MySettings({ initial }: { initial?: PreferencesData } = {}) {
  const toast = useToast();
  const { activeDefinition } = useAppTheme();
  const [data, setData] = useState<PreferencesData | null>(initial ?? null);
  const [values, setValues] = useState<Record<string, boolean>>(() =>
    Object.fromEntries((initial?.categories ?? []).map((item) => [item.key, item.enabled])),
  );
  const [saved, setSaved] = useState<Record<string, boolean>>(values);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [permission, setPermission] = useState<keyof typeof PERMISSION_LABEL | null>(null);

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

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-24">
      <Group id="notifications" icon={Bell} title="Notifications">
        <ValueRow
          icon={Smartphone}
          label="Notifications sur cet appareil"
          value={permission ? PERMISSION_LABEL[permission] : 'Vérification…'}
          onClick={() => setPanel('push')}
        />
        <ValueRow
          icon={FlaticonWhatsAppIcon}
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

      <Group icon={Palette} title="Apparence & Thèmes">
        <ValueRow
          icon={Sparkles}
          label="Thème de l’application"
          value={`${activeDefinition.name} · 5 thèmes WAB`}
          onClick={() => setPanel('appearance')}
        />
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
        {panel === 'appearance' && (
          <PanelFrame title="Apparence & Thèmes" onClose={() => setPanel(null)}>
            <WhatsAppAppearancePicker compact />
          </PanelFrame>
        )}
      </RhFormModal>
    </div>
  );
}
