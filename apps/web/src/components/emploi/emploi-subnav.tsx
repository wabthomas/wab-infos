'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { BellRing, Briefcase, MapPin, PlusCircle, Search, TrendingUp } from 'lucide-react';
import { getWabMarketEmployerUrl } from '@/lib/emploi/config';
import { cn } from '@/lib/utils';

const SUBNAV_LINKS = [
  {
    href: '/emploi',
    label: "Offres d'emploi",
    icon: Briefcase,
    isActive: (pathname: string) =>
      pathname === '/emploi' ||
      (pathname.startsWith('/emploi/') && !pathname.startsWith('/emploi/salaires')),
  },
  {
    href: '/emploi/salaires',
    label: 'Salaires',
    icon: TrendingUp,
    isActive: (pathname: string) => pathname.startsWith('/emploi/salaires'),
  },
  {
    href: '/emploi#alerte-emploi',
    label: 'Alertes emploi',
    icon: BellRing,
    isActive: () => false,
  },
];

function SubnavSearchForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';
  const urlCity = searchParams.get('city') ?? '';

  return (
    <SubnavSearchFields
      key={`${urlQuery}|${urlCity}`}
      initialQuery={urlQuery}
      initialCity={urlCity}
      onSubmit={(query, city) => {
        const params = new URLSearchParams(searchParams.toString());
        if (query) params.set('q', query);
        else params.delete('q');
        if (city) params.set('city', city);
        else params.delete('city');
        const qs = params.toString();
        router.push(qs ? `/emploi?${qs}` : '/emploi', { scroll: false });
      }}
    />
  );
}

function SubnavSearchFields({
  initialQuery,
  initialCity,
  onSubmit,
}: {
  initialQuery: string;
  initialCity: string;
  onSubmit: (query: string, city: string) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [city, setCity] = useState(initialCity);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(query.trim(), city.trim());
  };

  return (
    <form
      role="search"
      onSubmit={handleSubmit}
      className="flex w-full items-center gap-1 rounded-xl border border-border bg-background p-1 shadow-sm"
    >
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Métier, entreprise, mot-clé…"
          aria-label="Rechercher une offre d'emploi"
          className="h-9 w-full bg-transparent pl-9 pr-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>
      <div className="relative w-32 shrink-0 border-l border-border sm:w-44">
        <MapPin className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          placeholder="Ville"
          aria-label="Ville"
          className="h-9 w-full bg-transparent pl-8 pr-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>
      <button
        type="submit"
        aria-label="Rechercher"
        className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:px-4 sm:text-sm"
      >
        <Search className="h-4 w-4" />
        <span className="hidden sm:inline">Rechercher</span>
      </button>
    </form>
  );
}

export function EmploiSubnav() {
  const pathname = usePathname() ?? '/emploi';
  const employerUrl = getWabMarketEmployerUrl();

  return (
    <div className="border-b border-border bg-card/90 backdrop-blur-sm">
      <div className="container mx-auto px-4 py-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <nav className="flex flex-wrap items-center gap-1.5" aria-label="Navigation Emploi">
              {SUBNAV_LINKS.map(({ href, label, icon: Icon, isActive }) => {
                const active = isActive(pathname);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm',
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                    {label}
                  </Link>
                );
              })}
            </nav>

            <a
              href={employerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 lg:hidden"
            >
              <PlusCircle className="h-3.5 w-3.5" aria-hidden />
              Publier
            </a>
          </div>

          <div className="flex flex-1 items-center gap-3 lg:max-w-xl lg:justify-end">
            <Suspense
              fallback={<div className="h-11 w-full animate-pulse rounded-xl bg-muted" aria-hidden />}
            >
              <SubnavSearchForm />
            </Suspense>

            <a
              href={employerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden shrink-0 items-center gap-1.5 rounded-xl bg-[#1d3557] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#162844] lg:inline-flex"
            >
              <PlusCircle className="h-4 w-4" aria-hidden />
              Publier une offre
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
