'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Briefcase, Home, Menu, Newspaper, Play, PlusCircle, TrendingUp } from 'lucide-react';
import { isArticlePagePath } from '@/config/site';
import { getPublishJobHref } from '@/lib/emploi/config';
import { cn } from '@/lib/utils';

interface MobileBottomNavProps {
  onOpenMenu: () => void;
  menuOpen?: boolean;
}

const items = [
  {
    id: 'home',
    label: 'Accueil',
    href: '/',
    icon: Home,
    isActive: (pathname: string) => pathname === '/',
  },
  {
    id: 'news',
    label: 'Actualités',
    href: '/actualite',
    icon: Newspaper,
    isActive: (pathname: string) =>
      pathname === '/actualite' || pathname.startsWith('/actualite/'),
  },
  {
    id: 'replays',
    label: 'Replays',
    href: '/tv?tab=replay',
    icon: Play,
    isActive: (pathname: string, tab: string | null) =>
      pathname === '/tv' && tab === 'replay',
  },
  {
    id: 'emploi',
    label: 'Emploi',
    href: '/emploi',
    icon: Briefcase,
    isActive: (pathname: string) =>
      pathname === '/emploi' || pathname.startsWith('/emploi/'),
  },
] as const;

export function MobileBottomNav({ onOpenMenu, menuOpen = false }: MobileBottomNavProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab');

  if (isArticlePagePath(pathname)) {
    return null;
  }

  const isEmploiArea = pathname === '/emploi' || pathname.startsWith('/emploi/');

  if (isEmploiArea) {
    const emploiItems = [
      {
        id: 'offers',
        label: 'Offres',
        href: '/emploi',
        icon: Briefcase,
        primary: false,
        isActive: (current: string) =>
          current === '/emploi' ||
          (current.startsWith('/emploi/') && !current.startsWith('/emploi/salaires')),
      },
      {
        id: 'salaries',
        label: 'Salaires',
        href: '/emploi/salaires',
        icon: TrendingUp,
        primary: false,
        isActive: (current: string) => current.startsWith('/emploi/salaires'),
      },
      {
        id: 'publish',
        label: 'Publier',
        href: getPublishJobHref(),
        icon: PlusCircle,
        primary: true,
        isActive: () => false,
      },
      {
        id: 'site',
        label: 'Actualités',
        href: '/',
        icon: Newspaper,
        primary: false,
        isActive: (current: string) => current === '/',
      },
    ] as const;

    return (
      <nav
        className="fixed inset-x-0 bottom-0 z-50 border-t border-white/15 bg-[#0f2540]/95 pb-[env(safe-area-inset-bottom)] text-white/75 shadow-[0_-8px_28px_rgba(15,37,64,0.3)] backdrop-blur-xl md:hidden"
        aria-label="Navigation Emploi mobile"
      >
        <ul className="mx-auto grid h-[3.75rem] max-w-lg grid-cols-5 items-center px-1">
          {emploiItems.map(({ id, label, href, icon: Icon, primary, isActive }) => {
            const active = isActive(pathname);
            return (
              <li key={id} className="h-full">
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex h-full flex-col items-center justify-center gap-0.5 px-0.5 text-[9px] font-semibold transition-colors min-[400px]:px-1 min-[400px]:text-[10px]',
                    active ? 'text-white' : 'text-white/70 hover:text-white'
                  )}
                >
                  <span
                    className={cn(
                      'flex items-center justify-center transition-all duration-200',
                      primary
                        ? '-mt-5 h-11 w-11 rounded-2xl bg-[#c41e3a] bg-gradient-to-tr from-[#c41e3a] to-[#e63946] text-white shadow-lg shadow-[#c41e3a]/40 ring-4 ring-[#0f2540] active:scale-95'
                        : active
                          ? 'h-7 w-10 rounded-full bg-white/15 text-white'
                          : 'h-7 w-10'
                    )}
                  >
                    <Icon
                      className={cn(
                        primary ? 'h-5 w-5 stroke-[2.3]' : 'h-4.5 w-4.5',
                        !primary && (active ? 'stroke-[2.4]' : 'stroke-[1.9]')
                      )}
                      aria-hidden
                    />
                  </span>
                  <span className={cn('leading-none', primary && 'font-bold text-white')}>
                    {label}
                  </span>
                  {active && !primary ? (
                    <span className="absolute bottom-[calc(env(safe-area-inset-bottom)+0.2rem)] h-0.5 w-4 rounded-full bg-[#e63946]" />
                  ) : null}
                </Link>
              </li>
            );
          })}

          <li className="h-full">
            <button
              type="button"
              onClick={() => onOpenMenu()}
              className={cn(
                'relative flex h-full w-full flex-col items-center justify-center gap-0.5 px-0.5 text-[9px] font-semibold transition-colors min-[400px]:px-1 min-[400px]:text-[10px]',
                menuOpen ? 'text-white' : 'text-white/70 hover:text-white'
              )}
              aria-expanded={menuOpen}
              aria-label="Ouvrir le menu"
            >
              <span
                className={cn(
                  'flex h-7 w-10 items-center justify-center rounded-full transition-colors',
                  menuOpen && 'bg-white/15 text-white'
                )}
              >
                <Menu className="h-4.5 w-4.5" strokeWidth={menuOpen ? 2.4 : 1.9} aria-hidden />
              </span>
              <span className="leading-none">Menu</span>
              {menuOpen ? (
                <span className="absolute bottom-[calc(env(safe-area-inset-bottom)+0.2rem)] h-0.5 w-4 rounded-full bg-[#e63946]" />
              ) : null}
            </button>
          </li>
        </ul>
      </nav>
    );
  }

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_24px_-4px_rgb(0_0_0/0.08)] backdrop-blur-md supports-[backdrop-filter]:bg-background/90 md:hidden"
      aria-label="Navigation principale mobile"
    >
      <ul className="mx-auto grid h-[3.75rem] max-w-lg grid-cols-5">
        {items.map(({ id, label, href, icon: Icon, isActive }) => {
          const active = isActive(pathname, tab);

          return (
            <li key={id}>
              <Link
                href={href}
                className={cn(
                  'relative flex h-full flex-col items-center justify-center gap-0.5 px-0.5 text-[9px] font-semibold transition-colors min-[400px]:px-1 min-[400px]:text-[10px]',
                  active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                )}
                aria-current={active ? 'page' : undefined}
              >
                <Icon
                  className="h-5 w-5"
                  strokeWidth={active ? 2.5 : 2}
                  aria-hidden
                />
                <span className="leading-none">{label}</span>
                {active && (
                  <span className="absolute bottom-[calc(env(safe-area-inset-bottom)+0.25rem)] h-0.5 w-8 rounded-full bg-primary" />
                )}
              </Link>
            </li>
          );
        })}

        <li>
          <button
            type="button"
            onClick={() => onOpenMenu()}
            className={cn(
              'flex h-full w-full flex-col items-center justify-center gap-0.5 px-0.5 text-[9px] font-semibold transition-colors min-[400px]:px-1 min-[400px]:text-[10px]',
              menuOpen ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
            )}
            aria-expanded={menuOpen}
            aria-label="Ouvrir le menu"
          >
            <Menu className="h-5 w-5" strokeWidth={menuOpen ? 2.5 : 2} aria-hidden />
            <span className="leading-none">Menu</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
