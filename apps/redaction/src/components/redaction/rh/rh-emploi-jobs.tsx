'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardList,
  DownloadCloud,
  ExternalLink,
  Eye,
  Globe,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Rss,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { RhFormModal } from './rh-form-modal';
import { useRhNotice } from './use-rh-notice';
import { fetchRedaction } from '@/lib/redaction/public-path';
import {
  EMPLOI_CONTRACT_TYPES,
  EMPLOI_SENIORITIES,
  EMPLOI_WORK_MODES,
  type EmploiAdminJobRow,
  type EmploiCategory,
  type EmploiContractType,
  type EmploiDashboardStats,
  type EmploiEmployer,
  type EmploiJobStatus,
  type EmploiSeniority,
  type EmploiWorkMode,
} from '@/lib/redaction/rh/emploi-types';

const STATUS_BADGE: Record<string, string> = {
  APPROVED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  DRAFT: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  PENDING: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  ARCHIVED: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  EXPIRED: 'bg-orange-500/15 text-orange-700 dark:text-orange-300',
};

const STATUS_LABEL: Record<string, string> = {
  APPROVED: 'Publiée',
  DRAFT: 'Brouillon',
  PENDING: 'En attente',
  ARCHIVED: 'Archivée',
  EXPIRED: 'Expirée',
};

interface JobFormState {
  title: string;
  employerId: string;
  categorySlug: string;
  contractType: EmploiContractType;
  workMode: EmploiWorkMode;
  seniority: EmploiSeniority;
  city: string;
  country: string;
  salaryMin: string;
  salaryMax: string;
  salaryCurrency: string;
  salaryPeriod: string;
  salaryDisclosed: boolean;
  isPromoted: boolean;
  summary: string;
  description: string;
  responsibilitiesText: string;
  requirementsText: string;
  benefitsText: string;
  skillsText: string;
  applyMode: 'WAB_FORM' | 'EXTERNAL_URL';
  applyEmail: string;
  applyUrl: string;
  requireCv: boolean;
  expiresAt: string;
  status: EmploiJobStatus;
}

const emptyForm = (defaultEmployerId = ''): JobFormState => ({
  title: '',
  employerId: defaultEmployerId,
  categorySlug: 'informatique-tech',
  contractType: 'CDI',
  workMode: 'ON_SITE',
  seniority: 'MID',
  city: 'Kinshasa',
  country: 'RD Congo',
  salaryMin: '',
  salaryMax: '',
  salaryCurrency: 'USD',
  salaryPeriod: 'MONTH',
  salaryDisclosed: false,
  isPromoted: false,
  summary: '',
  description: '',
  responsibilitiesText: '',
  requirementsText: '',
  benefitsText: '',
  skillsText: '',
  applyMode: 'WAB_FORM',
  applyEmail: '',
  applyUrl: '',
  requireCv: true,
  expiresAt: '',
  status: 'APPROVED',
});

export function RhEmploiJobs({ canManage = true }: { canManage?: boolean }) {
  const [jobs, setJobs] = useState<EmploiAdminJobRow[]>([]);
  const [dashboard, setDashboard] = useState<EmploiDashboardStats | null>(null);
  const [categories, setCategories] = useState<EmploiCategory[]>([]);
  const [employers, setEmployers] = useState<EmploiEmployer[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [sourcesModalOpen, setSourcesModalOpen] = useState(false);
  const [officialSources, setOfficialSources] = useState<
    Array<{
      id: string;
      name: string;
      badge: string;
      group?: 'rdc' | 'remote';
      url: string;
      description: string;
    }>
  >([]);
  const [importingSourceId, setImportingSourceId] = useState<string | null>(null);
  const [importReport, setImportReport] = useState<Array<{
    sourceId: string;
    sourceName: string;
    imported: number;
    skipped: number;
    fetched: number;
    error?: string;
  }> | null>(null);
  const [enrichReport, setEnrichReport] = useState<{
    checked: number;
    enriched: number;
    expired: number;
    skipped: number;
    errors: Array<{ id: string; title: string; error: string }>;
  } | null>(null);
  const [rssUrl, setRssUrl] = useState('');
  const [rssName, setRssName] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmploiAdminJobRow | null>(null);
  const [form, setForm] = useState<JobFormState>(emptyForm());
  const [error, setError] = useRhNotice('error');
  const [message, setMessage] = useRhNotice('success');

  const publicSiteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || 'https://wab-infos.com'
  ).replace(/\/+$/, '');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (query.trim()) params.set('q', query.trim());
      const res = await fetchRedaction(`/api/redaction/rh/emploi/jobs?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Chargement impossible.');
      setJobs(data.jobs ?? []);
      setDashboard(data.dashboard ?? null);
      setCategories(data.categories ?? []);
      setEmployers(data.employers ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, query, setError]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm(employers[0]?.id ?? ''));
    setModalOpen(true);
    setError('');
  }

  function openEdit(job: EmploiAdminJobRow) {
    setEditing(job);
    const external =
      job.applyChannels.includes('EXTERNAL_URL') && !job.applyChannels.includes('WAB_FORM');
    setForm({
      title: job.title,
      employerId: job.employerId ?? employers[0]?.id ?? '',
      categorySlug: job.categorySlug ?? 'autres',
      contractType: job.contractType,
      workMode: job.workMode,
      seniority: job.seniority,
      city: job.city ?? '',
      country: job.country || 'RD Congo',
      salaryMin: job.salaryMin !== null ? String(job.salaryMin) : '',
      salaryMax: job.salaryMax !== null ? String(job.salaryMax) : '',
      salaryCurrency: job.salaryCurrency || 'USD',
      salaryPeriod: job.salaryPeriod || 'MONTH',
      salaryDisclosed: job.salaryDisclosed,
      isPromoted: job.isPromoted,
      summary: job.summary ?? '',
      description: job.description ?? '',
      responsibilitiesText: job.responsibilities.join('\n'),
      requirementsText: job.requirements.join('\n'),
      benefitsText: job.benefits.join('\n'),
      skillsText: job.skills.map((s) => s.name).join(', '),
      applyMode: external ? 'EXTERNAL_URL' : 'WAB_FORM',
      applyEmail: job.applyEmail ?? '',
      applyUrl: job.applyUrl ?? '',
      requireCv: job.requireCv,
      expiresAt: job.expiresAt ? job.expiresAt.slice(0, 10) : '',
      status: job.status,
    });
    setModalOpen(true);
    setError('');
  }

  async function saveJob(event: FormEvent) {
    event.preventDefault();
    if (!form.title.trim()) {
      setError('Le titre du poste est obligatoire.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');

    const splitLines = (v: string) =>
      v
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

    const skills = form.skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, required: true }));

    const payload = {
      title: form.title.trim(),
      employerId: form.employerId || null,
      categorySlug: form.categorySlug || null,
      contractType: form.contractType,
      workMode: form.workMode,
      seniority: form.seniority,
      city: form.city.trim() || null,
      country: form.country.trim() || 'RD Congo',
      salaryMin: form.salaryMin ? Number(form.salaryMin) : null,
      salaryMax: form.salaryMax ? Number(form.salaryMax) : null,
      salaryCurrency: form.salaryCurrency,
      salaryPeriod: form.salaryPeriod,
      salaryDisclosed: form.salaryDisclosed,
      isPromoted: form.isPromoted,
      summary: form.summary.trim() || null,
      description: form.description.trim() || null,
      responsibilities: splitLines(form.responsibilitiesText),
      requirements: splitLines(form.requirementsText),
      benefits: splitLines(form.benefitsText),
      skills,
      applyChannels: [form.applyMode],
      applyEmail: form.applyEmail.trim() || null,
      applyUrl: form.applyMode === 'EXTERNAL_URL' ? form.applyUrl.trim() || null : null,
      requireCv: form.applyMode === 'WAB_FORM' ? form.requireCv : false,
      expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59Z`).toISOString() : null,
      status: form.status,
    };

    try {
      const url = editing
        ? `/api/redaction/rh/emploi/jobs/${editing.id}`
        : '/api/redaction/rh/emploi/jobs';
      const res = await fetchRedaction(url, {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Enregistrement impossible.');
      setModalOpen(false);
      setEditing(null);
      await load();
      setMessage(editing ? 'Offre mise à jour.' : 'Offre créée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function quickStatus(job: EmploiAdminJobRow, nextStatus: EmploiJobStatus) {
    setBusy(true);
    try {
      const res = await fetchRedaction(`/api/redaction/rh/emploi/jobs/${job.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Mise à jour impossible.');
      await load();
      setMessage(`Statut mis à jour : ${STATUS_LABEL[nextStatus] ?? nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function removeJob(job: EmploiAdminJobRow) {
    if (!window.confirm(`Supprimer définitivement l'offre « ${job.title} » et ses candidatures ?`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetchRedaction(`/api/redaction/rh/emploi/jobs/${job.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Suppression impossible.');
      await load();
      setMessage('Offre supprimée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function openSourcesModal() {
    setSourcesModalOpen(true);
    setImportReport(null);
    setEnrichReport(null);
    if (officialSources.length === 0) {
      try {
        const res = await fetchRedaction('/api/redaction/rh/emploi/import-sources', {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          setOfficialSources(data.sources ?? []);
        }
      } catch {
        // ignore
      }
    }
  }

  async function runExistingEnrichment(onlyIncomplete: boolean) {
    setImporting(true);
    setImportingSourceId(onlyIncomplete ? 'enrich-incomplete' : 'enrich-all');
    setError('');
    setMessage('');
    setImportReport(null);
    setEnrichReport(null);
    try {
      const res = await fetchRedaction('/api/redaction/rh/emploi/import-sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'enrich-existing',
          onlyIncomplete,
          limit: 50,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Enrichissement impossible.');
      setEnrichReport({
        checked: data.checked ?? 0,
        enriched: data.enriched ?? 0,
        expired: data.expired ?? 0,
        skipped: data.skipped ?? 0,
        errors: data.errors ?? [],
      });
      await load();
      setMessage(
        `Enrichissement terminé : ${data.enriched ?? 0} offre(s) complétée(s), ${data.expired ?? 0} expirée(s).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enrichissement impossible.');
    } finally {
      setImporting(false);
      setImportingSourceId(null);
    }
  }

  async function runOfficialImport(source: string) {
    setImporting(true);
    setImportingSourceId(source);
    setError('');
    setMessage('');
    setImportReport(null);
    try {
      const payload =
        source === 'rss'
          ? { source: 'rss', rssUrl: rssUrl.trim(), sourceName: rssName.trim(), limit: 15 }
          : { source, limit: 12 };
      const res = await fetchRedaction('/api/redaction/rh/emploi/import-sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import impossible.');
      setImportReport(data.results ?? []);
      await load();
      setMessage(
        `Import terminé : ${data.totalImported ?? 0} offre(s) ajoutée(s), ${data.totalSkipped ?? 0} déjà présente(s).`,
      );
      if (source === 'rss') {
        setRssUrl('');
        setRssName('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import impossible.');
    } finally {
      setImporting(false);
      setImportingSourceId(null);
    }
  }

  const inputClass =
    'mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <div className="space-y-4">
      {dashboard ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
            <p className="text-xs font-medium text-muted-foreground">Offres publiées</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{dashboard.activeJobs}</p>
          </div>
          <Link
            href="/rh/emploi/candidatures"
            className="rounded-xl border border-border bg-card p-3.5 shadow-sm transition-colors hover:border-primary/40"
          >
            <p className="text-xs font-medium text-muted-foreground">Candidatures reçues</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {dashboard.totalApplications}
              {dashboard.unreadApplications > 0 ? (
                <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                  {dashboard.unreadApplications} non lue(s)
                </span>
              ) : null}
            </p>
          </Link>
          <Link
            href="/rh/emploi/entreprises"
            className="rounded-xl border border-border bg-card p-3.5 shadow-sm transition-colors hover:border-primary/40"
          >
            <p className="text-xs font-medium text-muted-foreground">Entreprises</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{employers.length}</p>
          </Link>
          <Link
            href="/rh/emploi/alertes"
            className="rounded-xl border border-border bg-card p-3.5 shadow-sm transition-colors hover:border-primary/40"
          >
            <p className="text-xs font-medium text-muted-foreground">Alertes &amp; signalements</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {dashboard.activeAlerts}
              {dashboard.openReports > 0 ? (
                <span className="ml-2 rounded-full bg-amber-500/20 px-2 py-0.5 text-xs text-amber-800 dark:text-amber-300">
                  {dashboard.openReports} alerte(s)
                </span>
              ) : null}
            </p>
          </Link>
        </div>
      ) : null}

      <section className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display flex items-center gap-2 text-lg font-bold">
              <Briefcase className="h-5 w-5 text-primary" />
              Gestion des offres d&apos;emploi
            </h2>
            <p className="text-xs text-muted-foreground">
              Publiez directement sur wab-infos.com/emploi ou importez depuis ONEM RDC, Enabel, CICR, MediaCongo ou flux RSS.
            </p>
          </div>

          {canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => void openSourcesModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60"
              >
                {importing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <DownloadCloud className="h-3.5 w-3.5 text-primary" />
                )}
                Sources officielles (ONEM…)
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" />
                Nouvelle offre
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher par titre, ville ou entreprise…"
              className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
          >
            <option value="ALL">Tous les statuts</option>
            <option value="APPROVED">Publiées</option>
            <option value="DRAFT">Brouillons</option>
            <option value="ARCHIVED">Archivées</option>
            <option value="EXPIRED">Expirées</option>
          </select>
        </div>

        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-muted/60" />
            ))}
          </div>
        ) : jobs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <Briefcase className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-2 text-sm font-semibold">Aucune offre d&apos;emploi</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Créez votre première offre ou importez les offres officielles en RDC (ONEM, Enabel, CICR, MediaCongo).
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGE[job.status] ?? STATUS_BADGE.DRAFT
                      }`}
                    >
                      {STATUS_LABEL[job.status] ?? job.status}
                    </span>
                    {job.isPromoted ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        <Sparkles className="h-3 w-3" /> En vedette
                      </span>
                    ) : null}
                    <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold">
                      {job.contractType}
                    </span>
                    {job.sourceName ? (
                      <span className="rounded-md bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        {job.sourceName}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 truncate text-sm font-bold text-foreground">{job.title}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5" />
                      {job.employer?.name ?? 'Wab-infos'}
                    </span>
                    {job.city ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {job.city}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" /> {job.views} vues
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" /> {job.applies} candidature(s)
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {job.status === 'APPROVED' ? (
                    <a
                      href={`${publicSiteUrl}/emploi/${job.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-semibold hover:bg-muted"
                    >
                      Voir <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                  <Link
                    href={`/rh/emploi/candidatures?jobId=${job.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-semibold hover:bg-muted"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    Candidats ({job.applies})
                  </Link>
                  {canManage ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEdit(job)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-semibold hover:bg-muted"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Modifier
                      </button>
                      {job.status !== 'APPROVED' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void quickStatus(job, 'APPROVED')}
                          className="inline-flex h-8 items-center rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Publier
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void quickStatus(job, 'ARCHIVED')}
                          className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
                        >
                          Archiver
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Supprimer"
                        onClick={() => void removeJob(job)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/30 text-rose-600 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <RhFormModal open={modalOpen} busy={busy} onClose={() => setModalOpen(false)} width="max-w-2xl">
        <form onSubmit={saveJob} className="flex max-h-full min-h-0 flex-col">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h3 className="font-display text-base font-bold">
              {editing ? 'Modifier l’offre' : 'Nouvelle offre d’emploi'}
            </h3>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="font-semibold">Titre du poste *</span>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex. Journaliste Web & Vidéo"
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className="font-semibold">Entreprise / Organisation</span>
                <select
                  value={form.employerId}
                  onChange={(e) => setForm({ ...form, employerId: e.target.value })}
                  className={inputClass}
                >
                  {employers.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Métier / Catégorie</span>
                <select
                  value={form.categorySlug}
                  onChange={(e) => setForm({ ...form, categorySlug: e.target.value })}
                  className={inputClass}
                >
                  {categories.map((cat) => (
                    <option key={cat.slug} value={cat.slug}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Type de contrat</span>
                <select
                  value={form.contractType}
                  onChange={(e) =>
                    setForm({ ...form, contractType: e.target.value as EmploiContractType })
                  }
                  className={inputClass}
                >
                  {EMPLOI_CONTRACT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Organisation du travail</span>
                <select
                  value={form.workMode}
                  onChange={(e) =>
                    setForm({ ...form, workMode: e.target.value as EmploiWorkMode })
                  }
                  className={inputClass}
                >
                  <option value="ON_SITE">Sur site</option>
                  <option value="HYBRID">Hybride</option>
                  <option value="REMOTE">Télétravail</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Ville</span>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="Kinshasa"
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className="font-semibold">Pays</span>
                <input
                  type="text"
                  value={form.country}
                  onChange={(e) => setForm({ ...form, country: e.target.value })}
                  placeholder="RD Congo"
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className="font-semibold">Niveau d&apos;expérience</span>
                <select
                  value={form.seniority}
                  onChange={(e) =>
                    setForm({ ...form, seniority: e.target.value as EmploiSeniority })
                  }
                  className={inputClass}
                >
                  {EMPLOI_SENIORITIES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Date limite de candidature</span>
                <input
                  type="date"
                  value={form.expiresAt}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                  className={inputClass}
                />
              </label>
            </div>

            <div className="rounded-xl border border-border bg-muted/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Rémunération</span>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={form.salaryDisclosed}
                    onChange={(e) => setForm({ ...form, salaryDisclosed: e.target.checked })}
                  />
                  Afficher le salaire publiquement
                </label>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <input
                  type="number"
                  placeholder="Min"
                  value={form.salaryMin}
                  onChange={(e) => setForm({ ...form, salaryMin: e.target.value })}
                  className={inputClass}
                />
                <input
                  type="number"
                  placeholder="Max"
                  value={form.salaryMax}
                  onChange={(e) => setForm({ ...form, salaryMax: e.target.value })}
                  className={inputClass}
                />
                <select
                  value={form.salaryCurrency}
                  onChange={(e) => setForm({ ...form, salaryCurrency: e.target.value })}
                  className={inputClass}
                >
                  <option value="USD">USD</option>
                  <option value="CDF">CDF</option>
                  <option value="EUR">EUR</option>
                </select>
                <select
                  value={form.salaryPeriod}
                  onChange={(e) => setForm({ ...form, salaryPeriod: e.target.value })}
                  className={inputClass}
                >
                  <option value="MONTH">Par mois</option>
                  <option value="DAY">Par jour</option>
                  <option value="YEAR">Par an</option>
                </select>
              </div>
            </div>

            <label className="block">
              <span className="font-semibold">Résumé court (2 lignes)</span>
              <input
                type="text"
                value={form.summary}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className="font-semibold">Description du poste</span>
              <textarea
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="font-semibold">Missions (1 par ligne)</span>
                <textarea
                  rows={3}
                  value={form.responsibilitiesText}
                  onChange={(e) => setForm({ ...form, responsibilitiesText: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm"
                />
              </label>
              <label className="block">
                <span className="font-semibold">Profil recherché (1 par ligne)</span>
                <textarea
                  rows={3}
                  value={form.requirementsText}
                  onChange={(e) => setForm({ ...form, requirementsText: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm"
                />
              </label>
              <label className="block">
                <span className="font-semibold">Avantages (1 par ligne)</span>
                <textarea
                  rows={2}
                  value={form.benefitsText}
                  onChange={(e) => setForm({ ...form, benefitsText: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm"
                />
              </label>
              <label className="block">
                <span className="font-semibold">Compétences (séparées par virgules)</span>
                <textarea
                  rows={2}
                  value={form.skillsText}
                  onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
                  placeholder="Rédaction, Montage vidéo, SEO"
                  className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm"
                />
              </label>
            </div>

            <div className="grid gap-3 rounded-xl border border-border bg-muted/30 p-3.5 sm:grid-cols-2">
              <label className="block">
                <span className="font-semibold">Mode de candidature</span>
                <select
                  value={form.applyMode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      applyMode: e.target.value as 'WAB_FORM' | 'EXTERNAL_URL',
                    })
                  }
                  className={inputClass}
                >
                  <option value="WAB_FORM">Formulaire Wab-infos (avec CV)</option>
                  <option value="EXTERNAL_URL">Lien externe vers le recruteur</option>
                </select>
              </label>

              {form.applyMode === 'WAB_FORM' ? (
                <label className="block">
                  <span className="font-semibold">E-mail de réception candidatures</span>
                  <input
                    type="email"
                    value={form.applyEmail}
                    onChange={(e) => setForm({ ...form, applyEmail: e.target.value })}
                    placeholder="Par défaut : e-mail entreprise"
                    className={inputClass}
                  />
                </label>
              ) : (
                <label className="block">
                  <span className="font-semibold">URL de candidature externe</span>
                  <input
                    type="url"
                    value={form.applyUrl}
                    onChange={(e) => setForm({ ...form, applyUrl: e.target.value })}
                    placeholder="https://..."
                    className={inputClass}
                  />
                </label>
              )}

              <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
                {form.applyMode === 'WAB_FORM' ? (
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={form.requireCv}
                      onChange={(e) => setForm({ ...form, requireCv: e.target.checked })}
                    />
                    CV obligatoire
                  </label>
                ) : null}
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={form.isPromoted}
                    onChange={(e) => setForm({ ...form, isPromoted: e.target.checked })}
                  />
                  Mettre en vedette
                </label>
                <label className="ml-auto flex items-center gap-2 text-xs font-semibold">
                  Statut :
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as EmploiJobStatus })
                    }
                    className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
                  >
                    <option value="APPROVED">Publiée</option>
                    <option value="DRAFT">Brouillon</option>
                    <option value="ARCHIVED">Archivée</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-muted"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {editing ? 'Enregistrer' : 'Créer l’offre'}
            </button>
          </div>
        </form>
      </RhFormModal>

      <RhFormModal
        open={sourcesModalOpen}
        busy={importing}
        onClose={() => setSourcesModalOpen(false)}
        width="max-w-2xl"
      >
        <div className="flex max-h-full min-h-0 flex-col">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <h3 className="font-display flex items-center gap-2 text-base font-bold">
                <Globe className="h-4 w-4 text-primary" />
                Sources officielles RDC &amp; Remote Afrique
              </h3>
              <p className="text-xs text-muted-foreground">
                Les offres importées sont dédupliquées automatiquement et renvoient vers l&apos;annonce officielle pour postuler.
              </p>
            </div>
            <button
              type="button"
              disabled={importing}
              onClick={() => setSourcesModalOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 p-3.5">
              <div>
                <p className="text-sm font-bold text-foreground">Synchronisation complète (RDC + Remote)</p>
                <p className="text-xs text-muted-foreground">
                  Importe depuis ONEM, Enabel, CICR, ONG RDC ainsi que Himalayas, We Work Remotely, Remote OK, Remotive &amp; Jobicy (ouverts Afrique).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void runOfficialImport('remote')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-primary/40 bg-background px-3.5 text-xs font-semibold text-primary shadow-sm hover:bg-primary/10 disabled:opacity-60"
                >
                  {importing && importingSourceId === 'remote' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Globe className="h-3.5 w-3.5" />
                  )}
                  Remote Afrique
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void runOfficialImport('all')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-60"
                >
                  {importing && importingSourceId === 'all' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <DownloadCloud className="h-3.5 w-3.5" />
                  )}
                  Tout importer
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Sparkles className="h-4 w-4 text-amber-600" /> Réparer &amp; enrichir les offres existantes (IA + logos + médias)
                </p>
                <p className="text-xs text-muted-foreground">
                  Récupère le contenu complet, images et PDF, restructure par IA, ajoute le logo de l&apos;entreprise et retire les mentions agrégateur.
                </p>
              </div>
              <button
                type="button"
                disabled={importing}
                onClick={() => void runExistingEnrichment(false)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-600/30 bg-amber-600 px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
              >
                {importing && importingSourceId === 'enrich-all' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Enrichir toutes les offres
              </button>
            </div>

            <div className="space-y-2.5">
              {officialSources.map((src) => (
                <div
                  key={src.id}
                  className="flex flex-col gap-2.5 rounded-xl border border-border bg-background/70 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-foreground">{src.name}</p>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground/80">
                        {src.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{src.description}</p>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-primary underline"
                    >
                      {src.url} <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => void runOfficialImport(src.id)}
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-semibold hover:bg-muted disabled:opacity-60"
                  >
                    {importing && importingSourceId === src.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <DownloadCloud className="h-3.5 w-3.5 text-primary" />
                    )}
                    Importer
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-2.5 rounded-xl border border-border bg-muted/30 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-foreground">
                <Rss className="h-3.5 w-3.5 text-primary" /> Autre portail officiel (Flux RSS / Atom)
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={rssName}
                  onChange={(e) => setRssName(e.target.value)}
                  placeholder="Nom (ex. ONU RDC, PNUD…)"
                  className={inputClass}
                />
                <input
                  type="url"
                  value={rssUrl}
                  onChange={(e) => setRssUrl(e.target.value)}
                  placeholder="https://.../feed.xml"
                  className={`${inputClass} sm:col-span-2`}
                />
              </div>
              <button
                type="button"
                disabled={importing || !rssUrl.trim()}
                onClick={() => void runOfficialImport('rss')}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold hover:bg-muted disabled:opacity-50"
              >
                {importing && importingSourceId === 'rss' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Rss className="h-3.5 w-3.5 text-primary" />
                )}
                Importer ce flux RSS/Atom
              </button>
            </div>

            {enrichReport ? (
              <div className="space-y-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4" /> Enrichissement IA terminé
                </p>
                <p className="text-foreground/90">
                  {enrichReport.checked} vérifiée(s) · <strong>{enrichReport.enriched} enrichie(s)</strong> · {enrichReport.expired} expirée(s) archivée(s)
                  {enrichReport.errors.length ? ` · ${enrichReport.errors.length} erreur(s)` : ''}
                </p>
              </div>
            ) : null}

            {importReport ? (
              <div className="space-y-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4" /> Résultat de la synchronisation
                </p>
                {importReport.map((r) => (
                  <p key={r.sourceId} className="text-foreground/90">
                    <strong>{r.sourceName}</strong> :{' '}
                    {r.error ? (
                      <span className="text-rose-700 dark:text-rose-300">Erreur ({r.error})</span>
                    ) : (
                      <span>
                        {r.imported} importée(s), {r.skipped} déjà présente(s) (sur {r.fetched} trouvée(s))
                      </span>
                    )}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </RhFormModal>

      {error || message ? (
        <p className="sr-only">{error || message}</p>
      ) : null}
    </div>
  );
}
