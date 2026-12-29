'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  BookOpen,
  Briefcase,
  Calculator,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  ClipboardList,
  FileLock2,
  FileSpreadsheet,
  FileText,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  MessageCircle,
  MessageSquare,
  Scale,
  Settings,
  UserCheck,
  UsersRound,
  WalletCards,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RhCapabilities } from '@/lib/redaction/rh/permissions';
import {
  buildAdminRhNavStructure,
  isRhAdminNavActive,
  type AdminRhGroup,
  type AdminRhIconKey,
  type AdminRhSubItem,
  type RhFlagsMap,
} from '@/lib/redaction/rh/rh-admin-nav';

const ICONS: Record<AdminRhIconKey, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  users: UsersRound,
  clipboard: ClipboardList,
  check: UserCheck,
  calendar: CalendarDays,
  book: BookOpen,
  wallet: WalletCards,
  arrows: ArrowDownUp,
  history: History,
  file: FileText,
  spreadsheet: FileSpreadsheet,
  lock: FileLock2,
  image: ImageIcon,
  chat: MessageCircle,
  message: MessageSquare,
  settings: Settings,
  user: CircleUserRound,
  calculator: Calculator,
  scale: Scale,
  briefcase: Briefcase,
};

function RhDirectLink({
  item,
  active,
  collapsed,
}: {
  item: AdminRhSubItem;
  active: boolean;
  collapsed: boolean;
}) {
  const Icon = ICONS[item.icon];
  return (
    <Link
      href={item.href}
      prefetch
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={cn(
        'group relative flex h-10 items-center rounded-xl text-[13px] font-medium transition-colors',
        collapsed ? 'justify-center px-0' : 'gap-2.5 px-3',
        active
          ? 'bg-white/15 text-white shadow-sm'
          : 'text-white/75 hover:bg-white/10 hover:text-white',
      )}
    >
      {active ? (
        <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-white" />
      ) : null}
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed ? <span className="flex-1 truncate">{item.label}</span> : null}
      {collapsed ? (
        <span
          role="tooltip"
          className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-semibold text-background opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {item.label}
        </span>
      ) : null}
    </Link>
  );
}

function RhCollapsibleGroup({
  group,
  pathname,
  collapsed,
  isOpen,
  onToggle,
  onExpandAndOpen,
}: {
  group: AdminRhGroup;
  pathname: string;
  collapsed: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onExpandAndOpen: () => void;
}) {
  const Icon = ICONS[group.icon];
  const hasActiveChild = group.items.some((item) => isRhAdminNavActive(pathname, item.href, item.exact));

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onExpandAndOpen}
        aria-label={group.label}
        className={cn(
          'group relative flex h-10 w-full items-center justify-center rounded-xl text-[13px] font-medium transition-colors',
          hasActiveChild
            ? 'bg-white/15 text-white shadow-sm'
            : 'text-white/75 hover:bg-white/10 hover:text-white',
        )}
      >
        {hasActiveChild ? (
          <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-white" />
        ) : null}
        <Icon className="h-4 w-4 shrink-0" />
        <span
          role="tooltip"
          className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-semibold text-background opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {group.label}
        </span>
      </button>
    );
  }

  return (
    <div className="space-y-0.5">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className={cn(
          'flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-semibold transition-colors',
          hasActiveChild && !isOpen
            ? 'bg-white/15 text-white shadow-sm'
            : hasActiveChild
              ? 'text-white hover:bg-white/10'
              : 'text-white/80 hover:bg-white/10 hover:text-white',
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{group.label}</span>
        {isOpen ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-white/70" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-white/70" />
        )}
      </button>

      {isOpen && (
        <div className="ml-4 space-y-0.5 border-l border-white/15 pl-2.5 py-0.5">
          {group.items.map((item) => {
            const SubIcon = ICONS[item.icon];
            const active = isRhAdminNavActive(pathname, item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors',
                  active
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-white/70 hover:bg-white/10 hover:text-white',
                )}
              >
                <SubIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AdminRhSidebarNav({
  pathname,
  collapsed,
  rhOnly = false,
  rhAccess = false,
  isSuperAdmin = false,
  capabilities,
  flags,
  onExpandSidebar,
}: {
  pathname: string;
  collapsed: boolean;
  rhOnly?: boolean;
  rhAccess?: boolean;
  isSuperAdmin?: boolean;
  capabilities?: RhCapabilities | null;
  flags?: Partial<RhFlagsMap> | null;
  onExpandSidebar?: () => void;
}) {
  const nav = useMemo(
    () => buildAdminRhNavStructure({ capabilities, flags, isSuperAdmin }),
    [capabilities, flags, isSuperAdmin],
  );

  const activeGroupId = useMemo(
    () =>
      nav.groups.find((group) =>
        group.items.some((item) => isRhAdminNavActive(pathname, item.href, item.exact)),
      )?.id ?? null,
    [nav.groups, pathname],
  );

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    activeGroupId ? { [activeGroupId]: true } : {},
  );

  useEffect(() => {
    setOpenGroups(activeGroupId ? { [activeGroupId]: true } : {});
  }, [activeGroupId]);

  function toggleGroup(id: string) {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function expandSidebarToGroup(id: string) {
    setOpenGroups((prev) => ({ ...prev, [id]: true }));
    onExpandSidebar?.();
  }

  return (
    <div className="flex flex-1 flex-col gap-1">
      {!rhOnly ? (
        <Link
          href="/"
          prefetch
          aria-label={collapsed ? 'Retour à la rédaction' : undefined}
          className={cn(
            'group relative mb-1 flex h-9 items-center rounded-xl border border-white/15 bg-white/[0.06] text-xs font-medium text-white/85 transition-colors hover:bg-white/15 hover:text-white',
            collapsed ? 'justify-center px-0' : 'gap-2 px-3',
          )}
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
          {!collapsed ? <span className="truncate">Retour à la rédaction</span> : null}
          {collapsed ? (
            <span
              role="tooltip"
              className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-semibold text-background opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              Retour à la rédaction
            </span>
          ) : null}
        </Link>
      ) : null}

      {!collapsed ? (
        <p className="px-3 pb-1 pt-1 text-xs font-semibold text-white/65">
          Gestion RH
        </p>
      ) : null}

      <RhDirectLink
        item={nav.overview}
        collapsed={collapsed}
        active={isRhAdminNavActive(pathname, nav.overview.href, nav.overview.exact)}
      />

      <div className="my-1 space-y-1">
        {nav.groups.map((group) => (
          <RhCollapsibleGroup
            key={group.id}
            group={group}
            pathname={pathname}
            collapsed={collapsed}
            isOpen={Boolean(openGroups[group.id])}
            onToggle={() => toggleGroup(group.id)}
            onExpandAndOpen={() => expandSidebarToGroup(group.id)}
          />
        ))}
      </div>

      {rhAccess ? (
        <RhDirectLink
          item={{ href: '/mon-rh', label: 'Mon espace RH', icon: 'check', exact: true }}
          collapsed={collapsed}
          active={isRhAdminNavActive(pathname, '/mon-rh', true)}
        />
      ) : null}

      <RhDirectLink
        item={nav.account}
        collapsed={collapsed}
        active={isRhAdminNavActive(pathname, nav.account.href)}
      />
    </div>
  );
}
