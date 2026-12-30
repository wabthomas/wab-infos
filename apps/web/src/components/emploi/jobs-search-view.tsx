'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  Loader2,
  RefreshCw,
  SearchX,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { JobAlertBox } from '@/components/emploi/job-alert-box';
import { JobResultCard, WORK_MODE_LABEL } from '@/components/emploi/job-card';
import { emploiClient } from '@/lib/emploi/client';
import { getPublishJobHref } from '@/lib/emploi/config';
import type {
  JobCard,
  JobCategoryInfo,
  JobSearchFilters,
  JobSearchResult,
} from '@/lib/emploi/types';
import { cn } from '@/lib/utils';

const CONTRACT_TYPES = [
  'CDI',
  'CDD',
  'STAGE',
  'JOURNALIER',
  'FREELANCE',
  'INTERIM',
  'CONSULTING',
] as const;

const WORK_MODES = ['ON_SITE', 'HYBRID', 'REMOTE'] as const;

const POSTED_WITHIN = [
  { value: 1, label: '24 h' },
  { value: 7, label: '7 jours' },
  { value: 30, label: '30 jours' },
] as const;

const SORTS = [
  { value: 'recent', label: 'Plus récentes' },
  { value: 'salary', label: 'Meilleur salaire' },
  { value: 'relevance', label: 'Pertinence' },
] as const;

const DEFAULT_FILTERS: JobSearchFilters = { sort: 'recent', limit: 20 };

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95',
        active
          ? 'border-primary bg-primary text-primary-foreground shadow-sm'
          : 'border-border bg-card text-foreground/80 hover:border-primary/40 hover:text-foreground'
      )}
    >
      {children}
    </button>
  );
}

function FiltersPanel({
  filters,
  categories,
  setFilter,
  onReset,
}: {
  filters: JobSearchFilters;
  categories: JobCategoryInfo[];
  setFilter: <K extends keyof JobSearchFilters>(key: K, value: JobSearchFilters[K]) => void;
  onReset: () => void;
}) {
  const selectClass =
    'mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="emploi-filter-category" className="text-sm font-medium text-foreground/85">
          Métier
        </label>
        <select
          id="emploi-filter-category"
          value={filters.category ?? ''}
          onChange={(event) => setFilter('category', event.target.value || undefined)}
          className={selectClass}
        >
          <option value="">Tous les métiers</option>
          {categories.map((category) => (
            <option key={category.slug} value={category.slug}>
              {category.name} ({category.jobsCount})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="emploi-filter-contract" className="text-sm font-medium text-foreground/85">
          Type de contrat
        </label>
        <select
          id="emploi-filter-contract"
          value={filters.contractType ?? ''}
          onChange={(event) => setFilter('contractType', event.target.value || undefined)}
          className={selectClass}
        >
          <option value="">Tous les contrats</option>
          {CONTRACT_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="emploi-filter-mode" className="text-sm font-medium text-foreground/85">
          Organisation
        </label>
        <select
          id="emploi-filter-mode"
          value={filters.workMode ?? ''}
          onChange={(event) =>
            setFilter('workMode', (event.target.value || undefined) as JobSearchFilters['workMode'])
          }
          className={selectClass}
        >
          <option value="">Toutes les organisations</option>
          {WORK_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {WORK_MODE_LABEL[mode] ?? mode}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="emploi-filter-posted" className="text-sm font-medium text-foreground/85">
          Publiée depuis
        </label>
        <select
          id="emploi-filter-posted"
          value={filters.postedWithin ? String(filters.postedWithin) : ''}
          onChange={(event) =>
            setFilter('postedWithin', event.target.value ? Number(event.target.value) : undefined)
          }
          className={selectClass}
        >
          <option value="">Toutes les dates</option>
          {POSTED_WITHIN.map((entry) => (
            <option key={entry.value} value={String(entry.value)}>
              {entry.label}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={onReset}
        className="w-full rounded-xl border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
      >
        Réinitialiser les filtres
      </button>
    </div>
  );
}

function RecruiterCard() {
  const publishHref = getPublishJobHref();
  return (
    <div className="overflow-hidden rounded-2xl bg-[#1d3557] bg-gradient-to-br from-[#1d3557] via-[#8b1538] to-[#c41e3a] p-5 text-white shadow-lg">
      <div className="space-y-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
          <Building2 className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <p className="text-base font-bold">Vous recrutez ?</p>
          <p className="mt-1 text-sm text-white/90">
            Confiez votre annonce à notre rédaction RH et recevez les candidatures par e-mail.
          </p>
        </div>
        <Link
          href={publishHref}
          className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-sm font-bold text-[#8b1538] shadow-sm transition-colors hover:bg-white/90"
        >
          Publier une offre <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}

interface JobsSearchViewProps {
  initialData: JobSearchResult | null;
  initialCategories: JobCategoryInfo[];
  initialFilters?: Partial<JobSearchFilters>;
}

export function JobsSearchView({
  initialData,
  initialCategories,
  initialFilters,
}: JobsSearchViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get('q')?.trim() || undefined;
  const urlCity = searchParams.get('city')?.trim() || undefined;
  const urlCompany = searchParams.get('company')?.trim() || undefined;
  const urlCategory = searchParams.get('category')?.trim() || undefined;
  const urlContractType = searchParams.get('contractType')?.trim() || undefined;
  const urlWorkMode = searchParams.get('workMode')?.trim() || undefined;
  const urlSortRaw = searchParams.get('sort')?.trim() || undefined;
  const urlSort =
    urlSortRaw === 'recent' || urlSortRaw === 'salary' || urlSortRaw === 'relevance'
      ? urlSortRaw
      : undefined;
  const hasUrlFilters = Boolean(
    urlQuery ||
      urlCity ||
      urlCompany ||
      urlCategory ||
      urlContractType ||
      urlWorkMode ||
      (urlSort && urlSort !== 'recent')
  );

  const [baseFilters, setBaseFilters] = useState<JobSearchFilters>(() => ({
    ...DEFAULT_FILTERS,
    ...initialFilters,
    ...(urlCategory ? { category: urlCategory } : {}),
    ...(urlContractType ? { contractType: urlContractType } : {}),
    ...(urlWorkMode ? { workMode: urlWorkMode as JobSearchFilters['workMode'] } : {}),
    ...(urlSort ? { sort: urlSort } : {}),
  }));

  const urlKey = `${urlCategory ?? ''}|${urlContractType ?? ''}|${urlWorkMode ?? ''}|${urlSort ?? ''}`;
  const prevUrlKey = useRef(urlKey);
  useEffect(() => {
    if (prevUrlKey.current === urlKey) return;
    prevUrlKey.current = urlKey;
    setBaseFilters((previous) => ({
      ...previous,
      category: urlCategory ?? previous.category,
      contractType: urlContractType ?? previous.contractType,
      workMode: (urlWorkMode as JobSearchFilters['workMode']) ?? previous.workMode,
      sort: urlSort ?? previous.sort,
    }));
  }, [urlKey, urlCategory, urlContractType, urlWorkMode, urlSort]);

  const filters = useMemo<JobSearchFilters>(
    () => ({
      ...baseFilters,
      q: urlQuery,
      city: urlCity,
      company: urlCompany ?? baseFilters.company,
    }),
    [baseFilters, urlQuery, urlCity, urlCompany]
  );

  const [items, setItems] = useState<JobCard[]>(initialData?.items ?? []);
  const [cursor, setCursor] = useState<string | null>(initialData?.nextCursor ?? null);
  const [categories, setCategories] = useState<JobCategoryInfo[]>(initialCategories);
  const [loading, setLoading] = useState(initialData === null || hasUrlFilters);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const isFirstRender = useRef(true);
  const requestCounter = useRef(0);

  const runSearch = useCallback(async (activeFilters: JobSearchFilters) => {
    const seq = ++requestCounter.current;
    setLoading(true);
    setHasError(false);
    try {
      const data = await emploiClient.searchJobs(activeFilters);
      if (seq !== requestCounter.current) return;
      setItems(data.items ?? []);
      setCursor(data.nextCursor ?? null);
    } catch {
      if (seq !== requestCounter.current) return;
      setHasError(true);
    } finally {
      if (seq === requestCounter.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      if (initialData !== null && !hasUrlFilters) return;
    }
    void runSearch(filters);
  }, [filters, initialData, hasUrlFilters, runSearch]);

  useEffect(() => {
    if (initialCategories.length > 0) return;
    void emploiClient
      .getJobCategories()
      .then((list) => setCategories(list))
      .catch(() => undefined);
  }, [initialCategories.length]);

  const popularCategories = useMemo(
    () =>
      [...categories]
        .filter((category) => category.jobsCount > 0)
        .sort((a, b) => b.jobsCount - a.jobsCount)
        .slice(0, 6),
    [categories]
  );

  const toggleFilter = <K extends keyof JobSearchFilters>(
    key: K,
    value: JobSearchFilters[K]
  ) =>
    setBaseFilters((previous) => ({
      ...previous,
      [key]: previous[key] === value ? undefined : value,
    }));

  const setFilter = <K extends keyof JobSearchFilters>(key: K, value: JobSearchFilters[K]) =>
    setBaseFilters((previous) => ({ ...previous, [key]: value }));

  const clearUrlSearch = (
    keys: Array<'q' | 'city' | 'company' | 'category' | 'contractType' | 'workMode' | 'sort'>
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    let changed = false;
    keys.forEach((key) => {
      if (params.has(key)) {
        params.delete(key);
        changed = true;
      }
    });
    if (!changed) return;
    const search = params.toString();
    router.replace(search ? `/emploi?${search}` : '/emploi', { scroll: false });
  };

  const reset = () => {
    setBaseFilters(DEFAULT_FILTERS);
    clearUrlSearch(['q', 'city', 'company', 'category', 'contractType', 'workMode', 'sort']);
  };

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const data = await emploiClient.searchJobs({ ...filters, cursor });
      setCursor(data.nextCursor ?? null);
      setItems((previous) => [...previous, ...(data.items ?? [])]);
    } catch {
      // ignore incremental error
    } finally {
      setLoadingMore(false);
    }
  };

  const activeFilters = [
    filters.q && { key: 'q' as const, label: `« ${filters.q} »` },
    filters.city && { key: 'city' as const, label: filters.city },
    filters.company && { key: 'company' as const, label: `Entreprise : ${filters.company}` },
    filters.contractType && { key: 'contractType' as const, label: filters.contractType },
    filters.workMode && {
      key: 'workMode' as const,
      label: WORK_MODE_LABEL[filters.workMode] ?? filters.workMode,
    },
    filters.postedWithin && {
      key: 'postedWithin' as const,
      label: `Depuis ${POSTED_WITHIN.find((entry) => entry.value === filters.postedWithin)?.label ?? `${filters.postedWithin} j`}`,
    },
    filters.category && {
      key: 'category' as const,
      label:
        categories.find((category) => category.slug === filters.category)?.name ??
        filters.category,
    },
  ].filter(Boolean) as Array<{ key: keyof JobSearchFilters; label: string }>;

  const removeFilter = (key: keyof JobSearchFilters) => {
    if (
      key === 'q' ||
      key === 'city' ||
      key === 'company' ||
      key === 'category' ||
      key === 'contractType' ||
      key === 'workMode'
    ) {
      clearUrlSearch([key]);
    }
    if (key !== 'q' && key !== 'city') {
      setBaseFilters((previous) => ({ ...previous, [key]: undefined }));
    }
  };

  return (
    <div className="bg-background">
      <section className="relative overflow-hidden bg-[#1d3557] bg-gradient-to-br from-[#1d3557] via-[#8b1538] to-[#c41e3a] text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/4 h-72 w-72 rounded-full bg-black/20 blur-3xl" />
        <div className="container relative mx-auto px-4 py-7 sm:py-10">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/80">
            Wab-infos Emploi · Carrières &amp; Recrutement
          </p>
          <h1 className="font-display mt-2 max-w-3xl text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
            Trouvez votre prochain emploi,{' '}
            <span className="text-amber-200">près de chez vous</span>
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-white/85 sm:text-base">
            En RD Congo et partout en Afrique. Postulez en 2 minutes sans créer de compte : votre
            candidature part directement chez le recruteur.
          </p>

          {popularCategories.length > 0 ? (
            <div className="scrollbar-none -mx-4 mt-5 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
              <span className="shrink-0 text-xs text-white/75">Populaires :</span>
              {popularCategories.map((category) => (
                <button
                  key={category.slug}
                  type="button"
                  onClick={() => toggleFilter('category', category.slug)}
                  className={cn(
                    'shrink-0 rounded-full px-3 py-1 text-xs font-semibold ring-1 transition',
                    filters.category === category.slug
                      ? 'bg-white text-[#8b1538] ring-white'
                      : 'bg-white/15 text-white ring-white/25 hover:bg-white/25'
                  )}
                >
                  {category.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <div className="container mx-auto px-4 py-6 sm:py-8">
        <div className="scrollbar-none -mx-4 mb-4 flex items-center gap-2 overflow-x-auto px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1d3557] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm active:scale-95"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden /> Filtres
            {activeFilters.length > 0 ? (
              <span className="rounded-full bg-primary px-1.5 text-[10px] text-white">
                {activeFilters.length}
              </span>
            ) : null}
          </button>
          {CONTRACT_TYPES.slice(0, 4).map((type) => (
            <Chip
              key={type}
              active={filters.contractType === type}
              onClick={() => toggleFilter('contractType', type)}
            >
              {type}
            </Chip>
          ))}
          <Chip
            active={filters.workMode === 'REMOTE'}
            onClick={() => toggleFilter('workMode', 'REMOTE')}
          >
            Télétravail
          </Chip>
        </div>

        <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_300px]">
          <aside className="hidden lg:block">
            <div className="sticky top-28 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <p className="mb-4 flex items-center gap-2 text-sm font-bold text-foreground">
                <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden /> Affiner
              </p>
              <FiltersPanel
                filters={filters}
                categories={categories}
                setFilter={setFilter}
                onReset={reset}
              />
            </div>
          </aside>

          <section className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  {loading
                    ? 'Recherche en cours…'
                    : `${items.length}${cursor ? '+' : ''} offre${items.length > 1 ? 's' : ''}`}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {activeFilters.length > 0
                    ? 'Résultats correspondant à vos critères'
                    : 'Toutes les offres actives'}
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Trier par</span>
                <select
                  value={filters.sort ?? 'recent'}
                  onChange={(event) =>
                    setBaseFilters((previous) => ({
                      ...previous,
                      sort: event.target.value as JobSearchFilters['sort'],
                    }))
                  }
                  className="h-9 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  {SORTS.map((sort) => (
                    <option key={sort.value} value={sort.value}>
                      {sort.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {activeFilters.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {activeFilters.map((filter) => (
                  <button
                    key={filter.key}
                    type="button"
                    onClick={() => removeFilter(filter.key)}
                    className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary transition hover:bg-primary/15"
                  >
                    {filter.label}
                    <X className="h-3 w-3" aria-hidden />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={reset}
                  className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  Tout effacer
                </button>
              </div>
            ) : null}

            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    className="h-40 w-full animate-pulse rounded-2xl border border-border bg-card/70"
                  />
                ))}
              </div>
            ) : hasError ? (
              <div className="rounded-2xl border border-destructive/40 bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  Le portail emploi est momentanément indisponible. Réessayez dans un instant.
                </p>
                <button
                  type="button"
                  onClick={() => void runSearch(filters)}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-sm font-semibold hover:bg-muted"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden />
                  Réessayer
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-10 text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
                  <SearchX className="h-7 w-7 text-muted-foreground" aria-hidden />
                </span>
                <p className="mt-4 font-semibold text-foreground">
                  Aucune offre ne correspond à votre recherche
                </p>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                  Élargissez vos critères ou créez une alerte : nous vous préviendrons dès
                  qu’une offre correspond.
                </p>
                {activeFilters.length > 0 ? (
                  <button
                    type="button"
                    onClick={reset}
                    className="mt-4 rounded-xl border border-border bg-background px-4 py-2 text-sm font-semibold hover:bg-muted"
                  >
                    Effacer les filtres
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="grid gap-3">
                {items.map((job) => (
                  <JobResultCard key={job.id} job={job} />
                ))}
              </div>
            )}

            {cursor ? (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-6 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60"
                >
                  {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                  Afficher plus d’offres
                </button>
              </div>
            ) : null}

            <p className="flex items-start justify-center gap-2 pt-2 text-center text-xs text-muted-foreground">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
              Wab-infos Emploi ne demande jamais d’argent à un candidat : signalez toute annonce
              qui exige des frais.
            </p>
          </section>

          <aside
            id="alerte-emploi"
            className="min-w-0 scroll-mt-32 lg:col-start-2 xl:col-start-3 xl:row-start-1"
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-2 xl:sticky xl:top-28 xl:grid-cols-1">
              <JobAlertBox defaultKeywords={filters.q ?? ''} defaultCity={filters.city ?? ''} />
              <RecruiterCard />
            </div>
          </aside>
        </div>
      </div>

      {filtersOpen ? (
        <div
          className="fixed inset-0 z-[80] flex items-end bg-black/55 backdrop-blur-[1px] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Filtres de recherche emploi"
        >
          <div className="max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl border-t border-border bg-card p-5 pb-8 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-foreground">Filtres</h3>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label="Fermer les filtres"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <FiltersPanel
              filters={filters}
              categories={categories}
              setFilter={setFilter}
              onReset={() => {
                reset();
                setFiltersOpen(false);
              }}
            />
            <button
              type="button"
              onClick={() => setFiltersOpen(false)}
              className="mt-4 w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Voir les offres
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
