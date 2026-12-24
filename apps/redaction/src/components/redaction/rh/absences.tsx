'use client';
import { CalendarX } from 'lucide-react';
import { useRhNotice } from './use-rh-notice';

import { useEffect, useState, type FormEvent } from 'react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { RhDecisionSheet, RhDetailRow, RhFormSheet, RhQueueCard, RhQueueState, RhSegmentedTabs, RhStickyAction, RhStickySpacer } from './rh-mobile-kit';
import { daysInclusive, formatDays, QUEUE_LIMIT, queueUrl, shortDate, type QueueAbsence } from '@/lib/redaction/rh/queues';
import { validateAbsence, validateDecision, type Absence, type AbsenceDecision, type AbsenceStatus } from '@/lib/redaction/rh/absences';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';

const labels: Record<AbsenceStatus, string> = { pending: 'En attente', approved: 'Approuvée', rejected: 'Refusée', cancelled: 'Annulée' };

export function Absences() {
  const [people, setPeople] = useState<Collaborator[]>([]);
  const [personId, setPersonId] = useState('');
  const [items, setItems] = useState<Absence[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useRhNotice('error');
  const [message, setMessage] = useRhNotice('success');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  // Révision 5 (mobile) : file « À traiter » de toute l’équipe par défaut, vue « Par collaborateur » inchangée.
  const [tab, setTab] = useState<'queue' | 'person'>('queue');
  const [queue, setQueue] = useState<QueueAbsence[]>([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueFailed, setQueueFailed] = useState(false);
  const [selected, setSelected] = useState<QueueAbsence | null>(null);
  const [sheetNote, setSheetNote] = useState('');
  const [sheetError, setSheetError] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    const refresh = () => setReload((n) => n + 1);
    window.addEventListener('rh-collaborators-changed', refresh);
    return () => window.removeEventListener('rh-collaborators-changed', refresh);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetchRedaction('/api/redaction/rh/collaborateurs', { cache: 'no-store', signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const data = await r.json();
        const active = data.collaborators.filter((p: Collaborator) => !p.archived);
        setPeople(active);
        setPersonId((current) => active.some((p: Collaborator) => p.id === current) ? current : '');
      }).catch(() => { if (!controller.signal.aborted) setError('Impossible de charger les collaborateurs.'); });
    return () => controller.abort();
  }, [reload]);
  useEffect(() => {
    setItems([]); setNotes({}); setFailed(false);
    if (!personId) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setError('');
    fetchRedaction(`/api/redaction/rh/absences?${new URLSearchParams({ collaboratorId: personId })}`, { cache: 'no-store', signal: controller.signal })
      .then(async (r) => { if (!r.ok) throw new Error(); const data = await r.json(); setItems(data.absences); })
      .catch(() => { if (!controller.signal.aborted) { setFailed(true); setError('Impossible de charger les absences. Vérifiez la migration RH.'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [personId, reload]);

  useEffect(() => {
    const controller = new AbortController();
    setQueueLoading(true); setQueueFailed(false);
    fetchRedaction(queueUrl('/api/redaction/rh/absences'), { cache: 'no-store', signal: controller.signal })
      .then(async (r) => { if (!r.ok) throw new Error(); setQueue((await r.json()).absences); })
      .catch(() => { if (!controller.signal.aborted) setQueueFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setQueueLoading(false); });
    return () => controller.abort();
  }, [reload]);

  /** Retourne vrai si l’opération a réussi (le panneau peut alors se fermer). */
  async function send(method: 'POST' | 'PATCH', body: unknown, done = 'Demande enregistrée.'): Promise<boolean> {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/absences', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Opération impossible.');
      setStartDate(''); setEndDate(''); setCategory(''); setMessage(done);
      setReload((n) => n + 1);
      window.dispatchEvent(new Event('rh-absences-changed'));
      return true;
    } catch (err) { setError(err instanceof Error ? err.message : 'Opération impossible.'); return false; }
    finally { setBusy(false); }
  }
  /** Décision depuis le panneau de la file : même validation et même route PATCH que la vue par collaborateur. */
  async function decideFromSheet(decision: AbsenceDecision) {
    if (!selected) return;
    const payload = validateDecision({ decision, note: sheetNote });
    if (!payload) { setSheetError('Le motif est obligatoire pour un refus ; limitez la note à 500 caractères.'); return; }
    if (decision === 'cancel' && !window.confirm('Annuler cette absence ?')) return;
    setSheetError('');
    const ok = await send('PATCH', { ...payload, id: selected.id, version: selected.version }, decision === 'approve' ? 'Absence approuvée.' : decision === 'reject' ? 'Absence refusée.' : 'Demande annulée.');
    if (ok) { setSelected(null); setSheetNote(''); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = validateAbsence({ collaboratorId: personId, startDate, endDate, category });
    if (!input) { setError('Vérifiez le type et les dates (durée maximale : 366 jours).'); return; }
    void send('POST', input).then((ok) => { if (ok) setFormOpen(false); });
  }
  function decide(item: Absence, decision: AbsenceDecision) {
    const payload = validateDecision({ decision, note: notes[item.id] ?? '' });
    if (!payload) { setError('Le motif est obligatoire pour un refus ; limitez la note à 500 caractères.'); return; }
    if (decision === 'cancel' && !window.confirm('Annuler cette absence ?')) return;
    void send('PATCH', { ...payload, id: item.id, version: item.version });
  }
  // Formulaire unique : en ligne sur ordinateur, dans un panneau bas sur mobile.
  const requestForm = (
      <form onSubmit={submit} className="space-y-3">
        <h3 className="hidden font-semibold lg:block">Enregistrer une demande</h3>
        <label className="block text-sm font-medium">Type (ex. congé annuel)
          <input required maxLength={100} value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Du <input type="date" required min="1900-01-01" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
          <label className="text-sm font-medium">Au <input type="date" required min={startDate || '1900-01-01'} value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
        </div>
        <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy ? 'Enregistrement…' : 'Enregistrer en attente'}</button>
      </form>
  );
  return <section className="space-y-3.5 rounded-xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
    <div><h2 className="font-display text-lg font-bold">Congés et absences</h2>
      <p className="text-xs text-muted-foreground">Suivi et validation des demandes.</p></div>
    {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {message && <p role="status" className="text-sm text-primary">{message}</p>}
    <RhSegmentedTabs label="Affichage des congés" className="lg:hidden" value={tab} onChange={setTab}
      tabs={[{ value: 'queue', label: 'À traiter', count: queueLoading || queueFailed ? null : queue.length }, { value: 'person', label: 'Par collaborateur' }]} />
    <div className={tab === 'queue' ? 'lg:hidden' : 'hidden'}>
      <RhQueueState loading={queueLoading} failed={queueFailed} empty={queue.length === 0} emptyText="Aucune demande en attente dans l’équipe." onRetry={() => setReload((n) => n + 1)}>
        <ul className="space-y-2">
          {queue.map((item) => <RhQueueCard key={item.id} person={item} title={item.category}
            detail={`Du ${shortDate(item.startDate)} au ${shortDate(item.endDate)} · ${formatDays(daysInclusive(item.startDate, item.endDate))}`}
            status={{ label: labels[item.status], tone: 'amber' }} onOpen={() => { setSelected(item); setSheetNote(''); setSheetError(''); }} />)}
        </ul>
        {queue.length >= QUEUE_LIMIT && <p className="mt-2 text-xs text-muted-foreground">Les {QUEUE_LIMIT} demandes les plus anciennes sont affichées.</p>}
      </RhQueueState>
    </div>
    <div className={tab === 'person' ? 'space-y-4' : 'space-y-4 max-lg:hidden'}>
    <label className="block max-w-md text-sm font-medium">Collaborateur
      <select disabled={busy} value={personId} onChange={(event) => { setPersonId(event.target.value); setMessage(''); }} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2">
        <option value="">Sélectionner…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} — {p.team}</option>)}
      </select>
    </label>
    {personId && (loading ? <p className="text-sm">Chargement…</p> : failed ? null : <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-4 lg:space-y-0">
      <div className="space-y-2 lg:col-span-7">
        {items.length === 0 && <p className="text-sm text-muted-foreground">Aucune demande enregistrée.</p>}
        {items.map((item) => <article key={item.id} className="rounded-xl border border-border p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold"><CalendarX aria-hidden className="h-4 w-4 text-rose-600" />{item.category} · {labels[item.status]}</p>
          <p className="text-muted-foreground">Du {item.startDate} au {item.endDate}</p>
          {item.decisionNote && <p className="mt-1">Motif de la dernière décision : {item.decisionNote}</p>}
          {(item.status === 'pending' || item.status === 'approved') && <div className="mt-2.5 space-y-2">
            <label className="block text-xs font-medium">Motif {item.status === 'pending' && '(obligatoire si refus)'}
              <input value={notes[item.id] ?? ''} maxLength={500} onChange={(event) => setNotes({ ...notes, [item.id]: event.target.value })} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm" />
            </label>
            <div className="flex flex-wrap gap-3 text-xs">
              {item.status === 'pending' && <><button type="button" disabled={busy} onClick={() => decide(item, 'approve')} className="font-semibold text-primary hover:underline">Approuver</button>
                <button type="button" disabled={busy} onClick={() => decide(item, 'reject')} className="text-red-700 hover:underline dark:text-red-300">Refuser</button></>}
              <button type="button" disabled={busy} onClick={() => decide(item, 'cancel')} className="hover:underline">Annuler la demande</button>
            </div>
          </div>}
        </article>)}
        {items.length === 500 && <p className="text-xs text-muted-foreground">Les 500 demandes les plus récentes sont affichées.</p>}
      </div>
      <div className="hidden rounded-xl border border-border bg-muted/20 p-4 lg:col-span-5 lg:block"><div className="hidden lg:block">{requestForm}</div></div>
    </div>)}
    </div>
    <RhStickyAction label="Enregistrer une demande" onClick={() => setFormOpen(true)} />
    <RhStickySpacer />
    <RhFormSheet open={formOpen} busy={busy} onClose={() => setFormOpen(false)} eyebrow="Congés et absences" title="Enregistrer une demande">
      <label className="block text-sm font-medium">Collaborateur
        <select required disabled={busy} value={personId} onChange={(event) => setPersonId(event.target.value)} className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2">
          <option value="">Sélectionner…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} — {p.team}</option>)}
        </select>
      </label>
      {error && formOpen && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {requestForm}
    </RhFormSheet>
    <RhDecisionSheet open={!!selected} onClose={() => { if (!busy) setSelected(null); }} eyebrow="Demande d’absence" title={selected ? `${selected.firstName} ${selected.lastName}` : ''}
      busy={busy} note={sheetNote} onNote={setSheetNote} error={sheetError || (selected ? error : '')}
      onApprove={() => void decideFromSheet('approve')} onReject={() => void decideFromSheet('reject')}
      secondary={<button type="button" disabled={busy} onClick={() => void decideFromSheet('cancel')} className="w-full py-2 text-sm font-semibold text-muted-foreground underline">Annuler la demande</button>}>
      {selected && <div>
        <RhDetailRow label="Type" value={selected.category} />
        <RhDetailRow label="Du" value={shortDate(selected.startDate)} />
        <RhDetailRow label="Au" value={shortDate(selected.endDate)} />
        <RhDetailRow label="Durée" value={formatDays(daysInclusive(selected.startDate, selected.endDate))} />
        <RhDetailRow label="Équipe" value={selected.team} />
      </div>}
    </RhDecisionSheet>
  </section>;
}
