import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { siteConfig } from '@/config/site';
import { fetchEmploiServer, jsonLdToScriptText } from '@/lib/emploi/seo';
import type { CompanySeoPage } from '@/lib/emploi/types';

export const revalidate = 900;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const siteUrl = siteConfig.url.replace(/\/+$/, '');
  const company = await fetchEmploiServer<CompanySeoPage>(
    `/jobs-seo/companies/${encodeURIComponent(slug)}`,
    900
  );
  if (!company) {
    return {
      title: `Entreprise introuvable — ${siteConfig.name} Emploi`,
      robots: { index: false, follow: false },
    };
  }
  const hasJobs = company.openJobs > 0;
  return {
    title: `${company.name} — offres d'emploi`,
    description:
      company.description?.slice(0, 300) ??
      `${company.name} recrute${company.city ? ` à ${company.city}` : ''} : ${company.openJobs} offre(s) ouverte(s) sur ${siteConfig.name} Emploi.`,
    alternates: { canonical: `${siteUrl}/emploi/entreprises/${company.slug}` },
    robots: { index: hasJobs, follow: true },
    openGraph: {
      title: `${company.name} recrute`,
      description: `${company.openJobs} offre(s) d'emploi ouverte(s) sur ${siteConfig.name} Emploi.`,
      url: `${siteUrl}/emploi/entreprises/${company.slug}`,
      images: [{ url: `${siteUrl}/og/emploi`, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${company.name} recrute`,
      description: `${company.openJobs} offre(s) d'emploi ouverte(s) sur ${siteConfig.name} Emploi.`,
      images: [`${siteUrl}/og/emploi`],
    },
  };
}

export default async function CompanyPageView({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const company = await fetchEmploiServer<CompanySeoPage>(
    `/jobs-seo/companies/${encodeURIComponent(slug)}`,
    900
  );
  if (!company) notFound();

  const siteUrl = siteConfig.url.replace(/\/+$/, '');
  const jsonLd = {
    '@context': 'https://schema.org/',
    '@type': 'Organization',
    name: company.name,
    url: `${siteUrl}/emploi/entreprises/${company.slug}`,
    ...(company.logo ? { logo: company.logo } : {}),
    ...(company.description ? { description: company.description } : {}),
    ...(company.city
      ? {
          address: {
            '@type': 'PostalAddress',
            addressLocality: company.city,
            addressCountry: company.country ?? undefined,
          },
        }
      : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdToScriptText(jsonLd) }}
      />
      <EmploiSubnav />
      <main className="container mx-auto max-w-3xl px-4 py-10">
        <p className="text-sm text-muted-foreground">
          <Link className="underline hover:text-primary" href="/emploi">
            Offres d&apos;emploi
          </Link>{' '}
          / Entreprises
        </p>
        <h1 className="font-display mt-2 text-2xl font-bold text-foreground">{company.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {[
            company.industry,
            company.city,
            company.sizeRange ? `${company.sizeRange} salariés` : null,
            company.isVerified ? 'Employeur vérifié' : null,
            company.rating ? `Note ${company.rating.toFixed(1)}/5 (${company.reviewsCount} avis)` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {company.description ? (
          <p className="mt-4 text-sm leading-relaxed text-foreground/90">{company.description}</p>
        ) : null}

        <h2 className="mt-8 text-lg font-bold text-foreground">
          {company.openJobs} offre{company.openJobs > 1 ? 's' : ''} ouverte
          {company.openJobs > 1 ? 's' : ''}
        </h2>
        {company.jobs.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Aucune offre n&apos;est ouverte pour le moment.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {company.jobs.map((job) => (
              <li key={job.slug} className="card-elevated rounded-2xl p-4">
                <Link
                  className="font-semibold text-foreground hover:text-primary hover:underline"
                  href={`/emploi/${job.slug}`}
                >
                  {job.title}
                </Link>
                <p className="mt-1 text-sm text-muted-foreground">
                  {[job.contractType, job.city].filter(Boolean).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
