'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import {
  ArrowDownUp, BadgeCheck, Bell, KeyRound, Monitor, Moon, Palette, Smartphone, Sun, BookUser, CalendarDays, Camera, ChevronRight, ClipboardList, FileLock2, FileSpreadsheet,
  History, Home, Image, LayoutDashboard, LogOut, Mail, MessageCircle, MessageSquare, Newspaper, PenLine, Settings,
  Sparkles, UserCheck, UserRound, UsersRound, WalletCards, FileText,
} from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { useMyRhPhoto } from '@/lib/redaction/rh/my-photo-client';
import type { AccountGroup, AccountIcon, AccountTone } from '@/lib/redaction/rh/account-menu';

/** Les icônes sont désignées par clé : un composant serveur ne peut pas transmettre de fonction. */
const ICONS: Record<AccountIcon, typeof Home> = {
  arrows: ArrowDownUp, badge: BadgeCheck, bell: Bell, book: BookUser, calendar: CalendarDays, camera: Camera, clipboard: ClipboardList,
  lock: FileLock2, sheet: FileSpreadsheet, history: History, home: Home, image: Image, dashboard: LayoutDashboard, mail: Mail,
  chat: MessageCircle, message: MessageSquare, news: Newspaper, pen: PenLine, settings: Settings, sparkles: Sparkles,
  check: UserCheck, user: UserRound, users: UsersRound, wallet: WalletCards, phone: Smartphone, palette: Palette, key: KeyRound,
  document: FileText,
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
          <button key={value} type="button" role="radio" aria-checked={active} title={label} onClick={() => setTheme(value)}
            className={`inline-flex h-7 min-w-8 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold transition-colors ${active ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            <Icon className="h-4 w-4" aria-hidden="true" /><span className="sr-only sm:not-sr-only">{label}</span>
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

export function RhAccountPage({ name, email, badge, profileHref, photoEnabled, photoUrl, notificationCount, groups }: {
  name: string;
  email: string;
  badge: string;
  profileHref: string | null;
  /** Vrai si le compte est lié à une fiche RH (photo disponible). */
  photoEnabled: boolean;
  /** Photo déjà connue (sinon chargée depuis la fiche RH). */
  photoUrl?: string;
  /** Nombre de non-lus déjà connu (sinon chargé côté client). */
  notificationCount?: number;
  groups: AccountGroup[];
}) {
  const router = useRouter();
  const loadedPhoto = useMyRhPhoto(photoEnabled && !photoUrl);
  const photo = photoUrl || loadedPhoto;
  const [loggingOut, setLoggingOut] = useState(false);
  const needsCount = notificationCount === undefined && groups.some((group) => group.items.some((item) => item.counter === 'rh-notifications'));
  const loadedCount = useRhUnreadCount(needsCount);
  const unread = notificationCount ?? loadedCount;

  async function logout() {
    setLoggingOut(true);
    try { await fetchRedaction('/api/redaction/auth/logout', { method: 'POST' }); }
    finally { router.replace('/login'); router.refresh(); }
  }

  const header = <>
    <span className="relative shrink-0">
      {photo
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={photo} alt="" className="h-16 w-16 rounded-full object-cover ring-2 ring-background sm:h-20 sm:w-20" />
        : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary/70 text-lg font-bold text-primary-foreground sm:h-20 sm:w-20">{initials(name)}</span>}
      {profileHref && <span className="absolute -bottom-0.5 -right-0.5 grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-card"><PenLine className="h-3.5 w-3.5" /></span>}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block truncate font-display text-lg font-bold sm:text-xl">{name}</span>
      {email && <span className="mt-0.5 block truncate text-sm text-muted-foreground">{email}</span>}
      <span className="mt-2 inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{badge}</span>
    </span>
    {profileHref && <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />}
  </>;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {profileHref
        ? <Link href={profileHref} className="flex items-center gap-4 rounded-3xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/30">{header}</Link>
        : <div className="flex items-center gap-4 rounded-3xl border border-border bg-card p-5 shadow-sm">{header}</div>}

      {groups.filter((group) => group.items.length > 0).map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2 className="mb-2 px-2 text-[13px] font-bold text-muted-foreground">{group.title}</h2>
          <ul className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
            {group.items.map(({ href, label, text, icon, tone, counter, control }) => {
              const Icon = ICONS[icon];
              const body = <>
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${TONES[tone]}`}><Icon className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{label}</span>
                  {text && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{text}</span>}
                </span>
              </>;
              if (control === 'theme') {
                return <li key={label} id="apparence" className="flex items-center gap-4 border-b border-border/70 px-4 py-3.5 last:border-b-0">{body}<ThemeSegmented /></li>;
              }
              const count = counter === 'rh-notifications' && unread ? unread : 0;
              return (
                <li key={href} className="border-b border-border/70 last:border-b-0">
                  <Link href={href} aria-label={count ? `${label}, ${count > 99 ? 'plus de 99' : count} non lue${count > 1 ? 's' : ''}` : undefined}
                    className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-muted/60 active:bg-muted">
                    {body}
                    {count > 0 && <span aria-hidden="true" className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold tabular-nums text-white">{count > 99 ? '99+' : count}</span>}
                    <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <button type="button" onClick={() => void logout()} disabled={loggingOut}
        className="flex w-full items-center gap-4 rounded-3xl border border-border bg-card px-4 py-3.5 text-left shadow-sm transition-colors hover:bg-red-600/5 disabled:opacity-60">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400"><LogOut className="h-5 w-5" /></span>
        <span className="flex-1 text-[15px] font-semibold text-red-600 dark:text-red-400">{loggingOut ? 'Déconnexion…' : 'Se déconnecter'}</span>
      </button>
    </div>
  );
}
