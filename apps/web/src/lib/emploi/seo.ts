import { siteConfig } from '@/config/site';
import { getWabMarketApiBaseUrl } from '@/lib/emploi/config';
import type { JobDetailPayload } from '@/lib/emploi/types';

export interface EmploiSitemapEntry {
  path: string;
  lastModified?: string | null;
  changeFrequency?: string;
  priority?: number;
}

export const EMPLOI_SITEMAP_HEADERS = {
  'Content-Type': 'application/xml; charset=utf-8',
  'Cache-Control': 'public, max-age=900, stale-while-revalidate=3600',
} as const;

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function jsonLdToScriptText(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export function buildJobPostingJsonLd(
  job: JobDetailPayload,
  origin: string = siteConfig.url
): Record<string, unknown> {
  const baseOrigin = origin.replace(/\/+$/, '');
  const employmentType =
    job.contractType === 'CDI'
      ? 'FULL_TIME'
      : job.contractType === 'CDD'
        ? 'CONTRACTOR'
        : job.contractType === 'STAGE'
          ? 'INTERN'
          : job.contractType === 'JOURNALIER'
            ? 'PART_TIME'
            : 'OTHER';

  const companyUrl = job.employer?.slug
    ? `${baseOrigin}/emploi/entreprises/${encodeURIComponent(job.employer.slug)}`
    : undefined;

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: job.title,
    description: [job.summary, job.description, ...job.responsibilities]
      .filter(Boolean)
      .join('\n'),
    identifier: {
      '@type': 'PropertyValue',
      name: `${siteConfig.name} Emploi`,
      value: job.slug,
    },
    datePosted: job.publishedAt ?? undefined,
    validThrough: job.expiresAt ?? undefined,
    employmentType,
    hiringOrganization: {
      '@type': 'Organization',
      name: job.employer?.name ?? job.shop?.name ?? 'Employeur',
      ...(companyUrl ? { sameAs: companyUrl } : {}),
    },
    jobLocation: {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        addressLocality: job.city ?? undefined,
        addressRegion: job.district ?? undefined,
        addressCountry: job.countryCode ?? job.country,
      },
    },
    directApply: job.applyChannels?.includes('EXTERNAL_URL') ? false : true,
    url: `${baseOrigin}/emploi/${encodeURIComponent(job.slug)}`,
    industry: job.category?.name ?? undefined,
    experienceRequirements: job.experienceYearsMin
      ? {
          '@type': 'OccupationalExperienceRequirements',
          monthsOfExperience: job.experienceYearsMin * 12,
        }
      : undefined,
  };

  if (job.isRemote || job.workMode === 'REMOTE') {
    jsonLd.jobLocationType = 'TELECOMMUTE';
  }
  if (
    job.salaryDisclosed &&
    (job.salaryMin !== null || job.salaryMax !== null) &&
    job.salaryCurrency
  ) {
    jsonLd.baseSalary = {
      '@type': 'MonetaryAmount',
      currency: job.salaryCurrency,
      value: {
        '@type': 'QuantitativeValue',
        unitText: job.salaryPeriod ?? 'MONTH',
        minValue: job.salaryMin ?? undefined,
        maxValue: job.salaryMax ?? undefined,
        value: job.salaryMin !== null && job.salaryMax === null ? job.salaryMin : undefined,
      },
    };
  }

  return jsonLd;
}

export function emploiSitemapXml(
  entries: EmploiSitemapEntry[],
  options: { index?: boolean; siteUrl?: string } = {}
): string {
  const siteUrl = (options.siteUrl ?? siteConfig.url).replace(/\/+$/, '');
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    options.index
      ? '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
      : '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const entry of entries) {
    const cleanPath = entry.path.startsWith('/') ? entry.path : `/${entry.path}`;
    const location = `${siteUrl}${cleanPath}`;
    lines.push(options.index ? '  <sitemap>' : '  <url>');
    lines.push(`    <loc>${escapeXml(location)}</loc>`);
    if (entry.lastModified) {
      const parsed = new Date(entry.lastModified);
      if (!Number.isNaN(parsed.getTime())) {
        lines.push(`    <lastmod>${parsed.toISOString()}</lastmod>`);
      }
    }
    if (!options.index && entry.changeFrequency) {
      lines.push(`    <changefreq>${escapeXml(entry.changeFrequency)}</changefreq>`);
    }
    if (!options.index && typeof entry.priority === 'number') {
      lines.push(`    <priority>${entry.priority.toFixed(1)}</priority>`);
    }
    lines.push(options.index ? '  </sitemap>' : '  </url>');
  }
  lines.push(options.index ? '</sitemapindex>' : '</urlset>', '');
  return lines.join('\n');
}

/**
 * Lecture serveur vers l'API Wab-Market (jamais bloquante si l'API est indisponible).
 */
export async function fetchEmploiServer<T>(
  path: string,
  revalidate = 300
): Promise<T | null> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  try {
    const response = await fetch(`${getWabMarketApiBaseUrl()}${normalizedPath}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
      ...(revalidate > 0 ? { next: { revalidate } } : { cache: 'no-store' }),
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
