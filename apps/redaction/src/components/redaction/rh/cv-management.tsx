'use client';

/**
 * Module CV — écran RH « CV des collaborateurs » : file « À valider », suivi de campagne par équipe,
 * demandes (relance) et export CSV. La RH ne modifie jamais le contenu d'un CV : elle valide,
 * demande une correction motivée, marque les pièces « Justifié » et demande/relance. Aucune sanction.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Download, FileText, Loader2, RefreshCw, Send, XCircle } from 'lucide-react';
import { RhFilterChips, RhPersonAvatar, RhQueueState, RhStatusPill } from '@/components/redaction/rh/rh-mobile-kit';
import { formatDays, shortDate } from '@/lib/redaction/rh/queues';
import { CV_VERSION_STATUS_LABELS, CV_VERSION_STATUS_TONES } from '@/lib/redaction/rh/cv';
import { CvValidationSheet } from '@/components/redaction/rh/cv-validation-sheet';
import type { CvTrackingRow } from '@/lib/redaction/rh/cv-db';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';

interface QueueItem {
  versionId: string; documentId: string; collaboratorId: string; firstName: string; lastName: string;
  team: string | null; hasPhoto: boolean; language: 'fr' | 'en'; submittedAt: string; contentHash: string;
  dueDate: string | null; requestMessage: string;
}
interface RequestItem {
  id: string; collaboratorId: string; firstName: string; lastName: string; team: string | null;
  status: 'ouverte' | 'repondue' | 'annulee'; dueDate: string | null; message: string; createdAt: string; requestedBy: string;
}
type Tab = 'valider' | 'suivi' | 'demandes';

async function fetchQueue(): Promise<{ queue: QueueItem[]; tracking: CvTrackingRow[]; requests: RequestItem[] }> {
  const response = await fetch('/api/redaction/rh/cv/demandes', { cache: 'no-store' });
  const data = await response.json() as { queue?: QueueItem[]; tracking?: CvTrackingRow[]; requests?: RequestItem[]; error?: string };
  if (!response.ok) throw new Error(data.error ?? 'Chargement impossible.');
  return { queue: data.queue ?? [], tracking: data.tracking ?? [], requests: data.requests ?? [] };
}

export function CvManagement({ canManage }: { canManage: boolean }) {
  const [tab, setTab] = useState<Tab>('valider');
  const [data, setData] = useState<{ queue: QueueItem[]; tracking: CvTrackingRow[]; requests: RequestItem[] } | null>(null);
  const [people, setPeople] = useState<Collaborator[]>([]);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [teamFilter, setTeamFilter] = useState('toutes');
  const [validation, setValidation] = useState<QueueItem | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);

  const reload = useCallback(async () => {
    setFailed(false);
    try {
      const [queueData, peopleData] = await Promise.all([
        fetchQueue(),
        fetch('/api/redaction/rh/collaborateurs', { cache: 'no-store' }).then((response) => response.json() as Promise<{ collaborators?: Collaborator[] }>),
      ]);
      setData(queueData);
      setPeople(peopleData.collaborators ?? []);
    } catch { setFailed(true); }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const teams = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of data?.tracking ?? []) {
      const key = row.team || 'Sans équipe';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [{ value: 'toutes', label: 'Toutes les équipes' }, ...[...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([value]) => ({ value, label: value }))];
  }, [data?.tracking]);

  const tracked = useMemo(() => (data?.tracking ?? []).filter((row) => teamFilter === 'toutes' || (row.team || 'Sans équipe') === teamFilter), [data?.tracking, teamFilter]);

  const stats = useMemo(() => {
    const rows = data?.tracking ?? [];
    return {
      aValider: data?.queue?.length ?? 0,
      valider: rows.filter((row) => row.referenceStatus === 'validee').length,
      enAttente: rows.filter((row) => row.requestStatus === 'ouverte').length,
      sansReponse: rows.filter((row) => row.requestStatus === 'ouverte' && !row.submittedAt && !row.draftStatus).length,
    };
  }, [data]);

  async function remind(requestId: string) {
    setBusyId(requestId); setError(null);
    try {
      const response = await fetch('/api/redaction/rh/cv/demandes', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'relancer', requestId }),
      });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        setError(body.error ?? 'Relance impossible.');
      }
      await reload();
    } catch { setError('Relance impossible.'); }
    finally { setBusyId(null); }
  }

  function exportCsv() {
    const rows = [['Prénom', 'Nom', 'Équipe', 'Demande', 'Échéance', 'Brouillon', 'Référence', 'Statut', 'Validée le']];
    for (const row of tracked) {
      rows.push([row.firstName, row.lastName, row.team ?? '', row.requestStatus ?? 'aucune', row.dueDate ?? '', row.draftStatus ?? '', row.reference ?? '', row.referenceStatus ? CV_VERSION_STATUS_LABELS[row.referenceStatus] : '', row.validatedAt ?? '']);
    }
    const csv = rows.map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `rh-suivi-cv-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">CV des collaborateurs</h1>
          <p className="mt-1 text-sm text-muted-foreground">Le CV est une pièce administrative : la RH valide ou demande une correction motivée, jamais de modification du contenu. Aucun CV incomplet n&apos;entraîne de sanction, seulement des rappels.</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold">
            <Download className="h-4 w-4" /> Export CSV</button>
          {canManage && <button type="button" onClick={() => setRequestOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">
            <Send className="h-4 w-4" /> Demander un CV</button>}
        </div>
      </header>

      <div className="flex flex-wrap gap-2 text-xs">
        <RhStatusPill tone="sky">{stats.aValider} à valider</RhStatusPill>
        <RhStatusPill tone="green">{stats.valider} validés</RhStatusPill>
        <RhStatusPill tone="amber">{stats.enAttente} demandes ouvertes</RhStatusPill>
        <RhStatusPill tone="red">{stats.sansReponse} sans réponse</RhStatusPill>
      </div>

      <div role="tablist" aria-label="Écrans CV" className="flex gap-1">
        {([['valider', `À valider (${stats.aValider})`], ['suivi', 'Suivi de campagne'], ['demandes', 'Demandes']] as [Tab, string][]).map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tab === value} type="button" onClick={() => setTab(value)}
            className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${tab === value ? 'bg-primary text-primary-foreground' : 'border border-border'}`}>{label}</button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}</p>}

      <RhQueueState loading={!data && !failed} failed={failed} empty={Boolean(data) && ((tab === 'valider' && (data?.queue.length ?? 0) === 0) || (tab === 'demandes' && (data?.requests.length ?? 0) === 0))}
        emptyText={tab === 'valider' ? 'Aucun CV en attente de validation.' : 'Aucune demande de CV.'} onRetry={() => void reload()}>
        {data && tab === 'valider' && <ul className="space-y-2">
          {data.queue.map((item) => (
            <li key={item.versionId} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3">
              <RhPersonAvatar collaboratorId={item.collaboratorId} firstName={item.firstName} lastName={item.lastName} hasPhoto={item.hasPhoto} />
              <div className="min-w-0 flex-1">
                <Link href={`/rh/equipe/${item.collaboratorId}/cv`} className="font-semibold text-primary hover:underline">{item.firstName} {item.lastName}</Link>
                <p className="text-xs text-muted-foreground">
                  Soumis le {shortDate(item.submittedAt)} · CV {item.language === 'en' ? 'anglais' : 'français'}
                  {item.dueDate ? ` · échéance ${shortDate(item.dueDate)} (${formatDays(daysBetween(new Date(), item.dueDate))})` : ''}
                  {item.requestMessage ? ` · « ${item.requestMessage} »` : ''}
                </p>
              </div>
              <RhStatusPill tone="sky">Soumis</RhStatusPill>
              {canManage && <button type="button" onClick={() => setValidation(item)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">
                <FileText className="h-4 w-4" /> Examiner</button>}
            </li>
          ))}
        </ul>}

        {data && tab === 'suivi' && <div className="space-y-3">
          <RhFilterChips options={teams} value={teamFilter} onChange={setTeamFilter} label="Filtrer par équipe" />
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Collaborateur</th><th className="px-3 py-2">Équipe</th><th className="px-3 py-2">Demande</th>
                  <th className="px-3 py-2">Échéance</th><th className="px-3 py-2">Brouillon</th><th className="px-3 py-2">Référence</th><th className="px-3 py-2">Statut</th>
                </tr>
              </thead>
              <tbody>
                {tracked.map((row) => (
                  <tr key={row.collaboratorId} className="border-t border-border">
                    <td className="px-3 py-2"><Link href={`/rh/equipe/${row.collaboratorId}/cv`} className="font-semibold text-primary hover:underline">{row.firstName} {row.lastName}</Link></td>
                    <td className="px-3 py-2 text-muted-foreground">{row.team || '—'}</td>
                    <td className="px-3 py-2">{row.requestStatus === 'ouverte' ? <RhStatusPill tone="amber">Ouverte</RhStatusPill> : row.requestStatus === 'repondue' ? <RhStatusPill tone="green">Répondue</RhStatusPill> : row.requestStatus === 'annulee' ? <RhStatusPill tone="slate">Annulée</RhStatusPill> : '—'}</td>
                    <td className="px-3 py-2 text-muted-foreground">{row.dueDate ? shortDate(row.dueDate) : '—'}</td>
                    <td className="px-3 py-2 text-muted-foreground">{row.draftStatus === 'soumis' ? 'Soumis' : row.draftStatus === 'brouillon' ? 'Brouillon' : '—'}</td>
                    <td className="px-3 py-2 font-mono text-xs">{row.reference ?? '—'}</td>
                    <td className="px-3 py-2">{row.referenceStatus ? <RhStatusPill tone={CV_VERSION_STATUS_TONES[row.referenceStatus]}>{CV_VERSION_STATUS_LABELS[row.referenceStatus]}</RhStatusPill> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>}

        {data && tab === 'demandes' && <ul className="space-y-2">
          {data.requests.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{item.firstName} {item.lastName}{item.team ? ` · ${item.team}` : ''}</p>
                <p className="text-xs text-muted-foreground">
                  Demandé le {shortDate(item.createdAt)}{item.dueDate ? ` · échéance ${shortDate(item.dueDate)}` : ' · sans échéance'}
                  {item.message ? ` · « ${item.message} »` : ''}
                </p>
              </div>
              {item.status === 'ouverte' ? <RhStatusPill tone="amber">Ouverte</RhStatusPill> : item.status === 'repondue' ? <RhStatusPill tone="green">Répondue</RhStatusPill> : <RhStatusPill tone="slate">Annulée</RhStatusPill>}
              {canManage && item.status === 'ouverte' && <button type="button" disabled={busyId === item.id} onClick={() => void remind(item.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
                {busyId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Relancer</button>}
            </li>
          ))}
        </ul>}
      </RhQueueState>

      {validation && canManage && <CvValidationSheet item={validation} onClose={() => setValidation(null)} onDone={async () => { setValidation(null); await reload(); }} />}
      {requestOpen && <CvRequestSheet people={people} onClose={() => setRequestOpen(false)} onDone={async () => { setRequestOpen(false); await reload(); }} />}
    </div>
  );
}

function daysBetween(from: Date, iso: string): number | null {
  const target = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - from.getTime()) / 86_400_000);
}

/** Demande de CV : une personne, une équipe ou tous — échéance et message facultatifs. */
function CvRequestSheet({ people, onClose, onDone }: { people: Collaborator[]; onClose: () => void; onDone: () => Promise<void> }) {
  const [target, setTarget] = useState<{ type: 'person' | 'team' | 'all'; id?: string }>({ type: 'person' });
  const [dueDate, setDueDate] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true); setError(null);
    try {
      const response = await fetch('/api/redaction/rh/cv/demandes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, dueDate: dueDate || null, message }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) { setError(data.error ?? 'Demande impossible.'); return; }
      await onDone();
    } catch { setError('Demande impossible.'); }
    finally { setBusy(false); }
  }

  const teamOptions = [...new Set(people.map((person) => person.team).filter(Boolean))] as string[];

  return (
    <div role="dialog" aria-modal="true" aria-label="Demander un CV" className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-lg space-y-3 rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl">
        <h2 className="text-lg font-bold">Demander un CV</h2>
        <p className="text-xs text-muted-foreground">Notification in-app, push et e-mail (catégorie « documents »). Rappels automatiques J-3 et à l&apos;échéance. Aucun CV incomplet n&apos;entraîne de sanction.</p>
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Destinataire</legend>
          <label className="flex items-center gap-2 text-sm"><input type="radio" checked={target.type === 'person'} onChange={() => setTarget({ type: 'person' })} /> Une personne</label>
          {target.type === 'person' && (
            <select aria-label="Personne" value={target.id ?? ''} onChange={(event) => setTarget({ type: 'person', id: event.target.value })}
              className="block w-full rounded-xl border border-border bg-background px-3 py-2 text-sm">
              <option value="">Choisir…</option>
              {people.map((person) => <option key={person.id} value={person.id}>{person.lastName} {person.firstName} — {person.team}</option>)}
            </select>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="radio" checked={target.type === 'team'} onChange={() => setTarget({ type: 'team' })} /> Une équipe</label>
          {target.type === 'team' && (
            <select aria-label="Équipe" value={target.id ?? ''} onChange={(event) => setTarget({ type: 'team', id: event.target.value })}
              className="block w-full rounded-xl border border-border bg-background px-3 py-2 text-sm">
              <option value="">Choisir…</option>
              {teamOptions.map((team) => <option key={team} value={team}>{team}</option>)}
            </select>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="radio" checked={target.type === 'all'} onChange={() => setTarget({ type: 'all' })} /> Tous les collaborateurs</label>
        </fieldset>
        <label className="block text-xs">
          <span className="font-semibold text-muted-foreground">Échéance (facultative)</span>
          <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="mt-0.5 block w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" />
        </label>
        <label className="block text-xs">
          <span className="font-semibold text-muted-foreground">Message (facultatif)</span>
          <textarea value={message} maxLength={600} onChange={(event) => setMessage(event.target.value)} rows={2}
            className="mt-0.5 block w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" placeholder="Contexte, précision… (rien n'est inventé)" />
        </label>
        {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-border px-3 py-2 text-sm">Annuler</button>
          <button type="button" disabled={busy || (target.type !== 'all' && !target.id)} onClick={submit}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Envoyer la demande</button>
        </div>
      </div>
    </div>
  );
}