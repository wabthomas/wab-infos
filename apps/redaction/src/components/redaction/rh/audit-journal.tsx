'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Download,
  FilterX,
  History,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { fetchRedaction, redactionPublicPath } from '@/lib/redaction/public-path';
import {
  AUDIT_CATEGORIES,
  describeAuditAction,
  type AuditCategory,
} from '@/lib/redaction/rh/audit-labels';
import { AUDIT_MAX_PAGE, AUDIT_PAGE_SIZE } from '@/lib/redaction/rh/audit-pagination';
import { RhTablePagination, RhTableSearch } from './rh-table-controls';

type AuditRow = {
  id: string;
  actorEmail: string;
  action: string;
  collaboratorId: string | null;
  firstName: string | null;
  lastName: string | null;
  team: string | null;
  jobTitle: string | null;
  createdAt: string;
};

type AuditSummary = {
  total: number;
  todayCount: number;
  last7DaysCount: number;
  uniqueActors: number;
};

type AuditFacets = {
  actors: { email: string; total: number }[];
  collaborators: { id: string; name: string }[];
  categories: Record<AuditCategory, number>;
};

type AuditResult = {
  rows: AuditRow[];
  total: number;
  page: number;
  pageSize: number;
  snapshot: string;
  summary?: AuditSummary;
  facets?: AuditFacets;
};

const TONE_DOT: Record<'neutral' | 'positive' | 'warning' | 'danger', string> = {
  neutral: 'bg-slate-400',
  positive: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
};

function formatKinshasaDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    timeZone: 'Africa/Kinshasa',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatKinshasaTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', {
    timeZone: 'Africa/Kinshasa',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function AuditJournal() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(AUDIT_PAGE_SIZE);
  const [reload, setReload] = useState(0);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState<AuditCategory | ''>('');
  const [actor, setActor] = useState('');
  const [collaboratorId, setCollaboratorId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [data, setData] = useState<AuditResult | null>(null);
  const [facets, setFacets] = useState<AuditFacets | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const snapshot = useRef<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      facets: facets ? '0' : '1',
    });
    if (snapshot.current !== null) query.set('snapshot', snapshot.current);
    if (debouncedQuery) query.set('q', debouncedQuery);
    if (category) query.set('category', category);
    if (actor) query.set('actor', actor);
    if (collaboratorId) query.set('collaboratorId', collaboratorId);
    if (fromDate) query.set('from', fromDate);
    if (toDate) query.set('to', toDate);

    fetchRedaction(`/api/redaction/rh/audit?${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = (await response.json()) as AuditResult;
        if (controller.signal.aborted) return;
        snapshot.current = result.snapshot;
        setData(result);
        if (result.facets) setFacets(result.facets);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setData(null);
          setError('Journal indisponible. Vérifiez vos droits ou réessayez.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, pageSize, reload, debouncedQuery, category, actor, collaboratorId, fromDate, toDate]);

  function refresh() {
    snapshot.current = null;
    setFacets(null);
    setPage(1);
    setReload((value) => value + 1);
  }

  function resetFilters() {
    setSearchInput('');
    setDebouncedQuery('');
    setCategory('');
    setActor('');
    setCollaboratorId('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  const hasActiveFilters = Boolean(
    debouncedQuery || category || actor || collaboratorId || fromDate || toDate,
  );

  const exportCsvUrl = useMemo(() => {
    const params = new URLSearchParams({ format: 'csv' });
    if (snapshot.current) params.set('snapshot', snapshot.current);
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (category) params.set('category', category);
    if (actor) params.set('actor', actor);
    if (collaboratorId) params.set('collaboratorId', collaboratorId);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    return redactionPublicPath(`/api/redaction/rh/audit?${params}`);
  }, [debouncedQuery, category, actor, collaboratorId, fromDate, toDate, data?.snapshot]);

  const pages = data
    ? Math.max(1, Math.min(AUDIT_MAX_PAGE, Math.ceil(data.total / data.pageSize)))
    : 1;
  const summary = data?.summary ?? {
    total: data?.total ?? 0,
    todayCount: 0,
    last7DaysCount: 0,
    uniqueActors: 0,
  };
  const totalAllCategories = facets
    ? Object.values(facets.categories).reduce((acc, count) => acc + count, 0)
    : summary.total;

  return (
    <div className="space-y-4">
      {/* En-tête de pilotage */}
      <section className="rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <History className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold tracking-tight">Journal d’audit RH</h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" /> Horodatage Kinshasa
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Traçabilité complète des opérations administratives, validations et mouvements financiers.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={exportCsvUrl}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground transition hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" /> Exporter CSV
            </a>
            <button
              type="button"
              disabled={loading}
              onClick={refresh}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Actualiser
            </button>
          </div>
        </div>

        {/* KPIs d’audit */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
              <span>{hasActiveFilters ? 'Résultats filtrés' : 'Total journalisé'}</span>
              <History className="h-3.5 w-3.5 text-primary" />
            </div>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">{summary.total}</p>
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
              <span>Aujourd’hui</span>
              <CalendarDays className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">{summary.todayCount}</p>
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
              <span>7 derniers jours</span>
              <Activity className="h-3.5 w-3.5 text-sky-600" />
            </div>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">{summary.last7DaysCount}</p>
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
              <span>Acteurs impliqués</span>
              <Users className="h-3.5 w-3.5 text-indigo-600" />
            </div>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">{summary.uniqueActors}</p>
          </div>
        </div>
      </section>

      {/* Filtres & recherche */}
      <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-5">
        {/* Catégories cliquables */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrer par domaine RH">
          <button
            type="button"
            onClick={() => {
              setCategory('');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
              category === ''
                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                : 'border-border bg-background text-muted-foreground hover:text-foreground'
            }`}
          >
            Toutes
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] tabular-nums dark:bg-white/15">
              {totalAllCategories}
            </span>
          </button>

          {AUDIT_CATEGORIES.map((item) => {
            const active = category === item.value;
            const count = facets?.categories?.[item.value] ?? 0;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setCategory(active ? '' : item.value);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-primary-foreground' : item.dotClass}`} />
                {item.shortLabel}
                {facets && (
                  <span className="text-[10px] tabular-nums opacity-75">{count}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Barre de recherche + sélecteurs */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <div className="sm:col-span-2 lg:col-span-4">
            <RhTableSearch
              value={searchInput}
              onChange={setSearchInput}
              placeholder="Rechercher action, acteur, collaborateur, équipe…"
              ariaLabel="Rechercher dans le journal d’audit"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Filtrer par acteur"
              value={actor}
              onChange={(event) => {
                setActor(event.target.value);
                setPage(1);
              }}
              className="h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs text-foreground outline-none transition focus:border-primary"
            >
              <option value="">Tous les acteurs</option>
              {(facets?.actors ?? []).map((item) => (
                <option key={item.email} value={item.email}>
                  {item.email} ({item.total})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Filtrer par collaborateur"
              value={collaboratorId}
              onChange={(event) => {
                setCollaboratorId(event.target.value);
                setPage(1);
              }}
              className="h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs text-foreground outline-none transition focus:border-primary"
            >
              <option value="">Tous les collaborateurs</option>
              {(facets?.collaborators ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-3">
            <input
              type="date"
              aria-label="Date de début"
              value={fromDate}
              onChange={(event) => {
                setFromDate(event.target.value);
                setPage(1);
              }}
              className="h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs text-foreground outline-none transition focus:border-primary"
            />
            <input
              type="date"
              aria-label="Date de fin"
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value);
                setPage(1);
              }}
              className="h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs text-foreground outline-none transition focus:border-primary"
            />
          </div>

          <div className="flex items-center lg:col-span-1">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title="Réinitialiser les filtres"
                className="inline-flex h-9 w-full items-center justify-center gap-1 rounded-xl border border-border bg-muted/40 px-2.5 text-xs font-semibold text-foreground transition hover:bg-muted"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span className="lg:hidden">Réinitialiser</span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        {loading && !data && (
          <p role="status" className="py-6 text-center text-sm text-muted-foreground">
            Chargement du journal d’audit…
          </p>
        )}

        {data && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground" aria-live="polite">
              <span>
                {data.total === 0
                  ? 'Aucune opération ne correspond aux filtres sélectionnés.'
                  : `${(data.page - 1) * data.pageSize + 1}–${Math.min(data.page * data.pageSize, data.total)} sur ${data.total} opération${data.total > 1 ? 's' : ''}`}
              </span>
              {loading && <span className="text-primary">Mise à jour…</span>}
            </div>

            {data.rows.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="bg-muted/60 text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Date &amp; heure</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Domaine</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Événement</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Acteur</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Collaborateur</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">Détails</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {data.rows.map((row) => {
                      const meta = describeAuditAction(row.action);
                      const collabName =
                        row.firstName || row.lastName
                          ? `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim()
                          : null;
                      const isExpanded = expandedId === row.id;
                      return (
                        <tr key={row.id} className="group transition-colors hover:bg-muted/30">
                          <td className="whitespace-nowrap px-3 py-2.5 align-top">
                            <time dateTime={row.createdAt} className="block font-medium text-foreground">
                              {formatKinshasaDate(row.createdAt)}
                            </time>
                            <span className="text-[11px] tabular-nums text-muted-foreground">
                              {formatKinshasaTime(row.createdAt)}
                            </span>
                          </td>

                          <td className="whitespace-nowrap px-3 py-2.5 align-top">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                              {meta.categoryLabel}
                            </span>
                          </td>

                          <td className="px-3 py-2.5 align-top">
                            <div className="flex items-start gap-2">
                              <span
                                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE_DOT[meta.tone]}`}
                                aria-hidden="true"
                              />
                              <div>
                                <p className="font-semibold text-foreground">{meta.label}</p>
                                <p className="font-mono text-[10px] text-muted-foreground">{row.action}</p>
                                {isExpanded && (
                                  <div className="mt-2 rounded-lg border border-border/70 bg-muted/40 p-2 text-[11px] text-muted-foreground">
                                    <p>
                                      <span className="font-semibold text-foreground">Entrée #</span>
                                      {row.id}
                                    </p>
                                    {row.team && (
                                      <p>
                                        <span className="font-semibold text-foreground">Équipe : </span>
                                        {row.team}{row.jobTitle ? ` · ${row.jobTitle}` : ''}
                                      </p>
                                    )}
                                    {row.collaboratorId && (
                                      <p className="font-mono text-[10px]">
                                        ID cible : {row.collaboratorId}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="break-all px-3 py-2.5 align-top text-muted-foreground">
                            <button
                              type="button"
                              onClick={() => {
                                setActor(actor === row.actorEmail ? '' : row.actorEmail);
                                setPage(1);
                              }}
                              title="Filtrer sur cet acteur"
                              className="text-left font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                            >
                              {row.actorEmail}
                            </button>
                          </td>

                          <td className="px-3 py-2.5 align-top">
                            {collabName ? (
                              <div>
                                <Link
                                  href="/rh/equipe"
                                  className="font-semibold text-foreground hover:text-primary hover:underline"
                                >
                                  {collabName}
                                </Link>
                                {row.team && (
                                  <p className="text-[11px] text-muted-foreground">{row.team}</p>
                                )}
                              </div>
                            ) : (
                              <span className="font-mono text-[11px] text-muted-foreground">
                                {row.collaboratorId ? row.collaboratorId.slice(0, 8) : 'Système'}
                              </span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-3 py-2.5 text-right align-top">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : row.id)}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"
                            >
                              {isExpanded ? (
                                <>
                                  Masquer <ChevronUp className="h-3 w-3" />
                                </>
                              ) : (
                                <>
                                  Détails <ChevronDown className="h-3 w-3" />
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {data.total > 0 && (
              <div className="pt-1">
                <RhTablePagination
                  totalItems={data.total}
                  page={Math.min(data.page, pages)}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={(next) => {
                    setPageSize(next);
                    setPage(1);
                  }}
                  ariaLabel="Pagination du journal d’audit"
                />
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
