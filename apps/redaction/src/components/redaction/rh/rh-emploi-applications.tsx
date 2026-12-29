'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  Search,
  X,
} from 'lucide-react';
import { RhFormModal } from './rh-form-modal';
import { useRhNotice } from './use-rh-notice';
import { fetchRedaction, redactionPublicPath } from '@/lib/redaction/public-path';
import {
  APPLICATION_STATUS_LABELS,
  EMPLOI_APPLICATION_STATUSES,
  type EmploiApplicationRow,
  type EmploiApplicationStatus,
} from '@/lib/redaction/rh/emploi-types';

const STATUS_BADGE: Record<string, string> = {
  SUBMITTED: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  VIEWED: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  SHORTLISTED: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  INTERVIEW: 'bg-purple-500/15 text-purple-700 dark:text-purple-300',
  OFFER: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  HIRED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  REJECTED: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  WITHDRAWN: 'bg-slate-500/15 text-slate-600 dark:text-slate-400',
  SPAM: 'bg-rose-500/20 text-rose-800 dark:text-rose-200',
};

export function RhEmploiApplications({
  initialJobId = '',
  canManage = true,
}: {
  initialJobId?: string;
  canManage?: boolean;
}) {
  const [rows, setRows] = useState<EmploiApplicationRow[]>([]);
  const [jobs, setJobs] = useState<Array<{ id: string; title: string; slug: string }>>([]);
  const [jobId, setJobId] = useState(initialJobId);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<EmploiApplicationRow | null>(null);
  const [nextStatus, setNextStatus] = useState<EmploiApplicationStatus>('SHORTLISTED');
  const [notes, setNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [, setError] = useRhNotice('error');
  const [, setMessage] = useRhNotice('success');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (jobId) params.set('jobId', jobId);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (query.trim()) params.set('q', query.trim());
      const res = await fetchRedaction(`/api/redaction/rh/emploi/applications?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Chargement impossible.');
      setRows(data.applications ?? []);
      setJobs(data.jobs ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [jobId, statusFilter, query, setError]);

  useEffect(() => {
    void load();
  }, [load]);

  function openDetail(app: EmploiApplicationRow) {
    setSelected(app);
    setNextStatus(app.status === 'SUBMITTED' ? 'VIEWED' : app.status);
    setNotes(app.notes ?? '');
    setRejectionReason(app.rejectionReason ?? '');
  }

  async function saveUpdate() {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await fetchRedaction(`/api/redaction/rh/emploi/applications/${selected.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          notes,
          rejectionReason: nextStatus === 'REJECTED' ? rejectionReason : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Mise à jour impossible.');
      setSelected(data.application);
      await load();
      setMessage('Statut de candidature mis à jour.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display flex items-center gap-2 text-lg font-bold">
            <ClipboardList className="h-5 w-5 text-primary" />
            Candidatures reçues ({rows.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Consultez les CV, changez les étapes de recrutement et mettez à jour le suivi candidat.
          </p>
        </div>
        <Link
          href="/rh/emploi"
          className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Retour aux offres
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nom, e-mail ou poste…"
            className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={jobId}
          onChange={(e) => setJobId(e.target.value)}
          className="h-9 max-w-[240px] rounded-xl border border-border bg-background px-3 text-xs font-semibold"
        >
          <option value="">Toutes les offres</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
        >
          <option value="ALL">Tous statuts</option>
          {EMPLOI_APPLICATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {APPLICATION_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted/60" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Aucune candidature pour ces critères.
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((app) => (
            <div
              key={app.id}
              className="flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      STATUS_BADGE[app.status] ?? STATUS_BADGE.SUBMITTED
                    }`}
                  >
                    {APPLICATION_STATUS_LABELS[app.status] ?? app.status}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(app.createdAt).toLocaleDateString('fr-FR')}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-bold text-foreground">
                  {app.fullName || app.email}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Poste : <span className="font-semibold text-foreground">{app.jobTitle}</span>
                  {app.city ? ` · ${app.city}` : ''} · {app.email}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {app.hasCv ? (
                  <a
                    href={redactionPublicPath(`/api/redaction/rh/emploi/applications/${app.id}/cv`)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-semibold hover:bg-muted"
                  >
                    <Download className="h-3.5 w-3.5 text-primary" /> CV
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => openDetail(app)}
                  className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  Ouvrir
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <RhFormModal open={Boolean(selected)} busy={busy} onClose={() => setSelected(null)} width="max-w-xl">
        {selected ? (
          <div className="flex max-h-full min-h-0 flex-col">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h3 className="font-display text-base font-bold">
                  {selected.fullName || selected.email}
                </h3>
                <p className="text-xs text-muted-foreground">{selected.jobTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-sm">
              <div className="space-y-1.5 rounded-xl bg-muted/40 p-3.5 text-xs">
                <p className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 text-primary" /> {selected.email}
                </p>
                {selected.phone ? (
                  <p className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-primary" /> {selected.phone}
                  </p>
                ) : null}
                {selected.city ? (
                  <p className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-primary" /> {selected.city}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-3 pt-1">
                  {selected.linkedInUrl ? (
                    <a
                      href={selected.linkedInUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-primary underline"
                    >
                      LinkedIn <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                  {selected.portfolioUrl ? (
                    <a
                      href={selected.portfolioUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-primary underline"
                    >
                      Portfolio <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                  {selected.hasCv ? (
                    <a
                      href={redactionPublicPath(
                        `/api/redaction/rh/emploi/applications/${selected.id}/cv`,
                      )}
                      className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline dark:text-emerald-300"
                    >
                      <Download className="h-3 w-3" /> Télécharger {selected.cvFileName || 'CV'}
                    </a>
                  ) : null}
                </div>
              </div>

              {selected.coverLetter ? (
                <div>
                  <p className="mb-1 text-xs font-bold uppercase text-muted-foreground">
                    Message / Lettre de motivation
                  </p>
                  <p className="whitespace-pre-line rounded-xl border border-border p-3 text-sm">
                    {selected.coverLetter}
                  </p>
                </div>
              ) : null}

              {canManage ? (
                <div className="space-y-3 rounded-xl border border-border p-3.5">
                  <label className="block">
                    <span className="text-xs font-bold">Statut de la candidature</span>
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as EmploiApplicationStatus)}
                      className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                    >
                      {EMPLOI_APPLICATION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {APPLICATION_STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {nextStatus === 'REJECTED' ? (
                    <label className="block">
                      <span className="text-xs font-bold">
                        Motif visible par le candidat (optionnel)
                      </span>
                      <input
                        type="text"
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                      />
                    </label>
                  ) : null}
                  <label className="block">
                    <span className="text-xs font-bold">Note RH interne / suivi</span>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border bg-background p-2.5 text-sm"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void saveUpdate()}
                    className="w-full rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                  >
                    Mettre à jour la candidature
                  </button>
                </div>
              ) : null}

              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" /> Historique
                </p>
                <ol className="space-y-2 border-l border-border pl-3.5 text-xs">
                  {selected.timeline.map((ev, idx) => (
                    <li key={idx}>
                      <p className="font-semibold text-foreground">{ev.label}</p>
                      <p className="text-muted-foreground">
                        {new Date(ev.at).toLocaleString('fr-FR')}
                        {ev.note ? ` · ${ev.note}` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        ) : null}
      </RhFormModal>
    </section>
  );
}
