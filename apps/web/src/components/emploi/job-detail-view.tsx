'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BadgeCheck,
  Briefcase,
  Calendar,
  ChevronLeft,
  Clock,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Languages,
  Mail,
  MapPin,
  Share2,
  Sparkles,
  Users,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import {
  CompanyLogo,
  formatSalary,
  JobResultCard,
  JobStatusBadge,
  timeAgo,
  WORK_MODE_LABEL,
} from '@/components/emploi/job-card';
import { JobBulletList, JobDescription } from '@/components/emploi/job-description';
import { useToast } from '@/components/ui/toast';
import { emploiClient, EmploiApiError } from '@/lib/emploi/client';
import type { JobCard, JobDetailPayload } from '@/lib/emploi/types';

export function JobDetailView({
  initialJob,
  initialSimilar = [],
}: {
  initialJob: JobDetailPayload;
  initialSimilar?: JobCard[];
}) {
  const { success, error } = useToast();
  const [detail, setDetail] = useState<JobDetailPayload>(initialJob);
  const [similar, setSimilar] = useState<JobCard[]>(initialSimilar);
  const [reported, setReported] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const slug = detail.slug;

  useEffect(() => {
    setDetail(initialJob);
  }, [initialJob]);

  useEffect(() => {
    if (!slug) return;
    void emploiClient.recordJobView(slug).catch(() => undefined);
    if (initialSimilar.length === 0) {
      void emploiClient
        .getSimilarJobs(slug)
        .then((items) => setSimilar(items))
        .catch(() => undefined);
    }
  }, [slug, initialSimilar.length]);

  const reportJob = async () => {
    if (reported) return;
    try {
      await emploiClient.reportJob(slug, {
        reason: 'FEE_REQUEST',
        details: 'Signalement depuis Wab-infos Emploi : frais demandés au candidat.',
      });
      setReported(true);
      success('Signalement transmis', 'Merci, notre équipe de modération va vérifier cette annonce.');
    } catch (caught) {
      const msg =
        caught instanceof EmploiApiError
          ? caught.message
          : 'Signalement impossible pour le moment.';
      error('Erreur', msg);
    }
  };

  const company = detail.employer?.name ?? detail.shop?.name ?? 'Entreprise';
  const externalOnly =
    detail.applyChannels.length === 1 &&
    !detail.applyChannels.includes('WAB_FORM') &&
    Boolean(detail.applyUrl);

  return (
    <div className="bg-background">
      <div className="container mx-auto grid min-w-0 gap-6 overflow-x-clip px-4 py-6 pb-[calc(8.5rem+env(safe-area-inset-bottom))] lg:grid-cols-[minmax(0,1fr)_360px] lg:pb-10">
        <div className="min-w-0 space-y-4">
          <nav className="flex items-center gap-2 text-xs text-muted-foreground" aria-label="Fil d'Ariane">
            <Link href="/emploi" className="inline-flex items-center gap-1 font-semibold hover:text-primary">
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
              Toutes les offres
            </Link>
            {detail.category ? (
              <>
                <span>/</span>
                <Link
                  href={`/emploi?category=${encodeURIComponent(detail.category.slug)}`}
                  className="hover:text-primary"
                >
                  {detail.category.name}
                </Link>
              </>
            ) : null}
          </nav>

          <div className="card-elevated rounded-2xl p-4 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:gap-4">
                <CompanyLogo
                  name={company}
                  logo={detail.employer?.logo ?? detail.shop?.logo}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <h1 className="font-display break-words text-xl font-bold leading-snug text-foreground sm:text-2xl lg:text-3xl">
                    {detail.title}
                  </h1>
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    {detail.employer?.slug ? (
                      <Link
                        href={`/emploi/entreprises/${detail.employer.slug}`}
                        className="inline-flex min-w-0 items-center gap-1 break-words font-semibold text-foreground hover:text-primary"
                      >
                        {company}
                        {detail.employer.isVerified ? (
                          <BadgeCheck className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                        ) : null}
                      </Link>
                    ) : (
                      <span className="inline-flex min-w-0 items-center gap-1 break-words font-semibold text-foreground">
                        {company}
                        {detail.employer?.isVerified ? (
                          <BadgeCheck className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                        ) : null}
                      </span>
                    )}
                    {detail.city || detail.country ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                        {[detail.district, detail.city, detail.country].filter(Boolean).join(', ')}
                      </span>
                    ) : null}
                    {detail.publishedAt ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-4 w-4 shrink-0" aria-hidden />
                        Publiée {timeAgo(detail.publishedAt)}
                      </span>
                    ) : null}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  const url = window.location.href;
                  try {
                    if (navigator.share) {
                      await navigator.share({ title: detail.title, url });
                    } else {
                      await navigator.clipboard.writeText(url);
                      success('Lien copié', "L'URL de l'offre a été copiée.");
                    }
                  } catch {
                    /* partage annulé */
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <Share2 className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">Partager</span>
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-lg bg-primary/10 px-3 py-1 font-semibold text-primary">
                {detail.contractType}
              </span>
              <span className="rounded-lg bg-muted px-3 py-1 font-medium text-foreground">
                {WORK_MODE_LABEL[detail.workMode] ?? detail.workMode}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-muted px-3 py-1 font-medium text-foreground">
                <Wallet className="h-3.5 w-3.5" aria-hidden /> {formatSalary(detail)}
              </span>
              {detail.experienceYearsMin !== null ? (
                <span className="rounded-lg bg-muted px-3 py-1 font-medium text-foreground">
                  {detail.experienceYearsMin}
                  {detail.experienceYearsMax ? `–${detail.experienceYearsMax}` : '+'}{' '}
                  ans d&apos;expérience
                </span>
              ) : null}
              {detail.vacancyCount > 1 ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-muted px-3 py-1 font-medium text-foreground">
                  <Users className="h-3.5 w-3.5" aria-hidden /> {detail.vacancyCount} postes
                </span>
              ) : null}
              {detail.workMode === 'REMOTE' ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-3 py-1 font-medium text-emerald-700 dark:text-emerald-300">
                  <Wifi className="h-3.5 w-3.5" aria-hidden /> Télétravail
                </span>
              ) : null}
            </div>
          </div>

          {detail.employer?.description || detail.employer?.industry || detail.employer?.website ? (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="text-base font-bold text-foreground">L&apos;entreprise</h2>
              {detail.employer.industry || detail.employer.sizeRange ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {[detail.employer.industry, detail.employer.sizeRange].filter(Boolean).join(' · ')}
                </p>
              ) : null}
              {detail.employer.description ? (
                <JobDescription value={detail.employer.description} />
              ) : null}
              {detail.employer.website ? (
                <a
                  href={detail.employer.website}
                  target="_blank"
                  rel="noreferrer nofollow"
                  className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary underline"
                >
                  Site web <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              ) : null}
            </section>
          ) : null}

          {detail.description ? (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="text-base font-bold text-foreground">Description du poste</h2>
              <JobDescription value={detail.description} />
            </section>
          ) : null}

          {detail.attachments && detail.attachments.length > 0 ? (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                <FileText className="h-4 w-4 text-primary" aria-hidden />
                Documents de l&apos;offre
              </h2>
              <ul className="mt-3 space-y-2">
                {detail.attachments.map((doc) => (
                  <li key={doc.id || doc.url}>
                    <a
                      href={`${doc.url}${doc.url.includes('?') ? '&' : '?'}download=1`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/70 px-3.5 py-2.5 text-sm transition-colors hover:border-primary/40 hover:bg-muted/60"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                        <span className="truncate font-semibold text-foreground">
                          {doc.label || doc.fileName}
                        </span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-primary">
                        {doc.sizeBytes > 0 ? `${Math.max(1, Math.round(doc.sizeBytes / 1024))} Ko · ` : ''}
                        <Download className="h-3.5 w-3.5" aria-hidden /> Télécharger
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {detail.images && detail.images.length > 0 ? (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                <ImageIcon className="h-4 w-4 text-primary" aria-hidden />
                Avis officiel &amp; visuels ({detail.images.length})
              </h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {detail.images.map((img, idx) => (
                  <button
                    key={img.id || img.url}
                    type="button"
                    onClick={() => setLightboxUrl(img.url)}
                    className="group relative overflow-hidden rounded-xl border border-border bg-white text-left shadow-xs transition-all hover:border-primary/50 hover:shadow-md"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.url}
                      alt={`${detail.title} — page ${idx + 1}`}
                      className="max-h-96 w-full object-contain bg-white"
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="block border-t border-border/60 bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground group-hover:text-primary">
                      Page {idx + 1} · Cliquer pour agrandir
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {detail.responsibilities.length > 0 ? (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="text-base font-bold text-foreground">Activités / missions</h2>
              <JobBulletList items={detail.responsibilities} />
            </section>
          ) : null}

          {detail.requirements.length > 0 ? (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="text-base font-bold text-foreground">Profil recherché</h2>
              <JobBulletList items={detail.requirements} />
            </section>
          ) : null}

          {detail.skills.length > 0 ? (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="text-base font-bold text-foreground">Compétences</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {detail.skills.map((skill) => (
                  <span
                    key={skill.slug}
                    className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground"
                  >
                    <Sparkles className="h-3 w-3 text-primary" aria-hidden />
                    {skill.name}
                    {skill.required ? (
                      <span className="text-muted-foreground">· requise</span>
                    ) : null}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          {detail.educationLevel ||
          detail.experienceYearsMin !== null ||
          detail.languages.length > 0 ? (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="text-base font-bold text-foreground">Formation &amp; langues</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {detail.educationLevel ? (
                  <li className="flex gap-2">
                    <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <span>{detail.educationLevel}</span>
                  </li>
                ) : null}
                {detail.experienceYearsMin !== null ? (
                  <li className="flex gap-2">
                    <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <span>
                      {detail.experienceYearsMin}
                      {detail.experienceYearsMax ? `–${detail.experienceYearsMax}` : '+'}{' '}
                      ans d&apos;expérience
                    </span>
                  </li>
                ) : null}
                {detail.languages.length > 0 ? (
                  <li className="flex gap-2">
                    <Languages className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <span>{detail.languages.join(', ')}</span>
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}

          {detail.benefits.length > 0 ? (
            <section className="card-elevated rounded-2xl p-4 sm:p-5">
              <h2 className="text-base font-bold text-foreground">Avantages</h2>
              <JobBulletList items={detail.benefits} tone="emerald" />
            </section>
          ) : null}

          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 text-xs text-muted-foreground">
              Un doute sur cette annonce ? Wab-infos Emploi ne demande jamais de frais aux candidats.
            </p>
            <button
              type="button"
              onClick={() => void reportJob()}
              disabled={reported}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60 sm:self-auto"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden />
              {reported ? 'Signalée' : 'Signaler'}
            </button>
          </div>
        </div>

        <aside
          id="candidature"
          className="min-w-0 scroll-mt-24 space-y-4 lg:sticky lg:top-24 lg:self-start"
        >
          <div className="card-elevated space-y-3 rounded-2xl p-4 sm:p-5">
            {externalOnly ? (
              <div className="space-y-3">
                <p className="font-bold text-foreground">Intéressé(e) par ce poste ?</p>
                <p className="text-sm text-muted-foreground">
                  Candidatez directement auprès de <strong>{company}</strong> via le portail de
                  recrutement officiel.
                </p>
                {detail.applyInstructions ? (
                  <p className="rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
                    {detail.applyInstructions}
                  </p>
                ) : null}
                <a
                  href={detail.applyUrl ?? '#'}
                  target="_blank"
                  rel="noreferrer nofollow"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                  Postuler chez {company} <ExternalLink className="h-4 w-4" aria-hidden />
                </a>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="font-bold text-foreground">Intéressé(e) par ce poste ?</p>
                <p className="text-sm text-muted-foreground">
                  Déposez votre candidature en ligne auprès de <strong>{company}</strong> sur la
                  page dédiée.
                </p>
                {detail.applyInstructions ? (
                  <p className="rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
                    {detail.applyInstructions}
                  </p>
                ) : null}
                <Link
                  href={`/emploi/${detail.slug}/postuler`}
                  className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                  Postuler à cette offre
                </Link>
                <p className="text-center text-[11px] text-muted-foreground">
                  Formulaire rapide sans compte · suivi de candidature par e-mail.
                </p>
              </div>
            )}
          </div>

          <div className="card-elevated space-y-2 rounded-2xl p-5 text-sm">
            <p className="flex items-center gap-2 font-bold text-foreground">
              <Briefcase className="h-4 w-4 text-primary" aria-hidden /> {company}
            </p>
            {detail.employer?.city ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden /> {detail.employer.city}
              </p>
            ) : null}
            {detail.expiresAt ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Calendar className="h-4 w-4 shrink-0" aria-hidden /> Candidatures jusqu’au{' '}
                {new Date(detail.expiresAt).toLocaleDateString('fr-FR')}
              </p>
            ) : null}
            {detail.applyInstructions ? (
              <p className="flex items-start gap-2 text-muted-foreground">
                <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{' '}
                {detail.applyInstructions}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {detail.views} vue(s) · {detail.applies} candidature(s)
            </p>
          </div>

          {similar.length > 0 ? (
            <div className="space-y-3">
              <p className="text-sm font-bold text-foreground">Offres similaires</p>
              {similar.slice(0, 3).map((item) => (
                <JobResultCard key={item.id} job={item} />
              ))}
            </div>
          ) : null}

          {detail.status !== 'APPROVED' ? (
            <p className="flex items-center gap-2 rounded-xl bg-amber-500/15 p-3 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              Statut de cette offre : <JobStatusBadge status={detail.status} />
            </p>
          ) : null}
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-40 border-t border-border bg-card/95 p-3 shadow-[0_-8px_24px_rgba(15,23,42,0.12)] backdrop-blur md:bottom-0 lg:hidden">
        {externalOnly ? (
          <a
            href={detail.applyUrl ?? '#'}
            target="_blank"
            rel="noreferrer nofollow"
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-semibold text-primary-foreground"
          >
            Postuler <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
        ) : (
          <Link
            href={`/emploi/${detail.slug}/postuler`}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground"
          >
            Postuler à cette offre
          </Link>
        )}
      </div>

      {lightboxUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Aperçu du visuel de l'offre"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Fermer l'aperçu"
            className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxUrl}
            alt={detail.title}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[90vh] max-w-full rounded-xl bg-white object-contain shadow-2xl"
          />
        </div>
      ) : null}
    </div>
  );
}
