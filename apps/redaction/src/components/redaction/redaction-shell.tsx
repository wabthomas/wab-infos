'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  BarChart3,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  FileText,
  ChevronsLeft,
  ChevronsRight,
  Home,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageSquare,
  PenLine,
  Settings,
  User,
  UserCheck,
  UserPen,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { SiteLogo } from '@/components/brand/site-logo';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { ManagementBell, ManagementNotificationsContext, useManagementNotifications } from '@/components/redaction/rh/management-bell';
import { MobileTopbarLogoutButton, MyRhTopbarActions } from '@/components/redaction/rh/my-rh-topbar';
import { RhChatFab } from '@/components/redaction/rh/rh-chat-fab';
import { RhMobileHeader } from '@/components/redaction/rh/rh-mobile-header';
import { AdminRhSidebarNav } from '@/components/redaction/rh/admin-rh-sidebar';
import type { RhCapabilities } from '@/lib/redaction/rh/permissions';
import type { RhFlagsMap } from '@/lib/redaction/rh/rh-admin-nav';
import { rhScreenInfo } from '@/lib/redaction/rh/rh-screens';
import { RH_GRADIENT_BAR } from '@/lib/redaction/rh/brand';
import { goBackRh, installNativeBackHandler, noteInAppNavigation, seedParentHistory } from '@/lib/redaction/rh/back-navigation';
import { useMyRhPhoto } from '@/lib/redaction/rh/my-photo-client';
import { RedactionPushBanner } from '@/components/redaction/redaction-push-setup';
import { AppInactivityLock } from '@/components/redaction/app-inactivity-lock';
import {
  RedactionNotificationsBell,
  useRedactionNotifications,
} from '@/components/redaction/redaction-notifications';
import { touchRedactionSession } from '@/lib/redaction/touch-session';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { AiEditorChat, type AiChatAction } from '@/components/redaction/ai-editor-chat';
import { WabAiAvatar } from '@/components/redaction/wab-ai-avatar';
import { useToast } from '@/components/ui/toast';
import { storePendingAiActions } from '@/lib/redaction/ai-pending-actions';
import {
  SIDEBAR_COOKIE,
  SIDEBAR_WIDTH_COLLAPSED,
  SIDEBAR_WIDTH_EXPANDED,
} from '@/lib/redaction/sidebar-pref';

export type NavIcon = typeof Home;

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  exact?: boolean;
  badge?: 'drafts' | 'comments';
  /** Onglet « Vous » : affiche la photo du compte à la place de l’icône. */
  avatar?: boolean;
}

const NAV_MAIN: NavItem[] = [
  { href: '/', label: 'Accueil', icon: Home, exact: true },
  { href: '/articles', label: 'Articles', icon: FileText, badge: 'drafts' },
  { href: '/comments', label: 'Commentaires', icon: MessageSquare, badge: 'comments' },
  { href: '/stats', label: 'Statistiques', icon: BarChart3 },
];

const NAV_ADMIN: NavItem[] = [
  { href: '/rh', label: 'Ressources humaines', icon: Users },
  { href: '/newsletter', label: 'Newsletter', icon: Mail },
  { href: '/parametres', label: 'Paramètres', icon: Settings },
];

const MOBILE_NAV: NavItem[] = [
  { href: '/', label: 'Accueil', icon: Home, exact: true },
  { href: '/articles', label: 'Articles', icon: FileText, badge: 'drafts' },
  { href: '/comments', label: 'Commentaires', icon: MessageSquare, badge: 'comments' },
  { href: '/stats', label: 'Stats', icon: BarChart3 },
  // L’onglet Profil affiche la photo du compte (comme « Vous » côté RH) ; les e-mails
  // (newsletter) vivent désormais dans Réglages (/parametres), plus dans la barre basse.
  { href: '/profil', label: 'Profil', icon: User, avatar: true },
];

/** Barre mobile contextuelle : gestion RH. */
export const RH_MOBILE_ADMIN: NavItem[] = [
  { href: '/rh', label: 'RH', icon: LayoutDashboard, exact: true },
  { href: '/rh/equipe', label: 'Équipe', icon: Users },
  { href: '/rh/presence', label: 'Présence', icon: UserCheck },
  { href: '/rh/remunerations', label: 'Paiement', icon: ArrowDownUp },
  { href: '/rh/plus', label: 'Vous', icon: User, avatar: true },
];

/** Barre mobile contextuelle : espace RH personnel. */
export const RH_MOBILE_MY: NavItem[] = [
  { href: '/mon-rh', label: 'Mon RH', icon: LayoutDashboard, exact: true },
  { href: '/mon-rh/presence', label: 'Présence', icon: UserCheck },
  { href: '/mon-rh/prestations', label: 'Prestations', icon: ClipboardList },
  { href: '/mon-rh/remunerations', label: 'Paiement', icon: ArrowDownUp },
  { href: '/mon-rh/plus', label: 'Vous', icon: User, avatar: true },
];

function isWritingPage(pathname: string): boolean {
  return pathname === '/nouveau' || /\/articles\/[^/]+\/edit$/.test(pathname);
}

function isNavActive(pathname: string, href: string, exact?: boolean): boolean {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getDesktopPageTitle(pathname: string): { title: string; eyebrow: string } {
  if (pathname === '/') return { title: 'Tableau de bord', eyebrow: 'Vue d’ensemble' };
  if (pathname === '/articles' || pathname.startsWith('/articles/'))
    return { title: 'Articles', eyebrow: 'Contenus' };
  if (pathname === '/comments') return { title: 'Commentaires', eyebrow: 'Modération' };
  if (pathname === '/stats') return { title: 'Statistiques', eyebrow: 'Audience' };
  if (pathname === '/profil/modifier') return { title: 'Modifier le profil', eyebrow: 'Mon compte' };
  if (pathname === '/profil' || pathname.startsWith('/profil/'))
    return { title: 'Profil', eyebrow: 'Mon compte' };
  if (pathname === '/parametres') return { title: 'Paramètres du site', eyebrow: 'Administration' };
  if (pathname === '/compta' || pathname.startsWith('/compta/')) return { title: 'Comptabilité', eyebrow: 'Gestion RH' };
  if (pathname === '/rh' || pathname.startsWith('/rh/')) return { title: 'Ressources humaines', eyebrow: 'Administration' };
  if (pathname === '/newsletter') return { title: 'Newsletter', eyebrow: 'Administration' };
  if (pathname === '/nouveau') return { title: 'Nouvel article', eyebrow: 'Rédaction' };
  return { title: 'Rédaction', eyebrow: 'Wab-infos' };
}

function formatBadge(count: number, max = 99): string {
  if (count <= 0) return '';
  return count > max ? `${max}+` : String(count);
}

function initialsOf(name?: string): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'W';
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function AiFab({ onOpen, className }: { onOpen: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'fixed z-50 flex items-center justify-center rounded-full bg-transparent p-0 shadow-lg shadow-primary/25 ring-2 ring-background transition-transform hover:scale-105 active:scale-95',
        className
      )}
      aria-label="Ouvrir Wab Ai"
      title="Wab Ai — assistant de rédaction"
    >
      <WabAiAvatar size="md" className="pointer-events-none" />
    </button>
  );
}

interface RedactionShellProps {
  children: React.ReactNode;
  authorName?: string;
  avatarUrl?: string;
  isSuperAdmin?: boolean;
  initialPendingComments?: number;
  initialSidebarCollapsed?: boolean;
  managementNotificationsEnabled?: boolean;
  rhOnly?: boolean;
  rhAccess?: boolean;
  rhAdmin?: boolean;
  rhCapabilities?: RhCapabilities | null;
  rhFlags?: Partial<RhFlagsMap> | null;
}

function Avatar({ name, src, size = 36 }: { name?: string; src?: string; size?: number }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover ring-2 ring-background"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary/70 text-xs font-bold text-primary-foreground ring-2 ring-background"
      style={{ width: size, height: size }}
    >
      {initialsOf(name)}
    </span>
  );
}

/** Barre basse flottante des espaces RH : position (au-dessus de la zone gestuelle) et capsule arrondie. */
export const RH_FLOATING_NAV_POSITION = 'inset-x-6 bottom-[max(0.75rem,env(safe-area-inset-bottom))]';
export const RH_FLOATING_NAV_BAR = 'mx-auto flex w-full max-w-[21.5rem] items-center gap-1 rounded-[50px] border border-primary/20 bg-background/95 p-1.5 shadow-[0_18px_40px_-8px_rgba(15,23,42,0.55),0_8px_18px_-6px_rgba(15,23,42,0.3)] ring-1 ring-black/[0.04] backdrop-blur-xl supports-[backdrop-filter]:bg-background/80 dark:shadow-[0_18px_42px_-8px_rgba(0,0,0,0.85)] dark:ring-white/[0.06]';
/** Barre basse éditoriale : même capsule flottante que la RH, harmonisée dynamiquement sur le thème actif. */
export const EDITORIAL_NAV_BAR = 'wab-hero-gradient mx-auto flex w-full max-w-[21.5rem] items-center gap-1 rounded-[50px] p-1.5 shadow-[0_18px_40px_-8px_rgba(15,23,42,0.65),0_8px_18px_-6px_rgba(15,23,42,0.38)] ring-1 ring-white/15';

export function MobileNavItem({
  href,
  label,
  icon: Icon,
  active,
  badgeCount,
  floating = false,
  avatarSrc,
  gradient = false,
}: {
  href: string;
  label: string;
  icon: NavIcon;
  active: boolean;
  badgeCount?: number;
  /** Barre flottante arrondie (espaces RH). */
  floating?: boolean;
  /** Photo affichée à la place de l’icône (onglet « Vous » ou « Profil »). */
  avatarSrc?: string;
  /** Barre éditoriale au dégradé de la charte : onglets clairs sur fond rouge-bleu. */
  gradient?: boolean;
}) {
  const badge = formatBadge(badgeCount ?? 0, 9);
  return (
    <Link
      href={href}
      prefetch
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 transition-colors',
        floating ? 'rounded-[42px] py-2.5' : 'rounded-xl py-2',
        gradient
          ? active
            ? 'bg-white/20 text-white shadow-sm'
            : 'text-white/75 hover:bg-white/10 hover:text-white'
          : active
            ? 'bg-primary/10 text-primary'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
      )}
    >
      {avatarSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarSrc} alt="" className={cn('h-6 w-6 shrink-0 rounded-full object-cover', gradient ? (active ? 'ring-2 ring-white' : 'ring-1 ring-white/40') : active ? 'ring-2 ring-primary' : 'ring-1 ring-border')} />
      ) : (
        <Icon className="h-5 w-5 shrink-0" />
      )}
      <span className="max-w-full truncate text-center text-[10px] font-semibold leading-none">
        {label}
      </span>
      {badge ? (
        <span className={cn('absolute right-0 top-0 flex h-4 min-w-4 -translate-y-0.5 translate-x-0.5 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white', gradient && 'ring-2 ring-white/85')}>
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

function SidebarNavItem({
  item,
  active,
  collapsed,
  badgeCount,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  badgeCount?: number;
}) {
  const Icon = item.icon;
  const badge = formatBadge(badgeCount ?? 0);
  return (
    <Link
      href={item.href}
      prefetch
      aria-label={collapsed ? item.label : undefined}
      className={cn(
        'group relative flex h-11 items-center rounded-xl text-sm font-medium transition-colors',
        collapsed ? 'justify-center px-0' : 'gap-3 px-3',
        active
          ? 'bg-white/15 text-white shadow-sm'
          : 'text-white/70 hover:bg-white/10 hover:text-white'
      )}
    >
      {active ? (
        <span className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-white" />
      ) : null}
      <span className="relative flex shrink-0 items-center justify-center">
        <Icon className="h-5 w-5" />
        {collapsed && badge ? (
          <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white ring-2 ring-[#9e172e]">
            {formatBadge(badgeCount ?? 0, 9)}
          </span>
        ) : null}
      </span>
      {!collapsed ? <span className="flex-1 truncate">{item.label}</span> : null}
      {!collapsed && badge ? (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1.5 text-[10px] font-bold text-primary">
          {badge}
        </span>
      ) : null}
      {collapsed ? (
        <span
          role="tooltip"
          className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-semibold text-background opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {item.label}
          {badge ? ` (${badge})` : ''}
        </span>
      ) : null}
    </Link>
  );
}

function RedactionSidebar({
  pathname,
  isSuperAdmin,
  rhOnly = false,
  rhAccess = false,
  rhAdmin = false,
  rhCapabilities,
  rhFlags,
  draftCount,
  pendingComments,
  collapsed,
  onToggle,
  onExpand,
}: {
  pathname: string;
  isSuperAdmin: boolean;
  rhOnly?: boolean;
  rhAccess?: boolean;
  rhAdmin?: boolean;
  rhCapabilities?: RhCapabilities | null;
  rhFlags?: Partial<RhFlagsMap> | null;
  draftCount: number;
  pendingComments: number;
  collapsed: boolean;
  onToggle: () => void;
  onExpand: () => void;
}) {
  const inRh = pathname === '/rh' || pathname.startsWith('/rh/');
  const inCompta = pathname === '/compta' || pathname.startsWith('/compta/');
  const useRhSidebar = inRh || (inCompta && (rhAdmin || isSuperAdmin));
  const badgeFor = (item: NavItem) =>
    item.badge === 'drafts' ? draftCount : item.badge === 'comments' ? pendingComments : 0;

  return (
    <aside
      className="redaction-sidebar redaction-sidebar--gradient hidden shrink-0 flex-col border-r border-white/10 text-white transition-[width] duration-200 ease-out lg:flex"
      style={{ width: 'var(--redaction-sidebar-w)' }}
    >
      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b border-white/10',
          collapsed ? 'justify-center px-2' : 'gap-3 px-4'
        )}
      >
        <Link
          href={useRhSidebar ? '/rh' : '/'}
          className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-md shadow-black/20"
          aria-label={useRhSidebar ? 'Accueil RH' : 'Tableau de bord'}
        ><img src="/logo.png" alt="Wab-infos" className="h-full w-full object-contain" /></Link>
        {!collapsed ? (
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-white/75">Wab-infos</p>
            <p className="truncate font-display text-base font-bold leading-tight text-white">
              {useRhSidebar ? 'Ressources humaines' : 'Rédaction'}
            </p>
          </div>
        ) : null}
      </div>

      <nav
        className={cn(
          'flex flex-1 flex-col gap-1 p-3',
          collapsed ? 'overflow-visible' : 'overflow-y-auto'
        )}
        aria-label={useRhSidebar ? 'Navigation RH' : 'Navigation rédaction'}
      >
        {useRhSidebar ? (
          <AdminRhSidebarNav
            pathname={pathname}
            collapsed={collapsed}
            rhOnly={rhOnly}
            rhAccess={rhAccess}
            isSuperAdmin={isSuperAdmin}
            capabilities={rhCapabilities}
            flags={rhFlags}
            onExpandSidebar={onExpand}
          />
        ) : (
          <>
            {!collapsed ? (
              <p className="px-3 pb-1 pt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
                Menu
              </p>
            ) : null}
            {NAV_MAIN.map((item) => (
              <SidebarNavItem
                key={item.href}
                item={item}
                collapsed={collapsed}
                active={isNavActive(pathname, item.href, item.exact)}
                badgeCount={badgeFor(item)}
              />
            ))}

            {(rhAccess || rhAdmin) ? (
              <>
                {collapsed ? (
                  <span className="mx-auto my-2 h-px w-8 bg-border" aria-hidden />
                ) : (
                  <p className="px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground/80">
                    RH
                  </p>
                )}
                {rhAdmin && !isSuperAdmin ? (
                  <SidebarNavItem item={{ href: '/rh', label: 'Ressources humaines', icon: Users }} collapsed={collapsed} active={isNavActive(pathname, '/rh')} />
                ) : null}
                {rhAccess ? (
                  <SidebarNavItem item={{ href: '/mon-rh', label: 'Mon espace RH', icon: UserCheck, exact: true }} collapsed={collapsed} active={isNavActive(pathname, '/mon-rh', true)} />
                ) : null}
              </>
            ) : null}

            {isSuperAdmin ? (
              <>
                {collapsed ? (
                  <span className="mx-auto my-2 h-px w-8 bg-white/15" aria-hidden />
                ) : (
                  <p className="px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
                    Administration
                  </p>
                )}
                {isSuperAdmin && <SidebarNavItem item={{ href: '/mon-rh/chat', label: 'Chat RH', icon: MessageSquare }} collapsed={collapsed} active={isNavActive(pathname, '/mon-rh/chat')} />}
                {NAV_ADMIN.map((item) => (
                  <SidebarNavItem
                    key={item.href}
                    item={item}
                    collapsed={collapsed}
                    active={isNavActive(pathname, item.href, item.exact)}
                  />
                ))}
              </>
            ) : null}
          </>
        )}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-3">
        <button
          type="button"
          onClick={onToggle}
          className={cn(
            'flex h-10 w-full items-center rounded-xl text-sm font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white',
            collapsed ? 'justify-center' : 'gap-3 px-3'
          )}
          aria-label={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
          title={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
        >
          {collapsed ? (
            <ChevronsRight className="h-5 w-5" />
          ) : (
            <>
              <ChevronsLeft className="h-5 w-5" />
              <span>Réduire</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}

function ProfileMenu({
  authorName,
  avatarUrl,
  isSuperAdmin,
  rhOnly = false,
}: {
  authorName?: string;
  avatarUrl?: string;
  isSuperAdmin: boolean;
  rhOnly?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function logout() {
    setLoggingOut(true);
    try {
      await fetchRedaction('/api/redaction/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  const roleLabel = rhOnly ? 'Collaborateur RH' : isSuperAdmin ? 'Administrateur' : 'Rédacteur';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'flex h-11 items-center gap-2 rounded-full border border-transparent p-1 transition-colors hover:border-border hover:bg-muted',
          open && 'border-border bg-muted'
        )}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={authorName ? `${authorName}, ${roleLabel}` : 'Profil'}
        title={authorName ?? 'Profil'}
      >
        <Avatar name={authorName} src={avatarUrl} size={34} />
        <ChevronDown
          className={cn('hidden h-4 w-4 text-muted-foreground transition-transform lg:block', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-border bg-card shadow-xl shadow-black/10"
        >
          <div className="flex items-center gap-3 border-b border-border px-4 py-3.5">
            <Avatar name={authorName} src={avatarUrl} size={40} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{authorName ?? 'Éditeur'}</p>
              <p className="text-xs text-muted-foreground">{roleLabel}</p>
            </div>
          </div>
          {!rhOnly && <div className="p-1.5">
            <Link
              href="/profil"
              role="menuitem"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-muted"
            >
              <User className="h-4 w-4 text-muted-foreground" />
              Voir le profil
            </Link>
            <Link
              href="/profil/modifier"
              role="menuitem"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-muted"
            >
              <UserPen className="h-4 w-4 text-muted-foreground" />
              Modifier le profil
            </Link>
          </div>}
          <div className="border-t border-border p-1.5">
            <button
              type="button"
              role="menuitem"
              disabled={loggingOut}
              onClick={() => void logout()}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-600/10 disabled:opacity-60 dark:text-red-400"
            >
              <LogOut className="h-4 w-4" />
              {loggingOut ? 'Déconnexion…' : 'Déconnexion'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DesktopTopbar({
  pathname,
  summary,
  managementNotifications,
  authorName,
  avatarUrl,
  isSuperAdmin,
  collapsed,
  onToggleSidebar,
  rhOnly = false,
  rhAdmin = false,
}: {
  pathname: string;
  summary: ReturnType<typeof useRedactionNotifications>;
  managementNotifications: ReturnType<typeof useManagementNotifications>;
  authorName?: string;
  avatarUrl?: string;
  isSuperAdmin: boolean;
  collapsed: boolean;
  onToggleSidebar: () => void;
  rhOnly?: boolean;
  rhAdmin?: boolean;
}) {
  const inRh = pathname === '/rh' || pathname.startsWith('/rh/');
  const inCompta = pathname === '/compta' || pathname.startsWith('/compta/');
  const rhScreen = inRh ? rhScreenInfo(pathname) : null;
  const { title, eyebrow } = rhOnly && !inRh && !inCompta
    ? { title: 'Espace RH', eyebrow: 'Ressources humaines' }
    : inRh
      ? { title: rhScreen?.title ?? 'Ressources humaines', eyebrow: 'Gestion RH' }
      : getDesktopPageTitle(pathname);
  const canToggleSidebar = !rhOnly || ((inRh || inCompta) && rhAdmin);
  return (
    <header className="redaction-desktop-topbar relative z-40 hidden h-16 shrink-0 items-center gap-4 border-b border-border bg-card/80 px-6 backdrop-blur supports-[backdrop-filter]:bg-card/70 lg:flex">
      {canToggleSidebar && <button
        type="button"
        onClick={onToggleSidebar}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        aria-label={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
        title={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
      >
        {collapsed ? <ChevronsRight className="h-5 w-5" /> : <ChevronsLeft className="h-5 w-5" />}
      </button>}
      <div className="min-w-0 flex-1">
        <p className={cn('text-[11px] font-bold text-primary', !inRh && !inCompta && 'text-[10px] uppercase tracking-[0.16em]')}>{eyebrow}</p>
        <h1 className="truncate font-display text-lg font-bold leading-tight">{title}</h1>
      </div>

      <div className="flex items-center gap-2">
        {!rhOnly && <RedactionNotificationsBell summary={summary} />}
        <ThemeToggle className="h-10 w-10 rounded-full border-transparent bg-transparent shadow-none hover:border-border" />
        {!rhOnly && !inRh && !inCompta && <Link
          href="/nouveau"
          className="ml-1 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground shadow-md shadow-primary/20 transition hover:brightness-105 active:scale-[0.98]"
        >
          <PenLine className="h-4 w-4" />
          Nouvel article
        </Link>}
        {!rhOnly && <span className="mx-1 h-6 w-px bg-border" aria-hidden />}
        <ProfileMenu authorName={authorName} avatarUrl={avatarUrl} isSuperAdmin={isSuperAdmin} rhOnly={rhOnly} />
      </div>
    </header>
  );
}

export function RedactionShell({
  children,
  authorName,
  avatarUrl,
  isSuperAdmin = false,
  initialPendingComments = 0,
  initialSidebarCollapsed = false,
  managementNotificationsEnabled = false,
  rhOnly = false,
  rhAccess = false,
  rhAdmin = false,
  rhCapabilities,
  rhFlags,
}: RedactionShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const writing = isWritingPage(pathname);
  const summary = useRedactionNotifications(60_000, !rhOnly);
  const managementNotifications = useManagementNotifications(managementNotificationsEnabled);
  const [pendingComments, setPendingComments] = useState(initialPendingComments);
  const [collapsed, setCollapsed] = useState(initialSidebarCollapsed);
  const [aiOpen, setAiOpen] = useState(false);
  const [chatConversation, setChatConversation] = useState(false);
  const [chatFromRh, setChatFromRh] = useState(false);

  /** Hors éditeur : une proposition d'article s'ouvre dans un nouveau brouillon. */
  const handleAiActions = useCallback(
    (actions: AiChatAction[]) => {
      if (!actions.length) return;
      storePendingAiActions(actions);
      setAiOpen(false);
      toast.success('Wab Ai', 'Ouverture de la proposition dans l’éditeur…');
      router.push('/nouveau');
    },
    [router, toast]
  );
  const draftCount = summary.draftCount;
  const effectivePending = summary.pendingComments || pendingComments;
  // Barre mobile contextuelle : le module RH remplace les onglets éditoriaux.
  const inRh = pathname === '/rh' || pathname.startsWith('/rh/');
  const inCompta = pathname === '/compta' || pathname.startsWith('/compta/');
  const inMyRh = pathname === '/mon-rh' || pathname.startsWith('/mon-rh/');
  const inChat = pathname === '/mon-rh/chat';
  const inProfile = pathname === '/profil';
  const editorialSubPage =
    pathname === '/articles'
      ? { title: 'Articles' }
      : pathname === '/comments'
        ? { title: 'Commentaires' }
        : pathname === '/stats'
          ? { title: 'Statistiques' }
          : null;
  const inMyRhHome = pathname === '/mon-rh';
  // Accueil Gestion RH : bandeau en dégradé dans la page (révision 4, D), comme l’accueil collaborateur.
  const inRhHome = pathname === '/rh';
  // Écrans RH (révision 3) : titre et flèche par écran, barre basse seulement sur l’accueil, « Vous » et ses onglets.
  const rhScreen = rhScreenInfo(pathname);
  // Tous les écrans RH sauf les accueils ont leur barre de titre ; « Mon compte » sans flèche (révision 4, B).
  const rhSubHeader = !!rhScreen && !rhScreen.home && !inChat;
  const rhBarHidden = !!rhScreen && !rhScreen.showBar;
  const chatReturnToRh = inChat && ((!rhAccess && (rhAdmin || isSuperAdmin)) || chatFromRh);
  const rhParentRef = useRef<string | null>(null);
  rhParentRef.current = chatReturnToRh ? '/rh' : (rhScreen?.parent ?? null);
  const firstPathname = useRef(pathname);
  useEffect(() => {
    // Premier écran : la page parente est insérée dans l’historique (notification, rechargement).
    const firstScreen = rhScreenInfo(firstPathname.current);
    const initialFromRh = firstPathname.current === '/mon-rh/chat' && (
      (!rhAccess && (rhAdmin || isSuperAdmin)) ||
      new URLSearchParams(window.location.search).get('from') === 'rh'
    );
    seedParentHistory(initialFromRh ? '/rh' : (firstScreen?.parent ?? null));
    return installNativeBackHandler(() => rhParentRef.current, (href) => router.push(href));
  }, [router, rhAccess, rhAdmin, isSuperAdmin]);
  useEffect(() => {
    if (!inChat) { setChatFromRh(false); return; }
    setChatFromRh(new URLSearchParams(window.location.search).get('from') === 'rh');
  }, [inChat, pathname]);
  useEffect(() => { if (pathname !== firstPathname.current) noteInAppNavigation(); }, [pathname]);
  useEffect(() => { if (inRh || inMyRh) setAiOpen(false); }, [inRh, inMyRh]);
  const mobileNav: NavItem[] = inRh ? RH_MOBILE_ADMIN : inMyRh ? RH_MOBILE_MY : MOBILE_NAV;
  // Espaces RH : barre basse flottante arrondie, onglet « Vous » avec la photo de la fiche RH (sinon l’avatar auteur).
  const floatingNav = inRh || inMyRh;
  const rhPhoto = useMyRhPhoto(floatingNav);
  const accountPhoto = rhPhoto || avatarUrl || '';
  useEffect(() => {
    if (!inChat) { setChatConversation(false); return; }
    const onView = (event: Event) => setChatConversation((event as CustomEvent<string>).detail === 'conversation');
    window.addEventListener('rh-chat-view', onView);
    return () => window.removeEventListener('rh-chat-view', onView);
  }, [inChat]);

  const toggleSidebar = useCallback(() => {
    setCollapsed((value) => {
      const next = !value;
      document.cookie = `${SIDEBAR_COOKIE}=${next ? '1' : '0'}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }, []);

  const expandSidebar = useCallback(() => {
    setCollapsed(false);
    document.cookie = `${SIDEBAR_COOKIE}=0; path=/; max-age=31536000; samesite=lax`;
  }, []);

  useEffect(() => {
    if (summary.pendingComments > 0 || summary.draftCount >= 0) {
      setPendingComments(summary.pendingComments);
    }
  }, [summary.pendingComments, summary.draftCount]);

  useEffect(() => {
    void touchRedactionSession();
    const interval = window.setInterval(() => void touchRedactionSession(), 10 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void touchRedactionSession();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    document.getElementById('redaction-main-scroll')?.scrollTo({ top: 0 });
  }, [pathname]);

  const rootStyle = {
    '--redaction-sidebar-w': `${collapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED}px`,
  } as React.CSSProperties;

  const sidebar = (
    <RedactionSidebar
      pathname={pathname}
      isSuperAdmin={isSuperAdmin}
      rhOnly={rhOnly}
      rhAccess={rhAccess}
      rhAdmin={rhAdmin}
      rhCapabilities={rhCapabilities}
      rhFlags={rhFlags}
      draftCount={draftCount}
      pendingComments={effectivePending}
      collapsed={collapsed}
      onToggle={toggleSidebar}
      onExpand={expandSidebar}
    />
  );

  if (writing) {
    return (
      <div
        className="redaction-shell-root flex h-[100dvh] max-h-[100dvh] overflow-hidden bg-background"
        style={rootStyle}
      >
        {sidebar}
        <div
          key={pathname}
          className="wab-page-fade-in fixed inset-0 z-50 flex min-w-0 flex-col overflow-hidden bg-background lg:static lg:z-auto lg:flex-1"
        >
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      className="redaction-shell-root flex h-[100dvh] max-h-[100dvh] overflow-hidden bg-background"
      style={rootStyle}
    >
      {(!rhOnly || ((inRh || inCompta) && rhAdmin)) && sidebar}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {inProfile && <RhMobileHeader
          title="Profil"
          onBack={() => goBackRh('/', (href) => router.push(href))}
          actions={<MobileTopbarLogoutButton />}
        />}
        {editorialSubPage && <RhMobileHeader
          title={editorialSubPage.title}
          onBack={() => goBackRh('/', (href) => router.push(href))}
          actions={!rhOnly ? <RedactionNotificationsBell summary={summary} /> : undefined}
        />}
        {rhSubHeader && rhScreen && <RhMobileHeader
          title={rhScreen.title}
          onBack={rhScreen.showBack ? () => goBackRh(rhScreen.parent, (href) => router.push(href)) : undefined}
          actions={
            pathname === '/mon-rh/plus' || pathname === '/rh/plus'
              ? <MobileTopbarLogoutButton />
              : inMyRh
                ? <MyRhTopbarActions bellOnly />
                : <ManagementBell state={managementNotifications} />
          }
        />}
        <header className={cn('redaction-mobile-header z-40 shrink-0 border-b border-border bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 pt-[max(0.75rem,env(safe-area-inset-top))] lg:hidden', inChat && `border-transparent ${RH_GRADIENT_BAR} text-white`, inChat && chatConversation && 'hidden', inProfile && 'hidden', Boolean(editorialSubPage) && 'hidden', inMyRhHome && 'hidden', inRhHome && 'hidden', rhSubHeader && 'hidden')}>
            <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
              {inChat ? <div className="flex min-w-0 items-center gap-2">
                {chatReturnToRh ? (
                  <Link href="/rh" aria-label="Retour à l’accueil RH" className="-ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-white/15"><ArrowLeft className="h-5 w-5" /></Link>
                ) : (
                  <Link href="/mon-rh" aria-label="Retour à mon espace RH" className="-ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-white/15"><ArrowLeft className="h-5 w-5" /></Link>
                )}
                <span className="truncate font-display text-lg font-bold">Chat RH</span>
              </div> : (inRh || inMyRh) ? <div className="min-w-0">
                <p className="text-xs font-bold tracking-[0.04em] text-primary">
                  Espace RH
                </p>
                <p className="truncate font-display text-sm font-bold">{authorName ?? 'Wab-infos'}</p>
              </div> : <Link href="/" className="flex items-center" aria-label="WAB Rédaction">
                <SiteLogo variant="color" className="h-8 w-auto" priority />
              </Link>}
            <div className="flex items-center gap-1">
              {inChat ? null : inMyRh ? <>
                <ThemeToggle className="h-10 w-10 rounded-full border-transparent bg-transparent shadow-none hover:border-border" />
                <MyRhTopbarActions />
              </> : inRh ? <>
                <ThemeToggle className="h-10 w-10 rounded-full border-transparent bg-transparent shadow-none hover:border-border" />
                <ManagementBell state={managementNotifications} />
                {rhOnly ? <MyRhTopbarActions /> : <ProfileMenu authorName={authorName} avatarUrl={avatarUrl} isSuperAdmin={isSuperAdmin} />}
              </> : <>
                {!rhOnly && <RedactionNotificationsBell summary={summary} />}
              </>}
            </div>
          </div>
        </header>

        <DesktopTopbar
          pathname={pathname}
          summary={summary}
          managementNotifications={managementNotifications}
          authorName={authorName}
          avatarUrl={avatarUrl}
          isSuperAdmin={isSuperAdmin}
          collapsed={collapsed}
          onToggleSidebar={toggleSidebar}
          rhOnly={rhOnly}
          rhAdmin={rhAdmin}
        />

        <main
          style={(inRh || inMyRh) && !inChat ? { paddingBottom: 'var(--wab-ime-bottom, 0px)' } : undefined}
          id="redaction-main-scroll"
          className="redaction-main-scroll min-h-0 w-full flex-1 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch]"
        >
          <div
            key={pathname}
            className={cn(
              'wab-page-fade-in mx-auto w-full px-4 py-4 lg:px-8 lg:py-8 lg:pb-10',
              // La barre basse est flottante partout : contenu assez bas pour ne rien masquer.
              rhBarHidden ? 'pb-[calc(1.5rem+env(safe-area-inset-bottom))]' : 'pb-[calc(7rem+env(safe-area-inset-bottom))]',
              pathname === '/parametres' || inRh || inCompta ? 'lg:max-w-[1400px]' : 'lg:max-w-6xl',
              inChat && 'max-lg:px-0 max-lg:py-0 max-lg:pb-0'
            )}
          >
            <div className={inChat ? 'hidden lg:block' : ''}><RedactionPushBanner rhOnly={rhOnly} /></div>
            <ManagementNotificationsContext.Provider value={managementNotifications}>{children}</ManagementNotificationsContext.Provider>
          </div>
        </main>

        {!rhOnly && !inRh && !inMyRh && <Link
          href="/nouveau"
          className="fixed bottom-[calc(6.25rem+env(safe-area-inset-bottom))] right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform active:scale-95 lg:hidden"
          aria-label="Écrire un article"
        >
          <PenLine className="h-6 w-6" />
        </Link>}

        {!rhOnly && !inRh && !inMyRh && !aiOpen ? (
          <>
            {/* Mobile : au-dessus du bouton « Rédiger » (h-14 + 0.75rem d'écart), lui-même au-dessus de la barre flottante. */}
            <AiFab
              onOpen={() => setAiOpen(true)}
              className="bottom-[calc(10.5rem+env(safe-area-inset-bottom))] right-5 h-12 w-12 lg:hidden"
            />
            <AiFab
              onOpen={() => setAiOpen(true)}
              className="bottom-6 right-6 hidden h-14 w-14 lg:flex"
            />
          </>
        ) : null}

        {/* Bulle Chat RH : partout dans la rédaction pour un compte qui a accès au chat (super-admin compris). */}
        {!inChat && !rhOnly && <RhChatFab enabled={rhAccess || isSuperAdmin} stacked={!inRh && !inMyRh} />}

        <AiEditorChat
          open={aiOpen && !inRh && !inMyRh}
          onClose={() => setAiOpen(false)}
          article={{}}
          onActions={handleAiActions}
        />

        <nav className={`${inChat ? 'hidden' : ''} redaction-mobile-nav fixed z-40 lg:hidden ${rhBarHidden ? 'hidden' : ''} ${RH_FLOATING_NAV_POSITION}`}>
          <div className={floatingNav ? RH_FLOATING_NAV_BAR : EDITORIAL_NAV_BAR}>
            {mobileNav.map((item) => (
              <MobileNavItem
                key={item.href}
                href={item.href}
                label={item.label}
                icon={item.icon}
                floating
                gradient={!floatingNav}
                avatarSrc={item.avatar ? accountPhoto || undefined : undefined}
                active={isNavActive(pathname, item.href, item.exact)}
                badgeCount={
                  item.badge === 'drafts'
                    ? draftCount
                    : item.badge === 'comments'
                      ? effectivePending
                      : 0
                }
              />
            ))}
          </div>
        </nav>
      </div>
      <AppInactivityLock />
    </div>
  );
}
