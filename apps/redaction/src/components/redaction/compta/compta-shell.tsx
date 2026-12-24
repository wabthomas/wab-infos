'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentType, ReactNode } from 'react';
import {
  BookOpen,
  Calculator,
  CalendarClock,
  History,
  LayoutDashboard,
  LibraryBig,
  Plus,
  Scale,
  Settings,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';
import type { ComptaCapabilities } from '@/lib/redaction/compta/authorization';

type Icon = ComponentType<{ className?: string }>;
type NavItem = { href: string; label: string; icon: Icon; exact?: boolean };

export function ComptaShell({
  capabilities,
  title,
  eyebrow = 'Comptabilité',
  description,
  actions,
  children,
}: {
  capabilities: ComptaCapabilities;
  title: string;
  eyebrow?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const items: NavItem[] = [
    { href: '/compta', label: 'Tableau de bord', icon: LayoutDashboard, exact: true },
    { href: '/compta/journaux', label: 'Journaux', icon: LibraryBig },
    { href: '/compta/ecritures', label: 'Écritures', icon: BookOpen },
    { href: '/compta/plan-comptable', label: 'Plan comptable', icon: Calculator },
    { href: '/compta/rapports/balance', label: 'Balance générale', icon: Scale },
    ...(capabilities.comptaPayroll
      ? ([
          { href: '/compta/rh', label: 'RH & paie', icon: UsersRound },
          { href: '/compta/rh/rapprochement', label: 'Rapprochement RH', icon: Scale },
         ] satisfies NavItem[])
      : []),
    ...(capabilities.comptaClose ? [{ href: '/compta/periodes', label: 'Périodes', icon: CalendarClock }] : []),
    ...(capabilities.comptaAudit ? [{ href: '/compta/audit', label: "Journal d'audit", icon: History }] : []),
    ...(capabilities.comptaSettings ? [{ href: '/compta/parametres', label: 'Paramètres', icon: Settings }] : []),
  ];

  const active = (item: NavItem) => item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);

  return (
    <div className="space-y-5 pb-12">
      <header className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card px-5 py-4 shadow-sm lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">{eyebrow}</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          {description ? <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </header>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <nav aria-label="Sections comptables" className="lg:sticky lg:top-4 lg:w-56 lg:shrink-0">
          <p className="mb-2 hidden px-3 text-xs font-semibold text-muted-foreground lg:block">Comptabilité</p>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-2 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0">
            {items.map((item) => {
              const isActive = active(item);
              const ItemIcon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition-colors lg:w-full ${
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20'
                      : 'border border-border bg-card text-muted-foreground hover:border-primary/30 hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <ItemIcon className="h-4 w-4 shrink-0" />
                  {item.label}
                </Link>
              );
            })}
            {capabilities.comptaWrite ? (
              <Link
                href="/compta/ecritures/nouvelle"
                className="inline-flex shrink-0 items-center gap-2.5 rounded-xl border border-dashed border-primary/40 px-3.5 py-2.5 text-[13px] font-semibold text-primary transition-colors hover:bg-primary/5 lg:mt-1 lg:w-full"
              >
                <Plus className="h-4 w-4 shrink-0" />
                Nouvelle écriture
              </Link>
            ) : null}
          </div>
          <p className="mt-3 hidden items-center gap-1.5 px-3 text-[11px] text-muted-foreground lg:flex">
            <ShieldCheck className="h-3.5 w-3.5" />
            Accès réservé aux profils comptables habilités.
          </p>
        </nav>
        <main className="min-w-0 flex-1 space-y-5">{children}</main>
      </div>
    </div>
  );
}
