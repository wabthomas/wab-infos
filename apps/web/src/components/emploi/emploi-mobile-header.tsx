'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { ArrowLeft, BellRing, MapPin, Search } from 'lucide-react';
import { SiteLogo } from '@/components/brand/site-logo';

function EmploiMobileSearchFields({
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
      className="flex h-11 w-full items-center gap-1 rounded-xl bg-white p-1 text-slate-900 shadow-lg shadow-slate-950/25"
    >
      <div className="relative min-w-0 flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Métier, mot-clé…"
          aria-label="Rechercher une offre d'emploi"
          className="h-9 w-full bg-transparent pl-9 pr-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
      </div>
      <div className="relative w-[34%] shrink-0 border-l border-slate-200">
        <MapPin
          className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden
        />
        <input
          type="text"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          placeholder="Ville"
          aria-label="Ville"
          className="h-9 w-full bg-transparent pl-8 pr-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
      </div>
      <button
        type="submit"
        aria-label="Rechercher"
        className="inline-flex h-9 w-10 shrink-0 items-center justify-center rounded-lg bg-[#c41e3a] text-white transition-colors hover:bg-[#a61830]"
      >
        <Search className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}

function EmploiMobileSearchForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';
  const urlCity = searchParams.get('city') ?? '';

  return (
    <EmploiMobileSearchFields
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

export function EmploiMobileHeader() {
  return (
    <header className="bg-[#0f2540] bg-gradient-to-r from-[#0f2540] via-[#1d3557] to-[#231942] pt-[env(safe-area-inset-top)] text-white md:hidden">
      <div className="flex h-14 items-center justify-between gap-2 px-3">
        <Link
          href="/emploi"
          className="flex min-w-0 items-center gap-2"
          aria-label="Wab-infos Emploi"
        >
          <SiteLogo variant="mono" className="h-8 w-auto" />
          <span className="rounded-md bg-[#c41e3a] px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
            EMPLOI
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5">
          <Link
            href="/"
            aria-label="Retour sur le site principal Wab-infos"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 active:scale-95"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>Actualités</span>
          </Link>
          <Link
            href="/emploi#alerte-emploi"
            aria-label="Alertes emploi"
            title="Alertes emploi"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/90 transition-colors hover:bg-white/20"
          >
            <BellRing className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>

      <div className="px-3 pb-3">
        <Suspense
          fallback={<div className="h-11 w-full animate-pulse rounded-xl bg-white/15" aria-hidden />}
        >
          <EmploiMobileSearchForm />
        </Suspense>
      </div>
    </header>
  );
}
