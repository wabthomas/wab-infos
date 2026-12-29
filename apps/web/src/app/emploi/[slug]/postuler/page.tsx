import type { Metadata } from 'next';
import Link from 'next/link';
import { Briefcase } from 'lucide-react';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { JobApplyView } from '@/components/emploi/job-apply-view';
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
  const canonical = `${siteUrl}/emploi/${encodeURIComponent(slug)}/postuler`;
  const job = await fetchEmploiServer<JobDetailPayload>(
    `/jobs/${encodeURIComponent(slug)}`,
    300
  );
  const company = job?.employer?.name ?? job?.shop?.name ?? 'Entreprise';

  return {
    title: job?.title
      ? `Postuler : ${job.title} — ${company}`
      : `Postuler — ${siteConfig.name} Emploi`,
    description: job?.title
      ? `Envoyez votre candidature pour le poste ${job.title} chez ${company} sur ${siteConfig.name} Emploi.`
      : `Formulaire de candidature sur ${siteConfig.name} Emploi.`,
    robots: { index: false, follow: true },
    alternates: { canonical },
  };
}

export default async function EmploiApplyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const [availability, job] = await Promise.all([
    fetchEmploiServer<JobAvailability>(`/jobs-seo/availability/${encodeURIComponent(slug)}`, 300),
    fetchEmploiServer<JobDetailPayload>(`/jobs/${encodeURIComponent(slug)}`, 300),
  ]);

  if (availability?.state === 'gone' || !job) {
    return (
      <>
        <EmploiSubnav />
        <main className="container mx-auto max-w-2xl px-4 py-16 text-center">
          <Briefcase className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden />
          <h1 className="font-display mt-3 text-xl font-bold text-foreground">
            Offre non disponible
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Cette offre a peut-être été pourvue, retirée ou expirée.
          </p>
          <Link
            href="/emploi"
            className="mt-4 inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            Voir toutes les offres
          </Link>
        </main>
      </>
    );
  }

  return (
    <>
      <EmploiSubnav />
      <JobApplyView job={job} />
    </>
  );
}
