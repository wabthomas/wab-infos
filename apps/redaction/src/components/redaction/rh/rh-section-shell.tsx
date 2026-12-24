'use client';

import Link from 'next/link';
import { RH_SCREENS, rhScreenInfo } from '@/lib/redaction/rh/rh-screens';
import { usePathname } from 'next/navigation';
import type { ComponentType } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  Bell,
  CalendarDays,
  ClipboardList,
  MessageCircle,
  FileCheck2,
  FileLock2,
  FileSpreadsheet,
  FileText,
  History,
  Image,
  LayoutDashboard,
  CircleUserRound,
  LockKeyhole,
  MessageSquare,
  Settings,
  UserCheck,
  UsersRound,
  WalletCards,
} from 'lucide-react';
import type { RhCapabilities } from '@/lib/redaction/rh/permissions';

type Icon = ComponentType<{ className?: string }>;
type RhFlags = {
  rhEnabled: boolean;
  rolesEnabled: boolean;
  serviceCardsEnabled: boolean;
  chatEnabled: boolean;
  financeEnabled: boolean;
  withdrawalsEnabled: boolean;
  documentsEnabled: boolean;
  contractsEnabled: boolean;
  disputesEnabled: boolean;
  notificationsEnabled: boolean;
};
type Item = { href: string; label: string; icon: Icon; exact?: boolean };

function isActive(pathname: string, href: string, exact?: boolean): boolean {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function RhSectionShell({
  mode,
  capabilities,
  flags,
  rhOnly = false,
  hasPersonalProfile = true,
  children,
}: {
  mode: 'admin' | 'employee';
  capabilities?: RhCapabilities;
  flags: RhFlags;
  rhOnly?: boolean;
  hasPersonalProfile?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const adminItems: Item[] = [
    { href: '/rh', label: 'Vue d’ensemble', icon: LayoutDashboard, exact: true },
    ...(capabilities?.teamRead && flags.rhEnabled
      ? ([
          { href: '/rh/equipe', label: 'Collaborateurs', icon: UsersRound },
          ...(capabilities.hrManage ? [{ href: '/rh/prestations', label: 'Prestations', icon: ClipboardList }, { href: '/rh/presence', label: 'Présence', icon: UserCheck }, { href: '/rh/conges', label: 'Congés', icon: CalendarDays }] : []),
        ] satisfies Item[])
      : []),
    ...(capabilities?.financeRead && flags.financeEnabled
      ? ([
          { href: '/rh/remunerations', label: 'Rémunérations', icon: WalletCards },
          { href: '/rh/retraits', label: 'Retraits', icon: ArrowDownUp },
          { href: '/rh/mouvements', label: 'Mouvements & Relevés', icon: History },
          { href: '/rh/releves', label: 'Relevés de compte', icon: FileText },
          { href: '/rh/paiements-anciens', label: 'Paiements historiques', icon: FileSpreadsheet },
        ] satisfies Item[])
      : []),
    ...(capabilities?.accessManage
      ? ([
          ...(flags.documentsEnabled ? [{ href: '/rh/documents', label: 'Documents', icon: FileLock2 }] : []),
          { href: '/rh/medias', label: 'Bibliothèque des médias', icon: Image },
          { href: '/rh/correspondance', label: 'Correspondance', icon: FileSpreadsheet },
          ...(flags.contractsEnabled ? [{ href: '/rh/contrats', label: 'Contrats CDD / CDI', icon: FileLock2 }] : []),
          ...(flags.disputesEnabled ? [{ href: '/rh/contestations', label: 'Contestations', icon: MessageSquare }] : []),
          { href: '/rh/parametres', label: 'Paramètres', icon: Settings },
        ] satisfies Item[])
      : []),
    ...(capabilities?.teamRead && flags.chatEnabled
      ? ([{ href: '/rh/chat', label: 'Messages au RH', icon: MessageCircle }] satisfies Item[])
      : []),
    ...(capabilities?.hrManage && flags.rhEnabled
      ? ([{ href: '/rh/rapports', label: 'Rapports', icon: FileSpreadsheet }, { href: '/rh/audit', label: 'Journal', icon: History }] satisfies Item[])
      : []),
    { href: '/rh/plus', label: 'Vous', icon: CircleUserRound },
  ];

  const myItems: Item[] = [
    { href: '/mon-rh', label: 'Vue d’ensemble', icon: LayoutDashboard, exact: true },
    { href: '/mon-rh/conges', label: 'Congés', icon: CalendarDays },
    { href: '/mon-rh/prestations', label: 'Prestations', icon: ClipboardList },
    { href: '/mon-rh/presence', label: 'Présence', icon: UserCheck },
    { href: '/mon-rh/paiements-anciens', label: 'Anciens paiements', icon: WalletCards },
    { href: '/mon-rh/fiche', label: 'Ma fiche', icon: FileSpreadsheet },
    ...(flags.contractsEnabled ? [{ href: '/mon-rh/contrats', label: 'Mes contrats', icon: FileLock2 }] : []),
    ...(flags.financeEnabled
      ? ([
          { href: '/mon-rh/remunerations', label: 'Rémunérations', icon: WalletCards },
          ...(flags.withdrawalsEnabled
            ? ([{ href: '/mon-rh/retraits', label: 'Retraits', icon: ArrowDownUp }, { href: '/mon-rh/releve', label: 'Relevé de compte', icon: FileText }] satisfies Item[])
            : []),
        ] satisfies Item[])
      : []),
    ...(flags.documentsEnabled
      ? ([{ href: '/mon-rh/rapports', label: 'Rapports', icon: FileCheck2 }, { href: '/mon-rh/documents', label: 'Documents', icon: FileLock2 }] satisfies Item[])
      : []),
    ...(flags.disputesEnabled
      ? ([{ href: '/mon-rh/contestations', label: 'Contestations', icon: MessageSquare }] satisfies Item[])
      : []),
    ...(flags.notificationsEnabled
      ? ([{ href: '/mon-rh/notifications', label: 'Notifications', icon: Bell }] satisfies Item[])
      : []),
    { href: '/mon-rh/parametres', label: 'Préférences', icon: Settings },
    { href: '/mon-rh/plus', label: 'Vous', icon: CircleUserRound },
  ];

  const items = mode === 'admin' ? adminItems : myItems;
  // Table de titres commune avec l’en-tête mobile (révision 3).
  const info = rhScreenInfo(pathname) ?? RH_SCREENS[mode === 'admin' ? '/rh' : '/mon-rh'];

  return (
    <div className={pathname === '/mon-rh/chat' ? 'space-y-0 pb-0 lg:space-y-4 lg:pb-10' : (pathname === '/mon-rh/contestations' || pathname === '/rh/contestations') ? 'space-y-4 pb-0 lg:space-y-4 lg:pb-6' : 'space-y-4 pb-12'}>
      {mode === 'admin' && pathname !== '/rh' && (
        <header className="hidden items-center justify-between gap-4 rounded-xl border border-border/80 bg-card px-4 py-3 shadow-sm lg:flex">
          <div className="min-w-0 flex items-baseline gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">{info.eyebrow}</span>
            <span className="text-muted-foreground/40">·</span>
            <h1 className="truncate font-display text-lg font-bold tracking-tight text-foreground">{info.title}</h1>
          </div>
          <Link
            href="/rh"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Vue d’ensemble
          </Link>
        </header>
      )}
      {mode === 'employee' && (
        <header className="hidden items-center justify-between gap-4 rounded-xl bg-[#191923] px-5 py-3.5 text-white shadow-sm lg:flex">
          <div className="min-w-0 flex items-center gap-3">
            <Link
              href={hasPersonalProfile ? '/mon-rh' : '/rh'}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 transition-colors hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {hasPersonalProfile ? 'Mon espace RH' : 'Accueil RH'}
            </Link>
            <span className="text-zinc-600">/</span>
            <span className="text-[11px] font-semibold text-rose-300">{info.eyebrow}</span>
            <h1 className="font-display text-lg font-bold tracking-tight">
              {info.title}<span className="text-rose-400">.</span>
            </h1>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium text-zinc-200">
            <LockKeyhole className="h-3 w-3 text-rose-300" />
            Espace personnel
          </span>
        </header>
      )}

      {mode === 'admin' ? (
        <div className="min-w-0 space-y-5">{children}</div>
      ) : (
        <div className={pathname === '/mon-rh/chat' ? 'flex flex-col gap-0 lg:gap-5 lg:flex-row lg:items-start' : 'flex flex-col gap-5 lg:flex-row lg:items-start'}>
          <nav
            aria-label="Sections de mon espace RH"
            className={`hidden lg:sticky lg:top-4 lg:block lg:w-56 lg:shrink-0 ${(pathname === '/mon-rh/chat') ? 'hidden lg:block' : ''} ${(pathname === '/mon-rh/retraits' || pathname === '/mon-rh/remunerations') ? 'order-2 lg:order-none' : ''}`}
          >
            <p className="mb-3 hidden px-3 text-xs font-semibold text-muted-foreground lg:block">
              Mon espace
            </p>
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-2 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0">
              {items.map(({ href, label, icon: NavIcon, exact }, index) => {
                const active = isActive(pathname, href, exact);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition-colors lg:w-full ${index >= 4 && href !== '/mon-rh/plus' ? 'max-lg:hidden' : ''} ${
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20'
                        : 'border border-border bg-card text-muted-foreground hover:border-primary/30 hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    <NavIcon className="h-4 w-4 shrink-0" />
                    {label}
                  </Link>
                );
              })}
            </div>
          </nav>

          <div className={`min-w-0 flex-1 space-y-5 ${(pathname === '/mon-rh/retraits' || pathname === '/mon-rh/remunerations') ? 'order-1 lg:order-none' : ''}`}>{children}</div>
        </div>
      )}
    </div>
  );
}
