import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';
import { fetchEmploiServer } from '@/lib/emploi/seo';
import type { JobAvailability, JobDetailPayload } from '@/lib/emploi/types';

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const siteUrl = siteConfig.url.replace(/\/+$/, '');
  const canonical = `${siteUrl}/emploi/${encodeURIComponent(slug)}`;

  const [availability, job] = await Promise.all([
    fetchEmploiServer<JobAvailability>(
      `/jobs-seo/availability/${encodeURIComponent(slug)}`,
      300
    ),
    fetchEmploiServer<JobDetailPayload>(`/jobs/${encodeURIComponent(slug)}`, 300),
  ]);

  if (availability && availability.state !== 'live') {
    return {
      title: `Offre retirée — ${siteConfig.name} Emploi`,
      description:
        "Cette offre d'emploi n'est plus disponible. Retrouvez les offres ouvertes sur Wab-infos Emploi.",
      robots: { index: false, follow: true },
      alternates: { canonical },
    };
  }

  const company = job?.employer?.name ?? job?.shop?.name ?? 'Entreprise';
  const place = [job?.city, job?.country].filter(Boolean).join(', ');
  const salary =
    job?.salaryDisclosed && (job?.salaryMin || job?.salaryMax)
      ? ` · ${[job?.salaryMin, job?.salaryMax].filter(Boolean).join(' – ')} ${job?.salaryCurrency ?? ''}`.trim()
      : '';

  const title = job?.title
    ? `${job.title} — ${company}${place ? ` (${place})` : ''}`
    : "Offre d'emploi";
  const description =
    job?.summary?.slice(0, 300) ??
    `Poste de ${job?.title ?? 'candidat'} chez ${company}${place ? ` à ${place}` : ''}${salary}. Candidature en ligne sur ${siteConfig.name} Emploi.`;
  const ogImage = `${siteUrl}/og/job/${encodeURIComponent(slug)}`;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: 'website',
      title: job?.title ? `${job.title} — ${company}` : title,
      description,
      url: canonical,
      images: [{ url: ogImage, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: job?.title ? `${job.title} — ${company}` : title,
      description,
      images: [ogImage],
    },
  };
}

export default function JobDetailLayout({ children }: { children: React.ReactNode }) {
  return children;
}
