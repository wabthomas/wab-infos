import Link from 'next/link';
import { Briefcase } from 'lucide-react';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { JobDetailView } from '@/components/emploi/job-detail-view';
import { siteConfig } from '@/config/site';
import {
  buildJobPostingJsonLd,
  fetchEmploiServer,
  jsonLdToScriptText,
} from '@/lib/emploi/seo';
import type { JobAvailability, JobCard, JobDetailPayload } from '@/lib/emploi/types';

export const revalidate = 300;

export async function generateStaticParams() {
  return [];
}

export default async function EmploiDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const [availability, job, similar] = await Promise.all([
    fetchEmploiServer<JobAvailability>(`/jobs-seo/availability/${encodeURIComponent(slug)}`, 300),
    fetchEmploiServer<JobDetailPayload>(`/jobs/${encodeURIComponent(slug)}`, 300),
    fetchEmploiServer<JobCard[]>(`/jobs/${encodeURIComponent(slug)}/similar`, 300),
  ]);

  if (availability?.state === 'gone') {
    return (
      <>
        <EmploiSubnav />
        <main className="container mx-auto max-w-2xl px-4 py-12">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Offre retirée
          </p>
          <h1 className="font-display mt-2 text-2xl font-bold text-foreground">
            Cette offre n&apos;est plus disponible
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Elle a peut-être été pourvue, retirée par l&apos;employeur ou expirée.
          </p>
          {availability.similar?.length ? (
            <section className="mt-8">
              <h2 className="text-base font-bold text-foreground">
                Offres ouvertes dans la même ville
              </h2>
              <ul className="mt-3 space-y-2">
                {availability.similar.map((item) => (
                  <li key={item.slug} className="rounded-xl border border-border bg-card p-3.5">
                    <Link
                      className="font-semibold text-foreground hover:text-primary hover:underline"
                      href={`/emploi/${item.slug}`}
                    >
                      {item.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {[item.employer?.name, item.city].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/emploi"
              className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Voir toutes les offres
            </Link>
            <Link
              href="/emploi/salaires"
              className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
            >
              Consulter l&apos;indice des salaires
            </Link>
          </div>
        </main>
      </>
    );
  }

  if (!job) {
    return (
      <>
        <EmploiSubnav />
        <main className="container mx-auto px-4 py-16 text-center">
          <Briefcase className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden />
          <h1 className="font-display mt-3 text-xl font-bold text-foreground">
            Offre introuvable
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Cette offre a peut-être été retirée, expirée ou remplacée.
          </p>
          <Link
            href="/emploi"
            className="mt-4 inline-flex rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold hover:bg-muted"
          >
            Voir toutes les offres
          </Link>
        </main>
      </>
    );
  }

  const jsonLd = buildJobPostingJsonLd(job, siteConfig.url);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdToScriptText(jsonLd) }}
      />
      <EmploiSubnav />
      <JobDetailView initialJob={job} initialSimilar={similar ?? job.similar ?? []} />
    </>
  );
}
