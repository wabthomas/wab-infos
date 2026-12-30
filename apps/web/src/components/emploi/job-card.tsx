'use client';

import Link from 'next/link';
import { BadgeCheck, Building2, Clock, MapPin, Sparkles, Wallet, Wifi } from 'lucide-react';
import type { JobCard } from '@/lib/emploi/types';
import { cn } from '@/lib/utils';

export const WORK_MODE_LABEL: Record<string, string> = {
  ON_SITE: 'Sur site',
  HYBRID: 'Hybride',
  REMOTE: 'Télétravail',
};

const PERIOD_LABEL: Record<string, string> = {
  HOUR: '/heure',
  DAY: '/jour',
  WEEK: '/semaine',
  MONTH: '/mois',
  YEAR: '/an',
};

export function formatSalary(
  job: Pick<
    JobCard,
    'salaryMin' | 'salaryMax' | 'salaryCurrency' | 'salaryPeriod' | 'salaryDisclosed'
  >
): string {
  if (!job.salaryDisclosed || (job.salaryMin === null && job.salaryMax === null)) {
    return 'Salaire non communiqué';
  }
  const fmt = (value: number) =>
    `${value.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} ${job.salaryCurrency}`;
  const period = PERIOD_LABEL[job.salaryPeriod] ?? '';
  if (job.salaryMin !== null && job.salaryMax !== null && job.salaryMax !== job.salaryMin) {
    return `${fmt(job.salaryMin)} – ${fmt(job.salaryMax)}${period}`;
  }
  return `${fmt(job.salaryMin ?? job.salaryMax ?? 0)}${period}`;
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return '';
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  if (days <= 0) return "aujourd'hui";
  if (days === 1) return 'hier';
  if (days < 30) return `il y a ${days} jours`;
  const months = Math.floor(days / 30);
  return months <= 1 ? 'il y a 1 mois' : `il y a ${months} mois`;
}

export function CompanyLogo({
  name,
  logo,
  size = 'md',
}: {
  name: string;
  logo: string | null | undefined;
  size?: 'md' | 'lg';
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');

  const sizeClass = size === 'lg' ? 'h-14 w-14 sm:h-16 sm:w-16 rounded-2xl text-base' : 'h-12 w-12 rounded-xl text-sm';

  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden border border-border font-bold shadow-xs',
        logo
          ? 'bg-white text-[#1d3557]'
          : 'bg-muted/60 text-[#1d3557] dark:text-sky-200',
        sizeClass
      )}
    >
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logo}
          alt={name}
          width={size === 'lg' ? 64 : 48}
          height={size === 'lg' ? 64 : 48}
          className="h-full w-full object-contain p-1.5"
          loading="lazy"
          decoding="async"
        />
      ) : (
        initials || <Building2 className={size === 'lg' ? 'h-6 w-6' : 'h-5 w-5'} aria-hidden />
      )}
    </span>
  );
}

export function JobResultCard({ job }: { job: JobCard }) {
  const company = job.employer?.name ?? job.shop?.name ?? 'Entreprise';
  const logo = job.employer?.logo ?? job.shop?.logo;
  const verified = Boolean(job.employer?.isVerified || job.isVerifiedEmployer);
  const location = [job.city, job.country].filter(Boolean).join(', ');
  const salaryKnown =
    job.salaryDisclosed && (job.salaryMin !== null || job.salaryMax !== null);

  return (
    <article
      className={cn(
        'card-elevated group relative overflow-hidden rounded-2xl p-4 sm:p-5',
        job.isPromoted && 'border-amber-400/70 ring-1 ring-amber-300/40 dark:border-amber-500/50'
      )}
    >
      {job.isPromoted ? (
        <span className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-400 to-primary" />
      ) : null}

      <div className="flex items-start gap-3 sm:gap-4">
        <CompanyLogo name={company} logo={logo} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <Link
              href={`/emploi/${job.slug}`}
              className="line-clamp-2 text-base font-bold leading-snug text-foreground after:absolute after:inset-0 group-hover:text-primary"
            >
              {job.title}
            </Link>
            {job.isPromoted ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                <Sparkles className="h-3 w-3" aria-hidden /> En vedette
              </span>
            ) : null}
          </div>

          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-medium text-foreground/85">
              {company}
              {verified ? (
                <BadgeCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-label="Employeur vérifié" />
              ) : null}
            </span>
            {location ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {location}
              </span>
            ) : null}
          </p>
        </div>
      </div>

      {job.summary ? (
        <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{job.summary}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-lg bg-primary/10 px-2.5 py-1 font-semibold text-primary">
          {job.contractType}
        </span>
        <span className="inline-flex items-center gap-1 rounded-lg bg-muted px-2.5 py-1 font-medium text-foreground/80">
          {job.workMode === 'REMOTE' ? <Wifi className="h-3 w-3" aria-hidden /> : null}
          {WORK_MODE_LABEL[job.workMode] ?? job.workMode}
        </span>
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium',
            salaryKnown
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'bg-muted text-muted-foreground'
          )}
        >
          <Wallet className="h-3 w-3" aria-hidden /> {formatSalary(job)}
        </span>
        {job.publishedAt ? (
          <span className="ml-auto inline-flex items-center gap-1 text-muted-foreground">
            <Clock className="h-3 w-3" aria-hidden /> {timeAgo(job.publishedAt)}
          </span>
        ) : null}
      </div>
    </article>
  );
}

export const APPLICATION_STATUS_LABEL: Record<string, string> = {
  SUBMITTED: 'Reçue',
  VIEWED: 'Consultée',
  SHORTLISTED: 'Présélectionnée',
  INTERVIEW: 'Entretien',
  OFFER: 'Offre envoyée',
  HIRED: 'Recruté',
  REJECTED: 'Non retenue',
  WITHDRAWN: 'Retirée',
  SPAM: 'Signalée',
};

export const APPLICATION_STATUS_STYLE: Record<string, string> = {
  SUBMITTED: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200',
  VIEWED: 'bg-slate-100 text-slate-800 dark:bg-slate-500/20 dark:text-slate-200',
  SHORTLISTED: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
  INTERVIEW: 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-200',
  OFFER: 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  HIRED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  REJECTED: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
  WITHDRAWN: 'bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300',
  SPAM: 'bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200',
};

export function ApplicationStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
        APPLICATION_STATUS_STYLE[status] ?? 'bg-muted text-foreground'
      )}
    >
      {APPLICATION_STATUS_LABEL[status] ?? status}
    </span>
  );
}

export const JOB_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Brouillon',
  PENDING: 'En attente de validation',
  APPROVED: 'Publiée',
  REJECTED: 'Refusée',
  EXPIRED: 'Expirée',
  ARCHIVED: 'Archivée',
  DUPLICATE: 'Doublon',
};

export function JobStatusBadge({ status }: { status: string }) {
  const style =
    status === 'APPROVED'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
      : status === 'REJECTED'
        ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200'
        : status === 'PENDING'
          ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200'
          : 'bg-muted text-foreground';
  return (
    <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', style)}>
      {JOB_STATUS_LABEL[status] ?? status}
    </span>
  );
}
