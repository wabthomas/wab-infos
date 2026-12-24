'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { RhFormModal } from './rh-form-modal';
import { RhFilterChips, RhStickyAction, RhStickySpacer } from './rh-mobile-kit';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Plus, UsersRound } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';
import { assessArrival, ATTENDANCE_END_TIME, ATTENDANCE_START_TIME, validateAttendanceCorrection, type AttendanceCorrection, type TeamAttendance } from '@/lib/redaction/rh/attendance';

function monthRange(month: string): { from: string; to: string } | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [year, value] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, value, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` };
}

function isExcused(row: TeamAttendance): boolean {
  return row.absenceStatuses?.includes('approved') === true || row.activityStatus === 'absence_justifiee';
}

function activityLabel(status: string | null): string {
  return ({ effectuee: 'Prestation enregistrée', absence_signalee: 'Absence signalée', absence_justifiee: 'Absence justifiée' } as Record<string, string>)[status ?? ''] ?? 'Aucun relevé';
}

function absenceLabel(statuses: string[] | undefined): string {
  if (!statuses?.length) return 'Aucune demande';
  return [...new Set(statuses.map((status) => ({ pending: 'En attente', approved: 'Approuvée', rejected: 'Refusée', cancelled: 'Annulée' } as Record<string, string>)[status] ?? status))].join(', ');
}

function submissionLabel(status: string | null): string {
  return ({ pending: 'En attente de validation', approved: 'Validée', rejected: 'Refusée', cancelled: 'Annulée' } as Record<string, string>)[status ?? ''] ?? 'Aucune déclaration';
}

function historyLabel(history: AttendanceCorrection['history']): string {
  if (!history) return '';
  return `Arrivée ${history.beforeCheckIn ?? '—'} → ${history.afterCheckIn} · Sortie ${history.beforeCheckOut ?? '—'} → ${history.afterCheckOut ?? '—'} · par ${history.actor}`;
}

export function AttendanceReview({ initialMonth, today }: { initialMonth: string; today: string }) {
  const [endTime, setEndTime] = useState(ATTENDANCE_END_TIME);
  useEffect(() => {
    fetchRedaction('/api/redaction/rh/organisation', { cache: 'no-store' })
      .then(async (response) => { if (!response.ok) return; const data = await response.json(); if (data.settings?.attendanceEndTime) setEndTime(data.settings.attendanceEndTime); })
      .catch(() => undefined);
  }, []);
  const [month, setMonth] = useState(initialMonth);
  const [personId, setPersonId] = useState('');
  const [people, setPeople] = useState<Collaborator[]>([]);
  const [rows, setRows] = useState<TeamAttendance[]>([]);
  const [corrections, setCorrections] = useState<AttendanceCorrection[]>([]);
  const [correctionsUnavailable, setCorrectionsUnavailable] = useState(false);
  const [correctionFilter, setCorrectionFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [reviewing, setReviewing] = useState<AttendanceCorrection | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [directOpen, setDirectOpen] = useState(false);
  const [directPersonId, setDirectPersonId] = useState('');
  const [directDate, setDirectDate] = useState('');
  const [directIn, setDirectIn] = useState('');
  const [directOut, setDirectOut] = useState('');
  const [directReason, setDirectReason] = useState('');
  const [directBusy, setDirectBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetchRedaction('/api/redaction/rh/collaborateurs', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json() as { collaborators?: Collaborator[] };
        setPeople((data.collaborators ?? []).filter((person) => !person.archived));
      })
      .catch(() => { if (!controller.signal.aborted) setError('Impossible de charger les collaborateurs.'); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const range = monthRange(month);
    if (!range) { setError('Choisissez un mois valide.'); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setError(''); setRows([]); setTruncated(false);
    const params = new URLSearchParams({ ...range, ...(personId ? { collaboratorId: personId } : {}) });
    fetchRedaction(`/api/redaction/rh/presence?${params}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Chargement des pointages impossible.');
        setRows(data.attendance ?? []); setTruncated(Boolean(data.truncated));
      })
      .catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Chargement impossible.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [month, personId, reload]);

  useEffect(() => {
    const range = monthRange(month);
    if (!range) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ ...range, status: correctionFilter });
    fetchRedaction(`/api/redaction/rh/presence/corrections?${params}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        setCorrections(data.corrections ?? []); setCorrectionsUnavailable(false);
      })
      .catch(() => { if (!controller.signal.aborted) { setCorrections([]); setCorrectionsUnavailable(true); } });
    return () => controller.abort();
  }, [month, correctionFilter, reload]);

  async function decideCorrection(decision: 'approve' | 'reject') {
    if (!reviewing) return;
    if (decision === 'reject' && reviewNote.trim().length < 8) { setError('Un motif de refus de 8 caractères minimum est requis.'); return; }
    setError(''); setReviewBusy(true);
    try {
      const response = await fetchRedaction('/api/redaction/rh/presence/corrections', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: reviewing.id, version: reviewing.version, decision, note: reviewNote.trim() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Décision impossible.');
      setReviewing(null); setReviewNote(''); setNotice(decision === 'approve' ? 'Correction approuvée et historique enregistré.' : 'Demande refusée ; motif conservé dans l’historique.'); setReload((value) => value + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Décision impossible.'); }
    finally { setReviewBusy(false); }
  }

  async function submitDirectCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    const correction = validateAttendanceCorrection({ workDate: directDate, checkIn: directIn, checkOut: directOut, reason: directReason }, today);
    if (!directPersonId || !correction) { setError('Sélectionnez un collaborateur et vérifiez la date, les heures et le motif.'); return; }
    setDirectBusy(true);
    try {
      const response = await fetchRedaction('/api/redaction/rh/presence/corrections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ collaboratorId: directPersonId, ...correction }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Correction impossible.');
      setDirectOpen(false); setMonth(directDate.slice(0, 7)); setDirectDate(''); setDirectIn(''); setDirectOut(''); setDirectReason(''); setNotice('Correction administrative enregistrée avec motif et historique.'); setReload((value) => value + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Correction impossible.'); }
    finally { setDirectBusy(false); }
  }

  const minCorrectionDate = `${Number(today.slice(0, 4)) - 5}${today.slice(4)}`;
  const stats = useMemo(() => ({
    days: new Set(rows.map((row) => row.workDate)).size,
    people: new Set(rows.map((row) => row.collaboratorId)).size,
    incomplete: rows.filter((row) => row.checkIn && !row.checkOut).length,
    afterStart: rows.filter((row) => assessArrival(row.checkIn, isExcused(row), row.workDate) === 'late').length,
  }), [rows]);

  // Révision 5b : les indicateurs « Sorties manquantes » et « Après 07:00 » filtrent la liste (affichage seulement).
  const [rowFilter, setRowFilter] = useState<'all' | 'incomplete' | 'late'>('all');
  const [desktopTab, setDesktopTab] = useState<'attendance' | 'corrections'>('attendance');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const shownRows = rowFilter === 'incomplete' ? rows.filter((row) => row.checkIn && !row.checkOut)
    : rowFilter === 'late' ? rows.filter((row) => assessArrival(row.checkIn, isExcused(row), row.workDate) === 'late') : rows;
  const totalPages = Math.max(1, Math.ceil(shownRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = shownRows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const pageButtons = Array.from(
    { length: Math.min(5, totalPages) },
    (_, index) => Math.max(1, Math.min(safePage - 2, totalPages - 4)) + index,
  );
  const openDirect = () => { setDirectPersonId(personId); setDirectDate(today); setDirectIn(''); setDirectOut(''); setDirectReason(''); setError(''); setDirectOpen(true); };
  const kpi = (value: 'all' | 'incomplete' | 'late') => ({
    'aria-pressed': rowFilter === value,
    onClick: () => { setRowFilter((current) => (current === value && value !== 'all' ? 'all' : value)); setPage(1); },
    className: `rounded-xl p-2.5 text-left transition-colors ${rowFilter === value ? 'bg-primary/10 ring-1 ring-primary/40' : 'bg-muted/70 hover:bg-muted'}`,
  });

  return <section className="space-y-3.5 rounded-xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-display text-lg font-bold">Pointages de présence</h2>
        <p className="text-xs text-muted-foreground">Lun–sam · {ATTENDANCE_START_TIME} – {endTime} (Kinshasa)</p>
      </div>
      <div className="hidden items-center gap-2 lg:flex">
        <div role="tablist" aria-label="Onglets de présence" className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
          <button type="button" role="tab" aria-selected={desktopTab === 'attendance'} onClick={() => setDesktopTab('attendance')}
            className={`rounded-md px-3 py-1 font-semibold transition-colors ${desktopTab === 'attendance' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}>
            Pointages ({shownRows.length})
          </button>
          <button type="button" role="tab" aria-selected={desktopTab === 'corrections'} onClick={() => setDesktopTab('corrections')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition-colors ${desktopTab === 'corrections' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}>
            Corrections
            {!correctionsUnavailable && <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums ${correctionFilter === 'pending' && corrections.length > 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{corrections.length}</span>}
          </button>
        </div>
        <button type="button" disabled={correctionsUnavailable} onClick={openDirect} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
          <Plus className="h-3.5 w-3.5" /> Correction directe
        </button>
      </div>
    </div>

    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[170px_minmax(0,1fr)_210px]">
      <label className="block text-xs font-semibold text-muted-foreground">Mois
        <input type="month" value={month} onChange={(event) => { setMonth(event.target.value); setPage(1); }} className="mt-1 block min-h-9 w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-normal text-foreground" />
      </label>
      <label className="block text-xs font-semibold text-muted-foreground">Collaborateur
        <select value={personId} onChange={(event) => { setPersonId(event.target.value); setPage(1); }} className="mt-1 block min-h-9 w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-normal text-foreground">
          <option value="">Toute l’équipe</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.firstName} {person.lastName} · {person.team}</option>)}
        </select>
      </label>
      <label className="hidden text-xs font-semibold text-muted-foreground sm:block">Demandes de correction
        <select value={correctionFilter} disabled={correctionsUnavailable} onChange={(event) => setCorrectionFilter(event.target.value as typeof correctionFilter)} className="mt-1 block min-h-9 w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-normal text-foreground">
          <option value="pending">En attente</option><option value="approved">Approuvées</option><option value="rejected">Refusées</option><option value="all">Toutes</option>
        </select>
      </label>
    </div>

    {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-primary/[0.06] p-3 text-sm text-primary">{notice}</p>}
    <div className="sm:hidden">
      <RhFilterChips label="Demandes de correction" className="sm:hidden" value={correctionFilter}
        onChange={(value) => { if (!correctionsUnavailable) setCorrectionFilter(value); }}
        options={[{ value: 'pending', label: 'En attente' }, { value: 'approved', label: 'Approuvées' }, { value: 'rejected', label: 'Refusées' }, { value: 'all', label: 'Toutes' }]} />
    </div>

    <div className={desktopTab === 'attendance' ? 'space-y-3' : 'space-y-3 lg:hidden'}>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <button type="button" {...kpi('all')}><CalendarDays className="h-4 w-4 text-primary" /><p className="mt-1.5 text-lg font-bold tabular-nums">{stats.days}</p><p className="text-[11px] text-muted-foreground">Jours pointés</p></button>
      <button type="button" {...kpi('all')}><UsersRound className="h-4 w-4 text-primary" /><p className="mt-1.5 text-lg font-bold tabular-nums">{stats.people}</p><p className="text-[11px] text-muted-foreground">Collaborateurs</p></button>
      <button type="button" {...kpi('incomplete')}><Clock3 className="h-4 w-4 text-primary" /><p className="mt-1.5 text-lg font-bold tabular-nums">{stats.incomplete}</p><p className="text-[11px] text-muted-foreground">Sorties manquantes</p></button>
      <button type="button" {...kpi('late')}><Clock3 className="h-4 w-4 text-primary" /><p className="mt-1.5 text-lg font-bold tabular-nums">{stats.afterStart}</p><p className="text-[11px] text-muted-foreground">Après 07:00</p></button>
    </div>

    {rowFilter !== 'all' && <p role="status" className="flex items-center justify-between gap-2 rounded-xl bg-primary/[0.06] px-3 py-2 text-xs text-primary">Filtre : {rowFilter === 'incomplete' ? 'sorties manquantes' : 'arrivées après 07:00'} ({shownRows.length})<button type="button" onClick={() => { setRowFilter('all'); setPage(1); }} className="font-semibold underline">Tout afficher</button></p>}
    {loading ? <p className="rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Chargement des pointages…</p> : shownRows.length === 0 ? <p className="rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Aucun pointage enregistré pour ce filtre.</p> : <>
      <div className="space-y-2 sm:hidden">
        {shownRows.map((row) => <article key={row.id} className="rounded-xl border border-border bg-background p-3.5">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold">{row.firstName} {row.lastName}</p><p className="mt-0.5 truncate text-xs text-muted-foreground">{row.jobTitle} · {row.team}</p></div><time dateTime={row.workDate} className="shrink-0 text-right text-xs font-semibold tabular-nums">{row.workDate}</time></div>
          <div className="mt-3 grid grid-cols-2 gap-2"><div className="rounded-lg bg-muted/60 px-3 py-2"><p className="text-[10px] text-muted-foreground">Arrivée · Kinshasa</p><p className="mt-0.5 font-bold tabular-nums">{row.checkIn ?? '—'}</p></div><div className="rounded-lg bg-muted/60 px-3 py-2"><p className="text-[10px] text-muted-foreground">Sortie · Kinshasa</p><p className="mt-0.5 font-bold tabular-nums">{row.checkOut ?? '—'}</p></div></div>
          <div className="mt-2 grid gap-1 text-xs text-muted-foreground"><p>Relevé : {activityLabel(row.activityStatus)}</p><p>Déclaration : {submissionLabel(row.submissionStatus)}</p><p>Absence : {absenceLabel(row.absenceStatuses)}</p></div>
          {assessArrival(row.checkIn, isExcused(row), row.workDate) === 'late' && <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-300">Arrivée après 07:00</p>}
          {row.checkIn && !row.checkOut && <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-300">Pointage incomplet</p>}
        </article>)}
      </div>
      <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/70 text-[11px] uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2.5 font-semibold">Date</th><th className="px-3 py-2.5 font-semibold">Collaborateur</th><th className="px-3 py-2.5 font-semibold">Arrivée</th><th className="px-3 py-2.5 font-semibold">Sortie</th><th className="px-3 py-2.5 font-semibold">Suivi journée</th><th className="px-3 py-2.5 font-semibold">Absence</th><th className="px-3 py-2.5 font-semibold">Repère</th></tr></thead>
          <tbody className="divide-y divide-border">{pagedRows.map((row) => <tr key={row.id} className="hover:bg-muted/30"><td className="whitespace-nowrap px-3 py-2 tabular-nums">{row.workDate}</td><td className="px-3 py-2"><p className="font-semibold text-foreground">{row.firstName} {row.lastName}</p><p className="text-[11px] text-muted-foreground">{row.jobTitle} · {row.team}</p></td><td className="whitespace-nowrap px-3 py-2 font-medium tabular-nums">{row.checkIn ?? '—'}</td><td className="whitespace-nowrap px-3 py-2 font-medium tabular-nums">{row.checkOut ?? '—'}</td><td className="px-3 py-2 text-[11px] text-muted-foreground"><p>{activityLabel(row.activityStatus)}</p><p>{submissionLabel(row.submissionStatus)}</p></td><td className="px-3 py-2 text-[11px]">{absenceLabel(row.absenceStatuses)}</td><td className="whitespace-nowrap px-3 py-2">{assessArrival(row.checkIn, isExcused(row), row.workDate) === 'late' ? <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Après 07:00</span> : row.checkIn && !row.checkOut ? <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Sortie manquante</span> : assessArrival(row.checkIn, isExcused(row), row.workDate) === 'not_scheduled' ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Dimanche</span> : row.checkIn ? <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Pointé</span> : '—'}</td></tr>)}</tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-3 py-2 text-xs">
          <div className="flex items-center gap-3 text-muted-foreground">
            <span>{(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, shownRows.length)} sur {shownRows.length}</span>
            <label className="inline-flex items-center gap-1.5">Lignes
              <select aria-label="Lignes par page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="rounded-md border border-border bg-background px-1.5 py-0.5 text-xs text-foreground">
                <option value={15}>15</option><option value={25}>25</option><option value={50}>50</option>
              </select>
            </label>
          </div>
          {totalPages > 1 && <nav aria-label="Pagination des pointages" className="flex items-center gap-1">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} aria-label="Page précédente" className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 font-medium disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /> Précédent</button>
            {pageButtons.map((number) => <button key={number} type="button" aria-current={safePage === number ? 'page' : undefined} onClick={() => setPage(number)} className={`rounded-md border px-2.5 py-1 font-semibold tabular-nums ${safePage === number ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted'}`}>{number}</button>)}
            <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))} aria-label="Page suivante" className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 font-medium disabled:opacity-40">Suivant <ChevronRight className="h-3.5 w-3.5" /></button>
          </nav>}
        </div>
      </div>
      {truncated && <p className="text-xs text-muted-foreground">Affichage limité aux 2 000 pointages les plus récents. Réduisez la période ou filtrez par collaborateur.</p>}
    </>}
    </div>
    <section className={`space-y-3 rounded-xl border border-border bg-background p-3 sm:p-3.5 ${desktopTab === 'corrections' ? '' : 'lg:hidden'}`}>
      <div><h3 className="text-sm font-semibold">Corrections · {correctionFilter === 'pending' ? 'en attente' : correctionFilter === 'all' ? 'tous les statuts' : correctionFilter === 'approved' ? 'approuvées' : 'refusées'}</h3></div>
      {!correctionsUnavailable && corrections.length === 0 && <p className="text-sm text-muted-foreground">Aucune demande pour ce mois et ce filtre.</p>}
      <div className="grid gap-2.5 lg:grid-cols-2">
      {corrections.map((item) => <article key={item.id} className="rounded-xl border border-border p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold">{item.firstName} {item.lastName} · {item.workDate}</p><p className="mt-0.5 text-xs text-muted-foreground">{item.source === 'employee' ? 'Demande collaborateur' : 'Correction directe admin'} · {item.checkIn ? `Arrivée ${item.checkIn}` : ''}{item.checkIn && item.checkOut ? ' · ' : ''}{item.checkOut ? `Sortie ${item.checkOut}` : ''}</p></div><span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${item.status === 'pending' ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300' : item.status === 'approved' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'}`}>{item.status === 'pending' ? 'En attente' : item.status === 'approved' ? 'Approuvée' : 'Refusée'}</span></div><p className="mt-1.5 text-xs">Motif : {item.reason}</p>{item.decisionNote && <p className="mt-1 text-xs text-muted-foreground">Décision : {item.decisionNote}</p>}{item.history && <p className="mt-1 text-xs text-muted-foreground">Historique : {historyLabel(item.history)}</p>}{item.status === 'pending' && <button type="button" onClick={() => { setReviewing(item); setReviewNote(''); setError(''); }} className="mt-2.5 min-h-9 w-full rounded-lg border border-primary/25 bg-primary/[0.06] px-3 text-xs font-semibold text-primary">Examiner et décider</button>}</article>)}
      </div>
    </section>
    <RhStickySpacer />
    {!directOpen && <RhStickyAction label="Correction directe" onClick={openDirect} disabled={correctionsUnavailable} />}
    <RhFormModal open={directOpen} busy={directBusy} onClose={() => setDirectOpen(false)} width="max-w-xl">
      <form onSubmit={submitDirectCorrection} className="min-h-0 w-full space-y-4 overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-primary">Écriture administrative</p><h3 className="mt-1 font-display text-lg font-bold">Ajouter / corriger un pointage</h3></div><button type="button" disabled={directBusy} aria-label="Fermer" onClick={() => setDirectOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-lg">×</button></div>
        <p className="text-xs text-muted-foreground">Heures en heure de Kinshasa. Laissez un champ vide pour conserver l’heure existante.</p>
        {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        <label className="block text-sm font-semibold">Collaborateur<select required value={directPersonId} onChange={(event) => setDirectPersonId(event.target.value)} className="mt-1.5 block min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2.5 font-normal"><option value="">Sélectionner…</option>{people.map((person) => <option key={person.id} value={person.id}>{person.firstName} {person.lastName} · {person.team}</option>)}</select></label>
        <label className="block text-sm font-semibold">Date<input required type="date" min={minCorrectionDate} max={today} value={directDate} onChange={(event) => setDirectDate(event.target.value)} className="mt-1.5 block min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2.5 font-normal" /></label>
        <div className="grid grid-cols-2 gap-3"><label className="block text-sm font-semibold">Arrivée corrigée<input type="time" value={directIn} onChange={(event) => setDirectIn(event.target.value)} className="mt-1.5 block min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2.5 font-normal" /></label><label className="block text-sm font-semibold">Sortie corrigée<input type="time" value={directOut} onChange={(event) => setDirectOut(event.target.value)} className="mt-1.5 block min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2.5 font-normal" /></label></div>
        <label className="block text-sm font-semibold">Motif (8 à 500 caractères)<textarea required minLength={8} maxLength={500} value={directReason} onChange={(event) => setDirectReason(event.target.value)} className="mt-1.5 block min-h-24 w-full rounded-xl border border-border bg-background px-3 py-2.5 font-normal" /></label>
        <button type="submit" disabled={directBusy} className="min-h-12 w-full rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">{directBusy ? 'Enregistrement…' : 'Enregistrer avec historique'}</button>
      </form>
    </RhFormModal>
    <RhFormModal open={Boolean(reviewing)} busy={reviewBusy} onClose={() => setReviewing(null)} width="max-w-xl">
      {reviewing && <>
      <section aria-label="Examiner une demande de correction" className="min-h-0 w-full space-y-4 overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-primary">Demande collaborateur</p><h3 className="mt-1 font-display text-lg font-bold">{reviewing.firstName} {reviewing.lastName} · {reviewing.workDate}</h3></div><button type="button" disabled={reviewBusy} aria-label="Fermer" onClick={() => setReviewing(null)} className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-lg disabled:opacity-50">×</button></div>
        <p className="rounded-xl bg-muted/60 p-3 text-sm">Heures demandées : {reviewing.checkIn ? `arrivée ${reviewing.checkIn}` : ''}{reviewing.checkIn && reviewing.checkOut ? ' · ' : ''}{reviewing.checkOut ? `sortie ${reviewing.checkOut}` : ''}</p>
        <p className="text-sm leading-6">Motif : {reviewing.reason}</p>
        {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        <label className="block text-sm font-semibold">Note de décision<textarea maxLength={500} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Obligatoire en cas de refus (8 caractères minimum)" className="mt-1.5 block min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2.5 font-normal" /></label>
        <div className="grid grid-cols-2 gap-3"><button type="button" disabled={reviewBusy} onClick={() => void decideCorrection('approve')} className="min-h-12 rounded-xl bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-50">{reviewBusy ? 'Traitement…' : 'Approuver'}</button><button type="button" disabled={reviewBusy} onClick={() => void decideCorrection('reject')} className="min-h-12 rounded-xl border border-red-500/30 px-3 font-semibold text-red-700 dark:text-red-300 disabled:opacity-50">Refuser</button></div>
      </section>
      </>}
    </RhFormModal>
  </section>;
}
