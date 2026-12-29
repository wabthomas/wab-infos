import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { siteConfig } from '@/config/site';
import { fetchEmploiServer } from '@/lib/emploi/seo';
import type { PlaceSeoPage } from '@/lib/emploi/types';

export const revalidate = 900;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; city: string }>;
}): Promise<Metadata> {
  const { slug: category, city } = await params;
  const siteUrl = siteConfig.url.replace(/\/+$/, '');
  const place = await fetchEmploiServer<PlaceSeoPage>(
    `/jobs-seo/places/${encodeURIComponent(category)}/${encodeURIComponent(city)}`,
    900
  );
  if (!place) {
    return {
      title: `Page introuvable — ${siteConfig.name} Emploi`,
      robots: { index: false, follow: false },
    };
  }
  return {
    title: `Offres d'emploi ${place.category.name} à ${place.city}`,
    description: `${place.total} offre(s) d'emploi ${place.category.name} à ${place.city} publiées sur ${siteConfig.name} Emploi. Candidature en ligne, gratuit pour les candidats.`,
    alternates: {
      canonical: `${siteUrl}/emploi/${place.category.slug}/${encodeURIComponent(city.toLowerCase())}`,
    },
    robots: { index: place.indexable, follow: true },
  };
}

export default async function PlacePageView({
  params,
}: {
  params: Promise<{ slug: string; city: string }>;
}) {
  const { slug: category, city } = await params;
  const place = await fetchEmploiServer<PlaceSeoPage>(
    `/jobs-seo/places/${encodeURIComponent(category)}/${encodeURIComponent(city)}`,
    900
  );
  if (!place) notFound();

  return (
    <>
      <EmploiSubnav />
      <main className="container mx-auto max-w-3xl px-4 py-10">
        <p className="text-sm text-muted-foreground">
          <Link className="underline hover:text-primary" href="/emploi">
            Offres d&apos;emploi
          </Link>{' '}
          / {place.category.name}
        </p>
        <h1 className="font-display mt-2 text-2xl font-bold text-foreground">
          Emplois {place.category.name} à {place.city}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {place.total} offre{place.total > 1 ? 's' : ''} publiée{place.total > 1 ? 's' : ''} sur{' '}
          {siteConfig.name} Emploi.
        </p>
        {place.guidance ? (
          <p className="mt-3 rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground">
            {place.guidance}
          </p>
        ) : null}

        <ul className="mt-6 space-y-3">
          {place.items.map((job) => (
            <li key={job.slug} className="card-elevated rounded-2xl p-4">
              <Link
                className="font-semibold text-foreground hover:text-primary hover:underline"
                href={`/emploi/${job.slug}`}
              >
                {job.title}
              </Link>
              <p className="mt-1 text-sm text-muted-foreground">
                {[
                  job.employer?.name,
                  job.city,
                  job.contractType,
                  job.salaryDisclosed && (job.salaryMin || job.salaryMax)
                    ? `${job.salaryMin ?? job.salaryMax} ${job.salaryCurrency ?? ''}`.trim()
                    : 'salaire non communiqué',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {job.summary ? (
                <p className="mt-2 text-sm text-foreground/85">{job.summary.slice(0, 200)}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
