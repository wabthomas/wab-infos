'use client';
import { useRhNotice } from './use-rh-notice';
import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { RhTablePagination, RhTableSearch, matchesSearchQuery } from './rh-table-controls';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { loadCollaborators } from '@/lib/redaction/rh/collaborators-client';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';
import type { YoutubePerformance } from '@/lib/redaction/rh/youtube-performance';
import { validateSubmissionDecision, type Submission, type SubmissionStatus } from '@/lib/redaction/rh/submissions';
import { EMISSION_TYPES, EMISSION_TYPE_LABELS, emissionTypeLabel } from '@/lib/redaction/rh/emission-types';
import { QUEUE_LIMIT, queueUrl, shortDate, type QueueSubmission } from '@/lib/redaction/rh/queues';
import { RhDecisionSheet, RhDetailRow, RhFilterChips, RhFormSheet, RhQueueCard, RhQueueState, RhStickyAction, RhStickySpacer } from './rh-mobile-kit';

const labels: Record<SubmissionStatus, string> = { pending: 'En attente', approved: 'Validée', rejected: 'Refusée', cancelled: 'Annulée' };
export function SubmissionReview({ today = '', youtubeEnabled = false }: { today?: string; youtubeEnabled?: boolean }) {
  const [people, setPeople] = useState<Collaborator[]>([]); const [personId, setPersonId] = useState('');
  const [videos, setVideos] = useState<YoutubePerformance[]>([]);
  const [videosReady, setVideosReady] = useState(false);
  const [videoFormId, setVideoFormId] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState(''), [videoRole, setVideoRole] = useState('');
  const [videoBusy, setVideoBusy] = useState(false), [videoError, setVideoError] = useState('');
  const [items, setItems] = useState<Submission[]>([]); const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useRhNotice('error'); const [message, setMessage] = useRhNotice('success');
  const [adminDate, setAdminDate] = useState(today), [adminDescription, setAdminDescription] = useState(''), [adminType, setAdminType] = useState(''), [adminBusy, setAdminBusy] = useState(false), [adminOpen, setAdminOpen] = useState(false);
  const [loading, setLoading] = useState(false); const [failed, setFailed] = useState(false); const [busy, setBusy] = useState(false); const [reload, setReload] = useState(0);
  // Révision 5 (mobile) : déclarations en attente de toute l’équipe par défaut ; vue par collaborateur inchangée.
  const [view, setView] = useState<'queue' | 'person'>('queue');
  const [queue, setQueue] = useState<QueueSubmission[]>([]);
  const [queueLoading, setQueueLoading] = useState(true), [queueFailed, setQueueFailed] = useState(false);
  const [selected, setSelected] = useState<QueueSubmission | null>(null);
  const [sheetNote, setSheetNote] = useState(''), [sheetError, setSheetError] = useState('');
  const [declareOpen, setDeclareOpen] = useState(false);
  const [desktopScope, setDesktopScope] = useState<'queue' | 'person'>('queue');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setQueueLoading(true); setQueueFailed(false);
    fetchRedaction(queueUrl('/api/redaction/rh/declarations'), { cache: 'no-store', signal: controller.signal })
      .then(async (r) => { if (!r.ok) throw new Error(); setQueue((await r.json()).submissions); })
      .catch(() => { if (!controller.signal.aborted) setQueueFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setQueueLoading(false); });
    return () => controller.abort();
  }, [reload]);
  useEffect(() => {
    const refresh = () => setReload((n) => n + 1);
    window.addEventListener('rh-collaborators-changed', refresh);
    return () => window.removeEventListener('rh-collaborators-changed', refresh);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    loadCollaborators()
      .then((list) => { const active = list.filter((p: Collaborator) => !p.archived); setPeople(active); setPersonId((current) => active.some((p: Collaborator) => p.id === current) ? current : ''); })
      .catch(() => { if (!controller.signal.aborted) setError('Impossible de charger les collaborateurs.'); });
    return () => controller.abort();
  }, [reload]);
  useEffect(() => {
    setItems([]); setNotes({}); setFailed(false);
    if (!personId) { setLoading(false); return; }
    const controller = new AbortController(); setLoading(true); setError('');
    fetchRedaction(`/api/redaction/rh/declarations?${new URLSearchParams({ collaboratorId: personId })}`, { cache: 'no-store', signal: controller.signal })
      .then(async (r) => { if (!r.ok) throw new Error(); const data = await r.json(); setItems(data.submissions); })
      .catch(() => { if (!controller.signal.aborted) { setFailed(true); setError('Impossible de charger les déclarations. Vérifiez la migration RH.'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [personId, reload]);
  useEffect(() => {
    setVideoFormId(null); setVideoError('');
  }, [personId]);
  useEffect(() => {
    if (!youtubeEnabled) return;
    const controller = new AbortController();
    setVideosReady(false);
    fetchRedaction('/api/redaction/rh/performances', { cache: 'no-store', signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error(); setVideos((await response.json()).performances); setVideosReady(true); })
      .catch(() => { if (!controller.signal.aborted) { setVideosReady(false); setVideoError('Liens vidéo indisponibles. Vérifiez le module YouTube.'); } });
    return () => controller.abort();
  }, [youtubeEnabled, reload]);
  async function attachVideo(item: Submission) {
    if (!personId || !videoUrl.trim() || !videoRole.trim()) return;
    setVideoBusy(true); setVideoError(''); setMessage('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/performances', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collaboratorId: personId, submissionId: item.id, url: videoUrl, role: videoRole }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Lien vidéo invalide.');
      setVideoFormId(null); setVideoUrl(''); setVideoRole('');
      setMessage('Vidéo associée. Vérifiez-la, puis validez la prestation et la contribution séparément.');
      setReload(n => n + 1); window.dispatchEvent(new Event('rh-performances-changed'));
    } catch (cause) { setVideoError(cause instanceof Error ? cause.message : 'Association impossible.'); }
    finally { setVideoBusy(false); }
  }
  async function declareForCollaborator(event: React.FormEvent) {
    event.preventDefault();
    if (!personId || !adminDescription.trim()) return;
    setAdminBusy(true); setError(''); setMessage('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/declarations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collaboratorId: personId, date: adminDate, description: adminDescription, typeEmission: adminType || undefined }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Déclaration impossible.');
      setAdminDescription(''); setAdminType(''); setAdminOpen(false); setDeclareOpen(false);
      setMessage('Prestation déclarée par l’administration et validée d’office.');
      setReload(n => n + 1); window.dispatchEvent(new Event('rh-submissions-changed'));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Déclaration impossible.'); }
    finally { setAdminBusy(false); }
  }
  async function decide(item: Pick<Submission, 'id' | 'version'>, decision: 'approve' | 'reject', note = notes[item.id] ?? ''): Promise<boolean> {
    const payload = validateSubmissionDecision({ decision, note });
    if (!payload) { setError('Le motif est obligatoire pour un refus ; limitez la note à 500 caractères.'); return false; }
    setBusy(true); setError(''); setMessage('');
    try {
      const r = await fetchRedaction('/api/redaction/rh/declarations', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, version: item.version, ...payload }) });
      const data = await r.json(); if (!r.ok) throw new Error(data.error || 'Décision impossible.');
      setMessage('Décision enregistrée.'); setReload((n) => n + 1); window.dispatchEvent(new Event('rh-submissions-changed'));
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'Décision impossible.'); return false; }
    finally { setBusy(false); }
  }
  /** Décision depuis la file : même validation et même route PATCH que la vue par collaborateur. */
  async function decideFromSheet(decision: 'approve' | 'reject') {
    if (!selected) return;
    if (!validateSubmissionDecision({ decision, note: sheetNote })) { setSheetError('Le motif est obligatoire pour un refus ; limitez la note à 500 caractères.'); return; }
    setSheetError('');
    if (await decide(selected, decision, sheetNote)) { setSelected(null); setSheetNote(''); }
  }
  useEffect(() => {
    // Pastille de l’onglet mobile « À valider » (RhPrestationsTabs).
    window.dispatchEvent(new CustomEvent('rh-queue-count', { detail: { key: 'declarations', count: queueLoading || queueFailed ? null : queue.length } }));
  }, [queue, queueLoading, queueFailed]);
  const selectedVideo = selected ? videos.find(video => video.submissionId === selected.id) : undefined;
  const selectedPerson = people.find((entry) => entry.id === personId);
  const desktopUsingQueue = desktopScope === 'queue' || !personId;
  const desktopSourceRows = desktopUsingQueue
    ? queue.map((item) => ({
        id: item.id,
        collaboratorId: item.collaboratorId,
        collaboratorName: `${item.firstName} ${item.lastName}`,
        team: item.team,
        date: item.date,
        description: item.description,
        typeEmission: item.typeEmission,
        status: item.status,
        source: 'employee' as const,
        decisionNote: null as string | null,
        version: item.version,
      }))
    : items.map((item) => ({
        id: item.id,
        collaboratorId: personId,
        collaboratorName: selectedPerson ? `${selectedPerson.firstName} ${selectedPerson.lastName}` : '',
        team: selectedPerson?.team ?? '',
        date: item.date,
        description: item.description,
        typeEmission: item.typeEmission,
        status: item.status,
        source: item.source,
        decisionNote: item.decisionNote,
        version: item.version,
      }));
  const filteredDesktopRows = desktopSourceRows.filter((row) => {
    const linked = videos.find((video) => video.submissionId === row.id);
    return matchesSearchQuery(searchQuery, [
      row.collaboratorName,
      row.team,
      row.date,
      row.description,
      row.typeEmission ? (emissionTypeLabel(row.typeEmission) || row.typeEmission) : '',
      labels[row.status],
      linked?.title,
    ]);
  });
  const totalPages = Math.max(1, Math.ceil(filteredDesktopRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedDesktopRows = filteredDesktopRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  return <section className="space-y-3.5 rounded-xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
    <div><h2 className="font-display text-lg font-bold">Déclarations des collaborateurs</h2></div>
    {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {message && <p role="status" className="text-sm text-primary">{message}</p>}
    {videoError && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{videoError}</p>}
    {!youtubeEnabled && <p className="text-xs text-muted-foreground">Lien vidéo : module YouTube non activé.</p>}
    <RhFilterChips label="Déclarations affichées" className="lg:hidden" value={view} onChange={setView}
      options={[{ value: 'queue', label: 'En attente · équipe', count: queueLoading || queueFailed ? null : queue.length }, { value: 'person', label: 'Par collaborateur' }]} />
    <div className={view === 'queue' ? 'lg:hidden' : 'hidden'}>
      <RhQueueState loading={queueLoading} failed={queueFailed} empty={queue.length === 0} emptyText="Aucune déclaration en attente dans l’équipe." onRetry={() => setReload((n) => n + 1)}>
        <ul className="space-y-2">
          {queue.map((item) => {
            const linked = videos.find(video => video.submissionId === item.id);
            return <RhQueueCard key={item.id} person={item} title={`Journée du ${shortDate(item.date)}`} detail={item.description}
              meta={<>{item.typeEmission && <span className="mt-1 mr-1 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">{emissionTypeLabel(item.typeEmission) || item.typeEmission}</span>}{linked && <span className="mt-1 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">Vidéo associée</span>}</>}
              status={{ label: labels[item.status], tone: 'amber' }} onOpen={() => { setSelected(item); setSheetNote(''); setSheetError(''); }} />;
          })}
        </ul>
        {queue.length >= QUEUE_LIMIT && <p className="mt-2 text-xs text-muted-foreground">Les {QUEUE_LIMIT} déclarations les plus anciennes sont affichées.</p>}
      </RhQueueState>
    </div>

    {/* Desktop (>= lg) : tableau compact paginé + recherche instantanée + actions en toggle */}
    <div className="hidden space-y-3 lg:block">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Vue des déclarations" className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
          <button type="button" role="tab" aria-selected={desktopUsingQueue} onClick={() => { setDesktopScope('queue'); setPage(1); setOpenRowId(null); }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition-colors ${desktopUsingQueue ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}>
            En attente · équipe
            <span className="rounded-full bg-primary/10 px-1.5 py-0.2 text-[10px] font-bold text-primary tabular-nums">{queueLoading || queueFailed ? '—' : queue.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={!desktopUsingQueue} onClick={() => { setDesktopScope('person'); setPage(1); setOpenRowId(null); }}
            className={`rounded-md px-3 py-1 font-semibold transition-colors ${!desktopUsingQueue ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}>
            Par collaborateur
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filtrer par collaborateur" disabled={busy || videoBusy} value={personId}
            onChange={(e) => { const next = e.target.value; setPersonId(next); setDesktopScope(next ? 'person' : 'queue'); setPage(1); setOpenRowId(null); setMessage(''); }}
            className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs">
            <option value="">Toute l’équipe (en attente)</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} — {p.team}</option>)}
          </select>
          <RhTableSearch
            value={searchQuery}
            onChange={(val) => { setSearchQuery(val); setPage(1); }}
            placeholder="Rechercher nom, date, type, activité…"
            ariaLabel="Rechercher dans les déclarations"
            className="w-64"
          />
        </div>
      </div>

      {personId && <div className="hidden rounded-lg border border-dashed border-primary/40 bg-primary/[0.03] p-3 lg:block">
        <button type="button" onClick={() => setAdminOpen(open => !open)} aria-expanded={adminOpen} className="text-xs font-semibold text-primary">+ Déclarer une prestation pour ce collaborateur (oubli)</button>
        {adminOpen && <form onSubmit={declareForCollaborator} className="mt-2.5 grid gap-2 sm:grid-cols-[150px_180px_1fr_auto]">
          <label className="block text-xs font-medium">Date<input type="date" required max={today || undefined} value={adminDate} onChange={event => setAdminDate(event.target.value)} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs" /></label>
          <label className="block text-xs font-medium">Type d’émission<select value={adminType} onChange={event => setAdminType(event.target.value)} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"><option value="">Non précisé</option>{EMISSION_TYPES.map((type) => <option key={type} value={type}>{EMISSION_TYPE_LABELS[type]}</option>)}</select></label>
          <label className="block text-xs font-medium">Activités réalisées<input required maxLength={500} value={adminDescription} onChange={event => setAdminDescription(event.target.value)} placeholder="Décrivez la prestation constatée" className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs" /></label>
          <button type="submit" disabled={adminBusy} className="h-9 self-end rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">{adminBusy ? 'Enregistrement…' : 'Déclarer et valider'}</button>
        </form>}
      </div>}

      {(desktopUsingQueue ? queueLoading : loading) ? (
        <p className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">Chargement…</p>
      ) : (desktopUsingQueue ? queueFailed : failed) ? null : filteredDesktopRows.length === 0 ? (
        <p className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">
          {desktopUsingQueue ? 'Aucune déclaration en attente.' : 'Aucune déclaration pour ce collaborateur.'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Date</th>
                <th className="px-3 py-2.5 font-semibold">Collaborateur</th>
                <th className="px-3 py-2.5 font-semibold">Type</th>
                <th className="px-3 py-2.5 font-semibold">Description</th>
                <th className="px-3 py-2.5 font-semibold">Vidéo</th>
                <th className="px-3 py-2.5 font-semibold">Statut</th>
                <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pagedDesktopRows.map((item) => {
                const linked = videos.find((video) => video.submissionId === item.id);
                const isOpen = openRowId === item.id;
                return (
                  <Fragment key={item.id}>
                    <tr className={`transition-colors ${isOpen ? 'bg-primary/[0.04]' : 'hover:bg-muted/30'}`}>
                      <td className="whitespace-nowrap px-3 py-2 font-medium tabular-nums">{item.date}</td>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-foreground">{item.collaboratorName || '—'}</p>
                        {item.team && <p className="text-[11px] text-muted-foreground">{item.team}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {item.typeEmission ? (
                          <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                            {emissionTypeLabel(item.typeEmission) || item.typeEmission}
                          </span>
                        ) : '—'}
                      </td>
                      <td className="max-w-[260px] px-3 py-2 text-muted-foreground">
                        <p className="truncate">{item.description}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {linked ? (
                          <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Associée</span>
                        ) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          item.status === 'approved'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : item.status === 'rejected'
                              ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                              : 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
                        }`}>
                          {labels[item.status]}
                        </span>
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
                          {isOpen ? <>Fermer <ChevronUp className="h-3 w-3" /></> : <>Gérer <ChevronDown className="h-3 w-3" /></>}
                        </button>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-muted/25">
                        <td colSpan={7} className="space-y-2.5 px-4 py-3 text-xs">
                          <p className="whitespace-pre-wrap text-foreground">{item.description}</p>
                          {item.source === 'admin' && <span className="inline-flex rounded-full bg-slate-500/10 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:text-slate-300">Saisie administration</span>}
                          {item.decisionNote && <p className="text-muted-foreground">Motif : {item.decisionNote}</p>}
                          {youtubeEnabled && videosReady && (linked ? (
                            <div className="rounded-lg border border-border bg-background p-2.5">
                              <p className="font-semibold">Vidéo associée · {linked.status === 'approved' ? 'validée' : linked.status === 'rejected' ? 'refusée' : 'à vérifier'}</p>
                              <a href={linked.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-block text-primary underline">{linked.title} ↗</a>
                              <span className="ml-2 text-muted-foreground">Rôle : {linked.role}</span>
                            </div>
                          ) : !desktopUsingQueue && (item.status === 'pending' || item.status === 'approved') && (
                            <div>
                              <button type="button" disabled={busy || videoBusy} onClick={() => { setVideoFormId(videoFormId === item.id ? null : item.id); setVideoUrl(''); setVideoRole(''); setVideoError(''); }} className="rounded-lg border border-primary/40 px-2.5 py-1 font-semibold text-primary">
                                {videoFormId === item.id ? 'Fermer vidéo' : '+ Ajouter le lien vidéo manquant'}
                              </button>
                              {videoFormId === item.id && (
                                <form onSubmit={(event) => { event.preventDefault(); void attachVideo({ id: item.id } as Submission); }} className="mt-2 grid gap-2 rounded-lg border border-border bg-background p-2.5 sm:grid-cols-[1fr_200px_auto] sm:items-end">
                                  <label className="block text-xs font-medium">Lien YouTube officiel<input required type="url" maxLength={300} disabled={videoBusy} value={videoUrl} onChange={event => setVideoUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=…" className="mt-1 block h-8 w-full rounded-lg border border-border bg-background px-2.5 text-xs" /></label>
                                  <label className="block text-xs font-medium">Rôle<input required maxLength={80} disabled={videoBusy} value={videoRole} onChange={event => setVideoRole(event.target.value)} placeholder="Journaliste, monteur…" className="mt-1 block h-8 w-full rounded-lg border border-border bg-background px-2.5 text-xs" /></label>
                                  <button type="submit" disabled={videoBusy} className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50">{videoBusy ? 'Vérification…' : 'Associer'}</button>
                                </form>
                              )}
                            </div>
                          ))}
                          {item.status === 'pending' && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <input
                                placeholder="Motif (obligatoire en cas de refus)…"
                                maxLength={500}
                                value={notes[item.id] ?? ''}
                                onChange={(e) => setNotes({ ...notes, [item.id]: e.target.value })}
                                className="h-8 min-w-64 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs"
                              />
                              <button type="button" disabled={busy || videoBusy} onClick={() => void decide(item, 'approve')} className="h-8 rounded-lg bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-50">Valider</button>
                              <button type="button" disabled={busy || videoBusy} onClick={() => void decide(item, 'reject')} className="h-8 rounded-lg border border-rose-500/40 px-3 font-semibold text-rose-700 dark:text-rose-300 disabled:opacity-50">Refuser</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          <RhTablePagination
            totalItems={filteredDesktopRows.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            ariaLabel="Pagination des déclarations"
          />
        </div>
      )}
    </div>

    <div className={view === 'person' ? 'space-y-3.5 lg:hidden' : 'hidden'}>
    <label className="block max-w-md text-sm font-medium">Collaborateur<select disabled={busy || videoBusy} value={personId} onChange={(e) => { setPersonId(e.target.value); setMessage(''); }} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2"><option value="">Sélectionner…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} — {p.team}</option>)}</select></label>
    {personId && <div className="hidden rounded-lg border border-dashed border-primary/40 bg-primary/[0.03] p-3 lg:block">
      <button type="button" onClick={() => setAdminOpen(open => !open)} aria-expanded={adminOpen} className="text-sm font-semibold text-primary">+ Déclarer une prestation pour ce collaborateur (oubli)</button>
      {adminOpen && <form onSubmit={declareForCollaborator} className="mt-3 grid gap-2 sm:grid-cols-[150px_180px_1fr_auto]">
        <label className="block text-sm font-medium">Date<input type="date" required max={today || undefined} value={adminDate} onChange={event => setAdminDate(event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
        <label className="block text-sm font-medium">Type d’émission<select value={adminType} onChange={event => setAdminType(event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2"><option value="">Non précisé</option>{EMISSION_TYPES.map((type) => <option key={type} value={type}>{EMISSION_TYPE_LABELS[type]}</option>)}</select></label>
        <label className="block text-sm font-medium">Activités réalisées<input required maxLength={500} value={adminDescription} onChange={event => setAdminDescription(event.target.value)} placeholder="Décrivez la prestation constatée" className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
        <button type="submit" disabled={adminBusy} className="self-end rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{adminBusy ? 'Enregistrement…' : 'Déclarer et valider'}</button>
      </form>}
    </div>}
    {personId && (loading ? <p className="text-sm">Chargement…</p> : failed ? null : <div className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
      {items.length === 0 && <p className="text-sm text-muted-foreground">Aucune déclaration.</p>}
      {items.map((item) => {
        const linked = videos.find(video => video.submissionId === item.id);
        return <article key={item.id} className="rounded-xl border border-border p-3 text-sm">
        <p className="flex flex-wrap items-center gap-2 font-semibold">{item.date} · {labels[item.status]}{item.typeEmission && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">{emissionTypeLabel(item.typeEmission) || item.typeEmission}</span>}{item.source === 'admin' && <span className="rounded-full bg-slate-500/10 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:text-slate-300">Saisie administration</span>}</p><p className="mt-1 text-muted-foreground">{item.description}</p>
        {item.decisionNote && <p className="mt-1">Motif : {item.decisionNote}</p>}
        {!youtubeEnabled && (item.status === 'pending' || item.status === 'approved') && <button type="button" disabled title="Activer d’abord le module YouTube RH" className="mt-3 rounded-lg border border-border px-3 py-2 font-semibold opacity-50">+ Ajouter le lien vidéo manquant · Non activé</button>}
        {youtubeEnabled && videosReady && (linked ? <div className="mt-3 rounded-lg border border-border bg-muted/30 p-3">
          <p className="font-semibold">Vidéo associée · Contribution {linked.status === 'approved' ? 'validée' : linked.status === 'rejected' ? 'refusée' : 'à vérifier'}</p>
          <a href={linked.url} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-primary underline">{linked.title} ↗</a>
          <p className="text-xs text-muted-foreground">Rôle : {linked.role}</p>
          {linked.status === 'pending' && <a href="#performances-youtube" className="mt-2 inline-block text-xs font-semibold text-primary underline">Vérifier la contribution</a>}
        </div> : (item.status === 'pending' || item.status === 'approved') && <div className="mt-3">
          <button type="button" disabled={busy || videoBusy} onClick={() => { setVideoFormId(videoFormId === item.id ? null : item.id); setVideoUrl(''); setVideoRole(''); setVideoError(''); }} aria-expanded={videoFormId === item.id} className="rounded-lg border border-primary px-3 py-2 font-semibold text-primary disabled:opacity-50">{videoFormId === item.id ? 'Fermer le formulaire vidéo' : '+ Ajouter le lien vidéo manquant'}</button>
          {videoFormId === item.id && <form onSubmit={event => { event.preventDefault(); void attachVideo(item); }} className="mt-3 grid gap-2 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2">
            <label className="block">Lien YouTube officiel<input required type="url" maxLength={300} disabled={videoBusy} value={videoUrl} onChange={event => setVideoUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=…" className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
            <label className="block">Rôle du collaborateur dans la vidéo<input required maxLength={80} disabled={videoBusy} value={videoRole} onChange={event => setVideoRole(event.target.value)} placeholder="Journaliste, monteur…" className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
            <button type="submit" disabled={videoBusy} className="rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-50 sm:col-span-2">{videoBusy ? 'Vérification…' : 'Vérifier et associer la vidéo'}</button>
          </form>}
        </div>)}
        {item.status === 'pending' && <div className="mt-3 space-y-2">
          <label className="block">Motif (obligatoire en cas de refus)<input maxLength={500} value={notes[item.id] ?? ''} onChange={(e) => setNotes({ ...notes, [item.id]: e.target.value })} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
          <div className="flex gap-4"><button type="button" disabled={busy || videoBusy || videoFormId === item.id} onClick={() => void decide(item, 'approve')} className="font-semibold text-primary underline">Valider</button><button type="button" disabled={busy || videoBusy} onClick={() => void decide(item, 'reject')} className="text-red-700 underline dark:text-red-300">Refuser</button></div>
        </div>}
      </article>})}
      {items.length === 500 && <p className="text-xs text-muted-foreground">Les 500 déclarations les plus récentes sont affichées.</p>}
    </div>)}
    </div>
    <RhStickyAction label="Déclarer pour un collaborateur" onClick={() => { setAdminDate(today); setDeclareOpen(true); }} />
    <RhStickySpacer />
    <RhFormSheet open={declareOpen} busy={adminBusy} onClose={() => setDeclareOpen(false)} eyebrow="Oubli de déclaration" title="Déclarer une prestation">
      <form onSubmit={declareForCollaborator} className="space-y-3">
        <label className="block text-sm font-medium">Collaborateur<select required disabled={adminBusy} value={personId} onChange={(e) => setPersonId(e.target.value)} className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2"><option value="">Sélectionner…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} — {p.team}</option>)}</select></label>
        <label className="block text-sm font-medium">Date<input type="date" required max={today || undefined} value={adminDate} onChange={event => setAdminDate(event.target.value)} className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2" /></label>
        <label className="block text-sm font-medium">Type d’émission <span className="font-normal text-muted-foreground">(facultatif)</span><select value={adminType} onChange={event => setAdminType(event.target.value)} className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2"><option value="">Non précisé</option>{EMISSION_TYPES.map((type) => <option key={type} value={type}>{EMISSION_TYPE_LABELS[type]}</option>)}</select></label>
        <label className="block text-sm font-medium">Activités réalisées<textarea required rows={3} maxLength={500} value={adminDescription} onChange={event => setAdminDescription(event.target.value)} placeholder="Décrivez la prestation constatée" className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-base" /></label>
        <p className="text-xs text-muted-foreground">La déclaration portera la mention « Saisie par l’administration » et sera validée d’office dans l’historique du collaborateur.</p>
        {error && declareOpen && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        <button type="submit" disabled={adminBusy || !personId} className="min-h-12 w-full rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50">{adminBusy ? 'Enregistrement…' : 'Déclarer et valider'}</button>
      </form>
    </RhFormSheet>
    <RhDecisionSheet open={!!selected} onClose={() => { if (!busy) setSelected(null); }} eyebrow="Déclaration de prestation" title={selected ? `${selected.firstName} ${selected.lastName}` : ''}
      busy={busy} note={sheetNote} onNote={setSheetNote} approveLabel="Valider" error={sheetError || (selected ? error : '')}
      onApprove={() => void decideFromSheet('approve')} onReject={() => void decideFromSheet('reject')}>
      {selected && <div>
        <RhDetailRow label="Journée" value={shortDate(selected.date)} />
        <RhDetailRow label="Type d’émission" value={selected.typeEmission ? (emissionTypeLabel(selected.typeEmission) || selected.typeEmission) : 'Non précisé'} />
        <RhDetailRow label="Équipe" value={selected.team} />
        <p className="mt-3 whitespace-pre-line rounded-xl bg-muted/50 p-3 text-sm">{selected.description}</p>
        {youtubeEnabled && selectedVideo && <div className="mt-3 rounded-xl border border-border p-3 text-sm">
          <p className="font-semibold">Vidéo associée · Contribution {selectedVideo.status === 'approved' ? 'validée' : selectedVideo.status === 'rejected' ? 'refusée' : 'à vérifier'}</p>
          <a href={selectedVideo.url} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-primary underline">{selectedVideo.title} ↗</a>
          <p className="text-xs text-muted-foreground">Rôle : {selectedVideo.role}</p>
          {selectedVideo.status === 'pending' && <a href="#performances-youtube" onClick={() => setSelected(null)} className="mt-2 inline-block text-xs font-semibold text-primary underline">Vérifier la contribution (onglet YouTube)</a>}
        </div>}
        {youtubeEnabled && !selectedVideo && <p className="mt-3 text-xs text-muted-foreground">Aucune vidéo associée. Pour ajouter le lien manquant, ouvrez « Par collaborateur ».</p>}
      </div>}
    </RhDecisionSheet>
  </section>;
}
