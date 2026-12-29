'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import {
  ArrowDownUp, BadgeCheck, Bell, BookUser, Briefcase, CalendarDays, Camera, Check, ChevronDown, ChevronRight, ClipboardList, Clock, Copy,
  DatabaseZap, FileLock2, FileSpreadsheet, FileText, Globe, History, Home, Image, KeyRound, LayoutDashboard,
  LockKeyhole, LogOut, Mail, MessageCircle, MessageSquare, Monitor, Moon, Newspaper, Palette, PenLine, ScanFace, Search,
  Settings, ShieldCheck, Smartphone, Sparkles, Sun, UserCheck, UserRound, UsersRound, WalletCards, X,
} from 'lucide-react';
import { ProfilePhotoCropper } from '@/components/redaction/rh/profile-photo-cropper';
import { RhProfileSheet } from '@/components/redaction/rh/rh-profile-sheet';
import { RhFormModal } from '@/components/redaction/rh/rh-form-modal';
import { WhatsAppAppearancePicker, useAppTheme } from '@/components/redaction/app-theme-picker';
import { useToast } from '@/components/ui/toast';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { invalidateMyRhPhoto, useMyRhPhoto } from '@/lib/redaction/rh/my-photo-client';
import type { AccountGroup, AccountIcon, AccountTone, RhAccountProfile, RhProfileDetails } from '@/lib/redaction/rh/account-menu';

/** Les icônes sont désignées par clé : un composant serveur ne peut pas transmettre de fonction. */
const ICONS: Record<AccountIcon, typeof Home> = {
  arrows: ArrowDownUp, badge: BadgeCheck, bell: Bell, book: BookUser, briefcase: Briefcase, calendar: CalendarDays, camera: Camera,
  clipboard: ClipboardList, clock: Clock, database: DatabaseZap, lock: FileLock2, lockKey: LockKeyhole,
  sheet: FileSpreadsheet, history: History, home: Home, image: Image, dashboard: LayoutDashboard, mail: Mail,
  chat: MessageCircle, message: MessageSquare, news: Newspaper, pen: PenLine, settings: Settings, sparkles: Sparkles,
  check: UserCheck, user: UserRound, users: UsersRound, wallet: WalletCards, phone: Smartphone, palette: Palette,
  key: KeyRound, document: FileText, shield: ShieldCheck, scanFace: ScanFace, globe: Globe,
};

/** Pastilles pastel, comme les écrans « Mon compte » des applications mobiles. */
const TONES: Record<AccountTone, string> = {
  blue: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
  violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  green: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  rose: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
  slate: 'bg-slate-500/10 text-slate-700 dark:text-slate-300',
  amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  orange: 'bg-orange-500/10 text-orange-700 dark:text-orange-300',
  teal: 'bg-teal-500/10 text-teal-700 dark:text-teal-300',
  sky: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
};

const THEMES = [
  { value: 'light', label: 'Clair', icon: Sun },
  { value: 'dark', label: 'Sombre', icon: Moon },
  { value: 'system', label: 'Système', icon: Monitor },
] as const;

/** Sélecteur segmenté Clair / Sombre / Système, appliqué immédiatement (next-themes). */
function ThemeSegmented() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Emplacement neutre tant que le thème n’est pas connu : pas de clignotement.
  if (!mounted) return <span aria-hidden="true" className="h-9 w-[6.75rem] shrink-0 rounded-full bg-muted sm:w-[15rem]" />;
  return (
    <span role="radiogroup" aria-label="Apparence" className="flex shrink-0 items-center gap-0.5 rounded-full bg-muted p-1">
      {THEMES.map(({ value, label, icon: Icon }) => {
        const active = (theme ?? 'system') === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            title={label}
            onClick={() => setTheme(value)}
            className={`inline-flex h-7 min-w-8 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold transition-colors ${active ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{label}</span>
          </button>
        );
      })}
    </span>
  );
}

/** Nombre de notifications RH non lues ; null tant qu’inconnu ou en cas d’erreur (jamais de zéro inventé). */
function useRhUnreadCount(enabled: boolean): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetchRedaction('/api/redaction/rh/mon-espace/notifications', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as { notifications?: Array<{ readAt?: string | null }> };
        if (active && Array.isArray(data.notifications)) setCount(data.notifications.filter((item) => !item.readAt).length);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [enabled]);
  return count;
}

function initials(name: string): string {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'W';
}

function normalizeSearchText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

type DesktopAccountSectionGroup = AccountGroup & { sectionLabel: 'Paramètres' | 'Outils RH' };

function DesktopAccountGroups({
  groups,
  unread,
  activeThemeName,
  showSectionBadge,
  searchQuery,
  onClearSearch,
  onOpenLanguage,
  onOpenThemePicker,
}: {
  groups: DesktopAccountSectionGroup[];
  unread: number | null;
  activeThemeName: string;
  showSectionBadge: boolean;
  searchQuery: string;
  onClearSearch: () => void;
  onOpenLanguage: () => void;
  onOpenThemePicker: () => void;
}) {
  if (groups.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card px-6 py-12 text-center shadow-sm">
        <Search className="mx-auto h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-foreground">
          {searchQuery ? `Aucun résultat pour « ${searchQuery} »` : 'Aucun élément disponible'}
        </p>
        {searchQuery && (
          <button
            type="button"
            onClick={onClearSearch}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
          >
            <X className="h-3.5 w-3.5" /> Effacer la recherche
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section
          key={`${group.sectionLabel}-${group.title}`}
          aria-label={group.title}
          className="rounded-2xl border border-border bg-card p-4 shadow-sm"
        >
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{group.title}</h3>
              {showSectionBadge && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                  {group.sectionLabel}
                </span>
              )}
            </div>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
              {group.items.length}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
            {group.items.map(({ href, label, text, icon, tone, counter, control }) => {
              const Icon = ICONS[icon];
              if (control === 'theme') {
                return (
                  <div
                    key={label}
                    data-control="apparence"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/75 bg-background/60 px-3.5 py-3 xl:col-span-2"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-foreground">{label}</p>
                        {text && <p className="truncate text-xs text-muted-foreground">{text}</p>}
                      </div>
                    </div>
                    <ThemeSegmented />
                  </div>
                );
              }
              if (control === 'app-theme') {
                return (
                  <button
                    key={label}
                    type="button"
                    data-control="theme-app"
                    onClick={onOpenThemePicker}
                    className="group flex w-full items-center gap-3 rounded-xl border border-border/75 bg-background/60 px-3.5 py-3 text-left transition hover:border-primary/40 hover:bg-muted/40"
                  >
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-foreground">{label}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{activeThemeName} · 5 thèmes</span>
                    </span>
                    <span className="h-3 w-3 shrink-0 rounded-full bg-primary ring-2 ring-border" aria-hidden="true" />
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </button>
                );
              }
              if (control === 'language') {
                return (
                  <button
                    key={label}
                    type="button"
                    data-control="langue"
                    onClick={onOpenLanguage}
                    className="group flex w-full items-center gap-3 rounded-xl border border-border/75 bg-background/60 px-3.5 py-3 text-left transition hover:border-primary/40 hover:bg-muted/40"
                  >
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-foreground">{label}</span>
                      {text && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{text}</span>}
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">Français</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </button>
                );
              }

              const count = counter === 'rh-notifications' && unread ? unread : 0;
              return (
                <Link
                  key={href}
                  href={href}
                  aria-label={count ? `${label}, ${count > 99 ? 'plus de 99' : count} non lue${count > 1 ? 's' : ''}` : undefined}
                  className="group flex items-center gap-3 rounded-xl border border-border/75 bg-background/60 px-3.5 py-3 transition hover:border-primary/40 hover:bg-muted/40"
                >
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-foreground">{label}</span>
                    {text && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{text}</span>}
                  </span>
                  {count > 0 && (
                    <span aria-hidden="true" className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-red-600 px-1.5 text-[10.5px] font-bold tabular-nums text-white">
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export type ChatSwitchInfo = {
  own: { id: string; firstName: string; lastName: string } | null;
  actingAs: string | null;
  targets: Array<{ id: string; firstName: string; lastName: string; roleLabel: string }>;
};

function AccountGroupList({
  groups,
  unread,
  activeThemeName,
  onOpenLanguage,
  onOpenThemePicker,
}: {
  groups: AccountGroup[];
  unread: number | null;
  activeThemeName: string;
  onOpenLanguage: () => void;
  onOpenThemePicker: () => void;
}) {
  return (
    <div className="space-y-4">
      {groups.filter((group) => group.items.length > 0).map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2 className="mb-2 px-2 text-[13px] font-bold text-muted-foreground">{group.title}</h2>
          <ul className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
            {group.items.map(({ href, label, text, icon, tone, counter, control }) => {
              const Icon = ICONS[icon];
              const body = (
                <>
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${TONES[tone]}`}><Icon className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{label}</span>
                    {text && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{text}</span>}
                  </span>
                </>
              );
              if (control === 'theme') {
                return (
                  <li key={label} id="apparence" className="flex items-center gap-4 border-b border-border/70 px-4 py-3.5 last:border-b-0">
                    {body}
                    <ThemeSegmented />
                  </li>
                );
              }
              if (control === 'app-theme') {
                return (
                  <li key={label} id="theme-app" className="border-b border-border/70 last:border-b-0">
                    <button
                      type="button"
                      onClick={onOpenThemePicker}
                      className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-muted/60 active:bg-muted"
                    >
                      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${TONES[tone]}`}><Icon className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">{label}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{activeThemeName} · Choisir parmi 5 thèmes</span>
                      </span>
                      <span className="h-3 w-3 shrink-0 rounded-full bg-primary ring-2 ring-border" aria-hidden="true" />
                      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" />
                    </button>
                  </li>
                );
              }
              if (control === 'language') {
                return (
                  <li key={label} id="langue" className="border-b border-border/70 last:border-b-0">
                    <button
                      type="button"
                      onClick={onOpenLanguage}
                      className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-muted/60 active:bg-muted"
                    >
                      {body}
                      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" />
                    </button>
                  </li>
                );
              }
              const count = counter === 'rh-notifications' && unread ? unread : 0;
              return (
                <li key={href} className="border-b border-border/70 last:border-b-0">
                  <Link
                    href={href}
                    aria-label={count ? `${label}, ${count > 99 ? 'plus de 99' : count} non lue${count > 1 ? 's' : ''}` : undefined}
                    className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-muted/60 active:bg-muted"
                  >
                    {body}
                    {count > 0 && (
                      <span aria-hidden="true" className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold tabular-nums text-white">
                        {count > 99 ? '99+' : count}
                      </span>
                    )}
                    <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function RhAccountPage({
  name,
  email,
  badge,
  profileHref,
  photoEnabled,
  photoUrl,
  profile,
  profileDetails,
  notificationCount,
  groups,
  settingsGroups,
  defaultTab = 'settings',
  chatSwitch,
  canManageGlobalDefault = false,
}: {
  name: string;
  email: string;
  badge: string;
  profileHref: string | null;
  /** Vrai si le compte est lié à une fiche RH (photo disponible). */
  photoEnabled: boolean;
  /** Photo déjà connue (sinon chargée depuis la fiche RH). */
  photoUrl?: string;
  /** Profil complet avec ID client copiable, année d’adhésion et photo recadrable. */
  profile?: RhAccountProfile;
  /** Fiche détaillée style WhatsApp (couverture, infos, username, téléphone, réseaux). */
  profileDetails?: RhProfileDetails;
  /** Nombre de non-lus déjà connu (sinon chargé côté client). */
  notificationCount?: number;
  /** Groupes de l’onglet Outils RH. */
  groups: AccountGroup[];
  /** Sections organisées de l’onglet Paramètres (affiché par défaut). */
  settingsGroups?: AccountGroup[];
  defaultTab?: 'settings' | 'tools';
  chatSwitch?: ChatSwitchInfo;
  canManageGlobalDefault?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const loadedPhoto = useMyRhPhoto((photoEnabled || Boolean(profile?.hasPhoto) || Boolean(profileDetails?.hasPhoto)) && !photoUrl);
  const photo = photoUrl || loadedPhoto;
  const hasTabbedLayout = Boolean(settingsGroups && settingsGroups.length > 0);
  const [activeTab, setActiveTab] = useState<'settings' | 'tools'>(hasTabbedLayout ? defaultTab : 'tools');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroupTitle, setSelectedGroupTitle] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [actingAs, setActingAs] = useState<string | null>(chatSwitch?.actingAs ?? null);
  const [switchingChat, setSwitchingChat] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const [copiedClientId, setCopiedClientId] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const { activeDefinition } = useAppTheme();
  const photoInputRef = useRef<HTMLInputElement>(null);

  const allGroups = [...(settingsGroups ?? []), ...groups];
  const needsCount = notificationCount === undefined && allGroups.some((group) => group.items.some((item) => item.counter === 'rh-notifications'));
  const loadedCount = useRhUnreadCount(needsCount);
  const unread = notificationCount ?? loadedCount;

  async function switchChatAccount(targetId: string | null) {
    if (switchingChat) return;
    setSwitchingChat(true);
    setSwitchError('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/mon-espace/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'switch_identity', collaboratorId: targetId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Bascule impossible.');
      setActingAs(data.actingAs ?? null);
      router.refresh();
    } catch (cause) {
      setSwitchError(cause instanceof Error ? cause.message : 'Bascule impossible.');
    } finally {
      setSwitchingChat(false);
    }
  }

  async function logout() {
    setLoggingOut(true);
    try { await fetchRedaction('/api/redaction/auth/logout', { method: 'POST' }); }
    finally { router.replace('/login'); router.refresh(); }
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

  const displayName = profileDetails?.fullName || profile?.fullName || name;
  const displayEmail = profile?.email ?? email;
  const displayBadge = profile?.accountType ?? badge;
  const canEditPhoto = profile?.canEditPhoto ?? true;
  const resolvedDetails: RhProfileDetails | null = profileDetails ?? (profile
    ? {
        ...profile,
        username: displayEmail ? displayEmail.split('@')[0] : 'collaborateur',
        bioInfo: displayBadge,
        phone: '',
        workEmail: '',
        jobTitle: '',
        team: '',
        location: '',
        languages: '',
        specialty: '',
        coverPreset: 'wab',
        coverDataUrl: null,
        socialLinks: { whatsapp: '', linkedin: '', twitter: '', facebook: '', instagram: '', website: '' },
      }
    : null);

  const nonEmptySettingsGroups = useMemo(
    () => (settingsGroups ?? []).filter((group) => group.items.length > 0),
    [settingsGroups],
  );
  const nonEmptyToolGroups = useMemo(
    () => groups.filter((group) => group.items.length > 0),
    [groups],
  );
  const settingsCount = useMemo(
    () => nonEmptySettingsGroups.reduce((total, group) => total + group.items.length, 0),
    [nonEmptySettingsGroups],
  );
  const toolsCount = useMemo(
    () => nonEmptyToolGroups.reduce((total, group) => total + group.items.length, 0),
    [nonEmptyToolGroups],
  );
  const normalizedQuery = normalizeSearchText(searchQuery.trim());
  const isSearchingDesktop = normalizedQuery.length > 0;

  const desktopGroups = useMemo<DesktopAccountSectionGroup[]>(() => {
    if (isSearchingDesktop) {
      const tagged: DesktopAccountSectionGroup[] = [
        ...nonEmptySettingsGroups.map((group) => ({ ...group, sectionLabel: 'Paramètres' as const })),
        ...nonEmptyToolGroups.map((group) => ({ ...group, sectionLabel: 'Outils RH' as const })),
      ];
      return tagged
        .map((group) => {
          const groupMatches = normalizeSearchText(group.title).includes(normalizedQuery);
          const items = groupMatches
            ? group.items
            : group.items.filter((item) =>
                normalizeSearchText(`${item.label} ${item.text ?? ''}`).includes(normalizedQuery),
              );
          return { ...group, items };
        })
        .filter((group) => group.items.length > 0);
    }

    const baseGroups = hasTabbedLayout && activeTab === 'settings' ? nonEmptySettingsGroups : nonEmptyToolGroups;
    const sectionLabel: 'Paramètres' | 'Outils RH' =
      hasTabbedLayout && activeTab === 'settings' ? 'Paramètres' : 'Outils RH';
    const filtered = selectedGroupTitle
      ? baseGroups.filter((group) => group.title === selectedGroupTitle)
      : baseGroups;
    return filtered.map((group) => ({ ...group, sectionLabel }));
  }, [
    isSearchingDesktop,
    normalizedQuery,
    nonEmptySettingsGroups,
    nonEmptyToolGroups,
    hasTabbedLayout,
    activeTab,
    selectedGroupTitle,
  ]);

  const desktopVisibleItemCount = useMemo(
    () => desktopGroups.reduce((total, group) => total + group.items.length, 0),
    [desktopGroups],
  );

  function selectDesktopSection(tab: 'settings' | 'tools', groupTitle: string | null = null) {
    setActiveTab(tab);
    setSelectedGroupTitle(groupTitle);
    setSearchQuery('');
  }

  return (
    <div className="mx-auto max-w-2xl lg:max-w-6xl">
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

      {/* Mobile (< lg) : UI d’origine conservée intégralement */}
      <div className="space-y-4 lg:hidden">
      <section
        aria-label="Profil du compte"
        className="overflow-hidden rounded-3xl border border-border bg-card p-5 shadow-sm"
      >
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                if (resolvedDetails) setProfileSheetOpen(true);
                else if (canEditPhoto) photoInputRef.current?.click();
              }}
              aria-label={`Ouvrir le profil de ${displayName}`}
              className="group relative block rounded-full focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photo}
                  alt=""
                  className="h-20 w-20 rounded-full object-cover ring-2 ring-border transition-transform duration-300 group-hover:scale-105 group-active:scale-95"
                />
              ) : (
                <span className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary/70 text-xl font-bold text-primary-foreground ring-2 ring-border transition-transform duration-300 group-hover:scale-105">
                  {initials(displayName)}
                </span>
              )}
            </button>
            {canEditPhoto && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  photoInputRef.current?.click();
                }}
                aria-label="Choisir et recadrer la photo de profil"
                className="absolute bottom-0 right-0 grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground shadow ring-2 ring-card transition hover:bg-primary/90"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div
            role={resolvedDetails ? 'button' : undefined}
            tabIndex={resolvedDetails ? 0 : undefined}
            onClick={() => {
              if (resolvedDetails) setProfileSheetOpen(true);
            }}
            onKeyDown={(e) => {
              if (resolvedDetails && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                setProfileSheetOpen(true);
              }
            }}
            className={`min-w-0 flex-1 space-y-1.5 ${resolvedDetails ? 'cursor-pointer rounded-xl transition-opacity hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary/40' : ''}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-display text-lg font-bold text-foreground">
                {displayName}
              </h2>
              <span className="inline-flex rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                {displayBadge}
              </span>
            </div>

            {profile?.clientId && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-mono font-semibold text-foreground">
                  ID : {profile.clientId}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    copyClientId(profile.clientId);
                  }}
                  aria-label="Copier l’ID client"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-semibold text-foreground transition hover:bg-muted"
                >
                  {copiedClientId ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  {copiedClientId ? 'Copié' : 'Copier'}
                </button>
              </div>
            )}

            <p className="truncate text-xs text-muted-foreground">
              {profile?.memberSinceYear ? `Membre depuis ${profile.memberSinceYear}` : ''}
              {profile?.memberSinceYear && displayEmail ? ' · ' : ''}
              {displayEmail}
            </p>
          </div>

          {resolvedDetails ? (
            <button
              type="button"
              onClick={() => setProfileSheetOpen(true)}
              aria-label="Voir le profil complet"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : profileHref ? (
            <Link
              href={profileHref}
              aria-label="Ouvrir ma fiche"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          ) : null}
        </div>
      </section>

      {chatSwitch && chatSwitch.targets.length > 0 && (
        <section aria-label="Bascule Chat RH (SuperAdmin)">
          <h2 className="mb-2 px-2 text-[13px] font-bold text-muted-foreground">Chat RH · Bascule SuperAdmin</h2>
          <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
            <div className="flex items-center gap-3 border-b border-border/70 px-4 py-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-rose-500/10 text-rose-700 dark:text-rose-300"><ShieldCheck className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Compte utilisé dans le Chat RH</p>
                <p className="text-xs text-muted-foreground">Hautes fonctions Admin uniquement (RH, Finance)</p>
              </div>
            </div>
            <div role="radiogroup" aria-label="Compte utilisé dans le Chat RH" className="divide-y divide-border/70">
              {chatSwitch.own && (
                <button type="button" role="radio" aria-checked={!actingAs} disabled={switchingChat} onClick={() => void switchChatAccount(null)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 disabled:opacity-60 ${!actingAs ? 'bg-primary/[0.05]' : ''}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{chatSwitch.own.firstName} {chatSwitch.own.lastName} (moi)</span>
                    <span className="block truncate text-xs text-muted-foreground">Mon compte SuperAdmin</span>
                  </span>
                  {!actingAs && <Check className="h-5 w-5 shrink-0 text-primary" />}
                </button>
              )}
              {chatSwitch.targets.map((target) => {
                const selected = actingAs === target.id;
                return (
                  <button key={target.id} type="button" role="radio" aria-checked={selected} disabled={switchingChat} onClick={() => void switchChatAccount(target.id)}
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 disabled:opacity-60 ${selected ? 'bg-primary/[0.05]' : ''}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{target.firstName} {target.lastName}</span>
                      <span className="block truncate text-xs text-muted-foreground">{target.roleLabel}</span>
                    </span>
                    {selected && <Check className="h-5 w-5 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
            {switchError && <p role="alert" className="border-t border-border/70 bg-red-500/10 px-4 py-2 text-xs text-red-700 dark:text-red-300">{switchError}</p>}
            <Link href="/mon-rh/chat" className="flex items-center gap-3 border-t border-border/70 px-4 py-3 text-sm font-semibold text-primary hover:bg-muted/60">
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">Ouvrir le Chat RH</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          </div>
        </section>
      )}

      {hasTabbedLayout && (
        <div role="tablist" aria-label="Paramètres et outils RH" className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-muted/60 p-1 shadow-sm">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'settings'}
            onClick={() => setActiveTab('settings')}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${activeTab === 'settings' ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Paramètres</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tools'}
            onClick={() => setActiveTab('tools')}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${activeTab === 'tools' ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Briefcase className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Outils RH</span>
          </button>
        </div>
      )}

      {hasTabbedLayout && activeTab === 'settings' ? (
        <div role="tabpanel" aria-label="Paramètres" className="space-y-4">
          <AccountGroupList
            groups={settingsGroups ?? []}
            unread={unread}
            activeThemeName={activeDefinition.name}
            onOpenLanguage={() => setLanguageOpen(true)}
            onOpenThemePicker={() => setThemePickerOpen(true)}
          />
          <button
            type="button"
            onClick={() => void logout()}
            disabled={loggingOut}
            className="flex w-full items-center gap-4 rounded-3xl border border-border bg-card px-4 py-3.5 text-left shadow-sm transition-colors hover:bg-red-600/5 disabled:opacity-60"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400"><LogOut className="h-5 w-5" /></span>
            <span className="flex-1 text-[15px] font-semibold text-red-600 dark:text-red-400">{loggingOut ? 'Déconnexion…' : 'Se déconnecter'}</span>
          </button>
        </div>
      ) : (
        <div role={hasTabbedLayout ? 'tabpanel' : undefined} aria-label={hasTabbedLayout ? 'Outils RH' : undefined} className="space-y-4">
          <AccountGroupList
            groups={groups}
            unread={unread}
            activeThemeName={activeDefinition.name}
            onOpenLanguage={() => setLanguageOpen(true)}
            onOpenThemePicker={() => setThemePickerOpen(true)}
          />
          {!hasTabbedLayout && (
            <button
              type="button"
              onClick={() => void logout()}
              disabled={loggingOut}
              className="flex w-full items-center gap-4 rounded-3xl border border-border bg-card px-4 py-3.5 text-left shadow-sm transition-colors hover:bg-red-600/5 disabled:opacity-60"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400"><LogOut className="h-5 w-5" /></span>
              <span className="flex-1 text-[15px] font-semibold text-red-600 dark:text-red-400">{loggingOut ? 'Déconnexion…' : 'Se déconnecter'}</span>
            </button>
          )}
        </div>
      )}
      </div>

      {/* Desktop (>= lg) : rail identité + navigation à chevrons à gauche, cartes compactes + recherche à droite */}
      <div className="hidden lg:grid lg:grid-cols-[310px_minmax(0,1fr)] lg:items-start lg:gap-6 xl:grid-cols-[336px_minmax(0,1fr)]">
        <aside aria-label="Navigation et profil du compte" className="sticky top-4 space-y-4">
          <section aria-label="Carte d’identité du compte" className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="relative h-20 overflow-hidden wab-hero-gradient">
              {resolvedDetails?.coverDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={resolvedDetails.coverDataUrl} alt="" className="h-full w-full object-cover" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/10" />
            </div>

            <div className="px-4 pb-4">
              <div className="-mt-9 flex items-end justify-between gap-3">
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (resolvedDetails) setProfileSheetOpen(true);
                      else if (canEditPhoto) photoInputRef.current?.click();
                    }}
                    aria-label={`Ouvrir la fiche de ${displayName}`}
                    className="group relative block rounded-full ring-4 ring-card focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    {photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photo}
                        alt=""
                        className="h-[68px] w-[68px] rounded-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <span className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary/70 text-lg font-bold text-primary-foreground">
                        {initials(displayName)}
                      </span>
                    )}
                  </button>
                  {canEditPhoto && (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      aria-label="Changer la photo de profil"
                      className="absolute bottom-0 right-0 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground shadow ring-2 ring-card transition hover:bg-primary/90"
                    >
                      <Camera className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <span className="mb-1 inline-flex rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                  {displayBadge}
                </span>
              </div>

              <div className="mt-3 space-y-1">
                <h2 className="truncate font-display text-lg font-bold text-foreground">{displayName}</h2>
                {displayEmail && <p className="truncate text-xs text-muted-foreground">{displayEmail}</p>}
                {profile?.memberSinceYear && (
                  <p className="text-[11px] text-muted-foreground">Membre depuis {profile.memberSinceYear}</p>
                )}
              </div>

              {profile?.clientId && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/40 px-3 py-2 text-xs">
                  <span className="truncate font-mono font-semibold text-foreground">ID : {profile.clientId}</span>
                  <button
                    type="button"
                    onClick={() => copyClientId(profile.clientId)}
                    aria-label="Copier l’ID client"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-foreground transition hover:bg-muted"
                  >
                    {copiedClientId ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                    {copiedClientId ? 'Copié' : 'Copier'}
                  </button>
                </div>
              )}

              {resolvedDetails ? (
                <button
                  type="button"
                  onClick={() => setProfileSheetOpen(true)}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:bg-muted/50"
                >
                  <UserRound className="h-3.5 w-3.5 text-primary" />
                  <span>Voir / modifier le profil</span>
                </button>
              ) : profileHref ? (
                <Link
                  href={profileHref}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:bg-muted/50"
                >
                  <UserRound className="h-3.5 w-3.5 text-primary" />
                  <span>Ouvrir ma fiche</span>
                </Link>
              ) : null}
            </div>
          </section>

          <nav aria-label="Menu du compte desktop" className="rounded-2xl border border-border bg-card p-2.5 shadow-sm">
            <ul className="space-y-1">
              {hasTabbedLayout && (
                <li className="space-y-1">
                  <button
                    type="button"
                    aria-expanded={activeTab === 'settings' && !isSearchingDesktop}
                    onClick={() => selectDesktopSection('settings', null)}
                    className={`group flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      activeTab === 'settings' && !isSearchingDesktop
                        ? 'bg-primary/[0.09] font-bold text-primary'
                        : 'font-semibold text-foreground/85 hover:bg-muted/60 hover:text-foreground'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        activeTab === 'settings' && !isSearchingDesktop
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : 'bg-muted/80 text-muted-foreground group-hover:text-foreground'
                      }`}
                    >
                      <Settings className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px]">Paramètres</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                      {settingsCount}
                    </span>
                    {activeTab === 'settings' && !isSearchingDesktop ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                  </button>

                  {activeTab === 'settings' && !isSearchingDesktop && (
                    <ul className="ml-4 space-y-0.5 border-l border-border/80 pl-2.5">
                      <li>
                        <button
                          type="button"
                          onClick={() => selectDesktopSection('settings', null)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                            selectedGroupTitle === null
                              ? 'bg-primary font-semibold text-primary-foreground shadow-xs'
                              : 'font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                          }`}
                        >
                          <span className="truncate">Toutes les sections</span>
                          <span className="text-[11px] tabular-nums opacity-80">{settingsCount}</span>
                        </button>
                      </li>
                      {nonEmptySettingsGroups.map((group) => {
                        const selected = selectedGroupTitle === group.title;
                        return (
                          <li key={group.title}>
                            <button
                              type="button"
                              onClick={() => selectDesktopSection('settings', group.title)}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                                selected
                                  ? 'bg-primary font-semibold text-primary-foreground shadow-xs'
                                  : 'font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                              }`}
                            >
                              <span className="truncate">{group.title}</span>
                              <span className="shrink-0 text-[11px] tabular-nums opacity-80">{group.items.length}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              )}

              <li className="space-y-1">
                {hasTabbedLayout ? (
                  <button
                    type="button"
                    aria-expanded={activeTab === 'tools' && !isSearchingDesktop}
                    onClick={() => selectDesktopSection('tools', null)}
                    className={`group flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      activeTab === 'tools' && !isSearchingDesktop
                        ? 'bg-primary/[0.09] font-bold text-primary'
                        : 'font-semibold text-foreground/85 hover:bg-muted/60 hover:text-foreground'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        activeTab === 'tools' && !isSearchingDesktop
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : 'bg-muted/80 text-muted-foreground group-hover:text-foreground'
                      }`}
                    >
                      <Briefcase className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px]">Outils RH</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                      {toolsCount}
                    </span>
                    {activeTab === 'tools' && !isSearchingDesktop ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  <div className="flex items-center gap-2.5 px-3 py-2 text-[13px] font-bold text-foreground">
                    <Briefcase className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span className="flex-1">Outils RH</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                      {toolsCount}
                    </span>
                  </div>
                )}

                {(!hasTabbedLayout || activeTab === 'tools') && !isSearchingDesktop && (
                  <ul className="ml-4 space-y-0.5 border-l border-border/80 pl-2.5">
                    <li>
                      <button
                        type="button"
                        onClick={() => selectDesktopSection('tools', null)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                          selectedGroupTitle === null
                            ? 'bg-primary font-semibold text-primary-foreground shadow-xs'
                            : 'font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                        }`}
                      >
                        <span className="truncate">Toutes les rubriques</span>
                        <span className="text-[11px] tabular-nums opacity-80">{toolsCount}</span>
                      </button>
                    </li>
                    {nonEmptyToolGroups.map((group) => {
                      const selected = selectedGroupTitle === group.title;
                      return (
                        <li key={group.title}>
                          <button
                            type="button"
                            onClick={() => selectDesktopSection('tools', group.title)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                              selected
                                ? 'bg-primary font-semibold text-primary-foreground shadow-xs'
                                : 'font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                            }`}
                          >
                            <span className="truncate">{group.title}</span>
                            <span className="shrink-0 text-[11px] tabular-nums opacity-80">{group.items.length}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            </ul>

            <div className="mt-2 border-t border-border/70 pt-2">
              <button
                type="button"
                onClick={() => setThemePickerOpen(true)}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold text-foreground transition hover:bg-muted/60"
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate">Thème : {activeDefinition.name}</span>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary ring-2 ring-border" aria-hidden="true" />
              </button>
            </div>
          </nav>

          {chatSwitch && chatSwitch.targets.length > 0 && (
            <section aria-label="Bascule Chat RH desktop (SuperAdmin)" className="overflow-hidden rounded-2xl border border-border bg-card p-3.5 shadow-sm">
              <div className="mb-2.5 flex items-center gap-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-foreground">Chat RH · SuperAdmin</p>
                  <p className="truncate text-[11px] text-muted-foreground">Identité active</p>
                </div>
              </div>
              <div role="radiogroup" aria-label="Identité Chat RH desktop" className="space-y-1">
                {chatSwitch.own && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!actingAs}
                    disabled={switchingChat}
                    onClick={() => void switchChatAccount(null)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                      !actingAs ? 'border-primary/40 bg-primary/[0.06] font-semibold text-primary' : 'border-border/70 hover:bg-muted/50'
                    }`}
                  >
                    <span className="truncate">{chatSwitch.own.firstName} {chatSwitch.own.lastName} (moi)</span>
                    {!actingAs && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                )}
                {chatSwitch.targets.map((target) => {
                  const selected = actingAs === target.id;
                  return (
                    <button
                      key={target.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={switchingChat}
                      onClick={() => void switchChatAccount(target.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                        selected ? 'border-primary/40 bg-primary/[0.06] font-semibold text-primary' : 'border-border/70 hover:bg-muted/50'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{target.firstName} {target.lastName}</span>
                        <span className="block truncate text-[10.5px] text-muted-foreground">{target.roleLabel}</span>
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              {switchError && <p role="alert" className="mt-2 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-300">{switchError}</p>}
              <Link href="/mon-rh/chat" className="mt-2.5 flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2 text-xs font-semibold text-primary transition hover:bg-muted">
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle className="h-3.5 w-3.5" /> Ouvrir le Chat RH
                </span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </section>
          )}

          <button
            type="button"
            onClick={() => void logout()}
            disabled={loggingOut}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/25 bg-card px-4 py-2.5 text-sm font-semibold text-red-600 shadow-xs transition hover:bg-red-500/5 disabled:opacity-60 dark:text-red-400"
          >
            <LogOut className="h-4 w-4" />
            <span>{loggingOut ? 'Déconnexion…' : 'Se déconnecter'}</span>
          </button>
        </aside>

        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card px-5 py-4 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                {isSearchingDesktop ? (
                  <Search className="h-5 w-5" aria-hidden="true" />
                ) : hasTabbedLayout && activeTab === 'settings' ? (
                  <Settings className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Briefcase className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate font-display text-lg font-bold text-foreground">
                    {isSearchingDesktop
                      ? 'Résultats de recherche'
                      : selectedGroupTitle ?? (hasTabbedLayout && activeTab === 'settings' ? 'Paramètres du compte' : 'Outils RH')}
                  </h1>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
                    {desktopVisibleItemCount}
                  </span>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {isSearchingDesktop
                    ? `Filtré sur « ${searchQuery.trim()} »`
                    : hasTabbedLayout && activeTab === 'settings'
                      ? 'Espace, sécurité, notifications et thème'
                      : 'Modules et raccourcis opérationnels'}
                </p>
              </div>
            </div>

            <div className="relative w-72 xl:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                aria-label="Rechercher un paramètre ou un outil"
                placeholder="Rechercher un paramètre ou un outil…"
                className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-8 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <DesktopAccountGroups
            groups={desktopGroups}
            unread={unread}
            activeThemeName={activeDefinition.name}
            showSectionBadge={isSearchingDesktop}
            searchQuery={searchQuery.trim()}
            onClearSearch={() => setSearchQuery('')}
            onOpenLanguage={() => setLanguageOpen(true)}
            onOpenThemePicker={() => setThemePickerOpen(true)}
          />
        </div>
      </div>

      <RhFormModal open={themePickerOpen} onClose={() => setThemePickerOpen(false)}>
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h3 className="font-display text-lg font-bold">Apparence &amp; Thèmes</h3>
          <button type="button" onClick={() => setThemePickerOpen(false)} aria-label="Fermer" className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <WhatsAppAppearancePicker compact canManageGlobalDefault={canManageGlobalDefault} />
        </div>
      </RhFormModal>

      <RhFormModal open={languageOpen} onClose={() => setLanguageOpen(false)}>
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h3 className="font-display text-lg font-bold">Langue</h3>
          <button type="button" onClick={() => setLanguageOpen(false)} aria-label="Fermer" className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => setLanguageOpen(false)}
            className="flex min-h-14 w-full items-center justify-between rounded-2xl border border-border px-4 text-left text-[15px] font-semibold text-primary"
          >
            <span>Français</span>
            <Check className="h-5 w-5" aria-hidden="true" />
          </button>
          <p className="mt-3 text-xs text-muted-foreground">Le français est la seule langue disponible pour le moment.</p>
        </div>
      </RhFormModal>

      {resolvedDetails && (
        <RhProfileSheet
          open={profileSheetOpen}
          onClose={() => setProfileSheetOpen(false)}
          details={resolvedDetails}
          photo={photo}
          profileHref={profileHref}
          canEditPhoto={canEditPhoto}
          onRequestPhotoCrop={() => photoInputRef.current?.click()}
        />
      )}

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
