'use client';
import { useRhNotice } from './use-rh-notice';

import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { CircleCheck, CircleX, CalendarOff, Plus } from 'lucide-react';
import { RhTablePagination, RhTableSearch, matchesSearchQuery } from './rh-table-controls';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { loadCollaborators } from '@/lib/redaction/rh/collaborators-client';
import { daysToReview, isValidMonth, validateActivity, type Activity, type ActivityStatus } from '@/lib/redaction/rh/activities';
import type { Absence } from '@/lib/redaction/rh/absences';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';

const labels: Record<ActivityStatus, string> = {
  effectuee: 'Prestation effectuée',
  absence_signalee: 'Absence signalée — à examiner',
  absence_justifiee: 'Absence justifiée (validation admin)',
};

export function Activities({ initialMonth, today }: { initialMonth: string; today: string }) {
  const [people, setPeople] = useState<Collaborator[]>([]);
  const [personId, setPersonId] = useState('');
  const [month, setMonth] = useState(initialMonth);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [error, setError] = useRhNotice('error');
  const [message, setMessage] = useRhNotice('success');
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [date, setDate] = useState('');
  const [status, setStatus] = useState<ActivityStatus>('effectuee');
  const [description, setDescription] = useState('');
  const person = people.find((item) => item.id === personId);

  useEffect(() => {
    const controller = new AbortController();
    loadCollaborators()
      .then((list) => {
        const active = list.filter((p: Collaborator) => !p.archived);
        setPeople(active);
        setPersonId((current) => active.some((p: Collaborator) => p.id === current) ? current : '');
      })
      .catch(() => { if (!controller.signal.aborted) setError('Impossible de charger les collaborateurs. Vérifiez la configuration RH.'); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const refresh = () => setReload((n) => n + 1);
    window.addEventListener('rh-collaborators-changed', refresh);
    window.addEventListener('rh-absences-changed', refresh);
    window.addEventListener('rh-submissions-changed', refresh);
    return () => { window.removeEventListener('rh-collaborators-changed', refresh); window.removeEventListener('rh-absences-changed', refresh); window.removeEventListener('rh-submissions-changed', refresh); };
  }, []);

  useEffect(() => {
    setActivities([]); setAbsences([]); setLoadFailed(false); setEditing(null); setDate(''); setDescription(''); setStatus('effectuee');
    if (!personId || !isValidMonth(month)) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setError('');
    const query = new URLSearchParams({ collaboratorId: personId, month });
    Promise.all([
      fetchRedaction(`/api/redaction/rh/prestations?${query}`, { cache: 'no-store', signal: controller.signal }),
      fetchRedaction(`/api/redaction/rh/absences?${query}`, { cache: 'no-store', signal: controller.signal }),
    ])
      .then(async ([activityResponse, absenceResponse]) => {
        if (!activityResponse.ok || !absenceResponse.ok) throw new Error();
        const [activityData, absenceData] = await Promise.all([activityResponse.json(), absenceResponse.json()]);
        setActivities(activityData.activities);
        setAbsences(absenceData.absences);
      })
      .catch(() => { if (!controller.signal.aborted) { setLoadFailed(true); setError('Impossible de charger les prestations. Vérifiez la migration de la base RH.'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [personId, month, reload]);

  const missing = person && isValidMonth(month) && !loading && !loadFailed
    ? daysToReview(month, today, person.startDate, activities.map((item) => item.date), absences) : [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage('');
    const activity = validateActivity({ collaboratorId: personId, date, status, description });
    if (!activity || !date.startsWith(`${month}-`)) { setError('Vérifiez la date, le statut et la description.'); return; }
    setBusy(true);
    try {
      const response = await fetchRedaction('/api/redaction/rh/prestations', {
        method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activity, ...(editing ? { id: editing.id, version: editing.version } : {}) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Enregistrement impossible.');
      setMessage('Prestation enregistrée.'); setFormOpen(false); setEditing(null); setOpenRowId(null); setReload((n) => n + 1);
    } catch (err) { setError(err instanceof Error ? err.message : 'Enregistrement impossible.'); }
    finally { setBusy(false); }
  }

  const filteredActivities = activities.filter((item) =>
    matchesSearchQuery(searchQuery, [item.date, labels[item.status], item.description]),
  );
  const totalPages = Math.max(1, Math.ceil(filteredActivities.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedActivities = filteredActivities.slice((safePage - 1) * pageSize, safePage * pageSize);

  return <section className="space-y-3.5 rounded-xl border border-border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-lg font-bold">Relevés journaliers</h2>
      {person && <button type="button" onClick={() => { setFormOpen((open) => !open); setEditing(null); setDate(''); setStatus('effectuee'); setDescription(''); setError(''); }} className="hidden items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 lg:inline-flex">
        <Plus className="h-3.5 w-3.5" /> {formOpen && !editing ? 'Fermer' : 'Nouveau relevé'}
      </button>}
    </div>
    {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {message && <p role="status" className="text-sm text-primary">{message}</p>}
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[240px_150px_minmax(0,1fr)]">
      <label className="text-xs font-semibold text-muted-foreground">Collaborateur
        <select disabled={busy} value={personId} onChange={(event) => { setPersonId(event.target.value); setMessage(''); setPage(1); setFormOpen(false); setOpenRowId(null); }} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-normal text-foreground">
          <option value="">Sélectionner…</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} — {p.team}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold text-muted-foreground">Mois
        <input disabled={busy} type="month" min="1900-01" max="9999-12" value={month} onChange={(event) => { setMonth(event.target.value); setMessage(''); setPage(1); }} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-normal text-foreground" />
      </label>
      <div className="text-xs font-semibold text-muted-foreground sm:col-span-2 lg:col-span-1">Recherche
        <RhTableSearch
          value={searchQuery}
          onChange={(val) => { setSearchQuery(val); setPage(1); }}
          placeholder="Rechercher date, statut, description…"
          ariaLabel="Rechercher dans les relevés journaliers"
          className="mt-1"
        />
      </div>
    </div>
    {person && <>
      {loading ? <p className="text-sm">Chargement…</p> : loadFailed ? null : <>
        <div className="rounded-lg bg-muted/60 px-3.5 py-2.5 text-xs">
          {!person.startDate ? <p>Date d’arrivée non renseignée.</p> : <>
            <p className="flex items-center gap-1.5 font-semibold"><CircleX aria-hidden className="h-4 w-4 text-amber-600" />Journées sans relevé validé : {missing.length}</p>
            <p className="mt-1 text-muted-foreground">{missing.length ? missing.join(' · ') : 'Aucune journée sans relevé validé sur la période écoulée.'}</p>
          </>}

        </div>
        {(formOpen || editing) && (
          <form onSubmit={submit} className="hidden space-y-3 rounded-xl border border-border bg-muted/20 p-3.5 lg:block">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{editing ? `Modifier le relevé du ${editing.date}` : 'Nouveau relevé journalier'}</h3>
              <button type="button" onClick={() => { setEditing(null); setFormOpen(false); setDate(''); setDescription(''); setStatus('effectuee'); }} className="text-xs font-semibold text-muted-foreground hover:text-foreground">Fermer</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-[150px_220px_minmax(0,1fr)_auto] sm:items-end">
              <label className="text-xs font-medium">Date
                <input type="date" required disabled={!!editing} min={`${month}-01`} max={today} value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs" />
              </label>
              <label className="text-xs font-medium">Statut
                <select value={status} onChange={(event) => setStatus(event.target.value as ActivityStatus)} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs">
                  {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="block text-xs font-medium">Description {status === 'effectuee' ? '(obligatoire)' : '(facultative)'}
                <input value={description} maxLength={500} required={status === 'effectuee'} onChange={(event) => setDescription(event.target.value)} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs" />
              </label>
              <button disabled={busy} type="submit" className="h-9 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
            </div>
          </form>
        )}

        {/* Desktop (>= lg) : tableau compact paginé avec actions en toggle */}
        <div className="hidden overflow-x-auto rounded-xl border border-border lg:block">
          {filteredActivities.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Aucun relevé pour ces critères.</p>
          ) : (
            <>
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Date</th>
                    <th className="px-3 py-2.5 font-semibold">Statut</th>
                    <th className="px-3 py-2.5 font-semibold">Description</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pagedActivities.map((item) => {
                    const isOpen = openRowId === item.id;
                    return (
                      <Fragment key={item.id}>
                        <tr className={`transition-colors ${isOpen ? 'bg-primary/[0.04]' : 'hover:bg-muted/30'}`}>
                          <td className="whitespace-nowrap px-3 py-2 font-medium tabular-nums">{item.date}</td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              item.status === 'effectuee'
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
                            }`}>
                              {item.status === 'effectuee' ? <CircleCheck aria-hidden className="h-3 w-3" /> : <CalendarOff aria-hidden className="h-3 w-3" />}
                              {labels[item.status]}
                            </span>
                          </td>
                          <td className="max-w-md px-3 py-2 text-muted-foreground">
                            <p className="truncate">{item.description || '—'}</p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right">
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() => setOpenRowId(isOpen ? null : item.id)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                isOpen ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted'
                              }`}
                            >
                              {isOpen ? 'Fermer' : 'Actions'}
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-muted/25">
                            <td colSpan={4} className="px-4 py-3">
                              {item.description && <p className="mb-2 whitespace-pre-wrap text-xs text-foreground">{item.description}</p>}
                              <button
                                disabled={busy}
                                type="button"
                                className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15"
                                onClick={() => { setEditing(item); setFormOpen(true); setDate(item.date); setStatus(item.status); setDescription(item.description); setOpenRowId(null); setError(''); setMessage(''); }}
                              >
                                Modifier ce relevé
                              </button>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
              <RhTablePagination
                totalItems={filteredActivities.length}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                ariaLabel="Pagination des relevés journaliers"
              />
            </>
          )}
        </div>

        <div className="space-y-4 lg:hidden">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Relevés enregistrés</h3>
            {filteredActivities.length === 0 && <p className="text-sm text-muted-foreground">Aucun relevé pour ce mois.</p>}
            {filteredActivities.map((item) => <article key={item.id} className="rounded-lg border border-border p-3 text-sm">
              <p className="flex items-center gap-2 font-semibold">{item.status === 'effectuee' ? <CircleCheck aria-hidden className="h-4 w-4 text-emerald-600" /> : <CalendarOff aria-hidden className="h-4 w-4 text-amber-600" />}{item.date} — {labels[item.status]}</p>
              {item.description && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{item.description}</p>}
              <button disabled={busy} type="button" className="mt-2 text-xs font-semibold text-primary hover:underline" onClick={() => { setEditing(item); setDate(item.date); setStatus(item.status); setDescription(item.description); setError(''); setMessage(''); }}>Modifier</button>
            </article>)}
          </div>
          <form onSubmit={submit} className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
            <h3 className="text-sm font-semibold">{editing ? 'Modifier le relevé' : 'Enregistrer un relevé journalier'}</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
              <label className="text-sm font-medium">Date
                <input type="date" required disabled={!!editing} min={`${month}-01`} max={today} value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" />
              </label>
              <label className="text-sm font-medium">Statut
                <select value={status} onChange={(event) => setStatus(event.target.value as ActivityStatus)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2">
                  {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-sm font-medium">Description {status === 'effectuee' ? '(obligatoire)' : '(facultative)'}
              <input value={description} maxLength={500} required={status === 'effectuee'} onChange={(event) => setDescription(event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" />
            </label>
            <div className="flex gap-3">
              <button disabled={busy} type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
              {editing && <button type="button" onClick={() => { setEditing(null); setDate(''); setDescription(''); setStatus('effectuee'); }} className="text-sm underline">Annuler</button>}
            </div>
          </form>
        </div>
      </>}
    </>}
  </section>;
}
