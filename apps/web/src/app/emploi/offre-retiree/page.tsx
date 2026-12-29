import Link from 'next/link';
import type { Metadata } from 'next';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { fetchEmploiServer } from '@/lib/emploi/seo';
import type { JobAvailability } from '@/lib/emploi/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: "Cette offre n'est plus disponible",
  description:
    "L'offre a été pourvue, retirée ou a expiré. Consultez les offres d'emploi actuellement ouvertes sur Wab-infos Emploi.",
  robots: { index: false, follow: true },
};

const REASONS: Record<string, string> = {
  expired: 'Le délai de candidature de cette offre est dépassé.',
  archived: "L'employeur a retiré cette offre du portail.",
  duplicate: "Cette offre était une reprise en doublon d'une autre annonce.",
  deleted: 'Cette offre a été retirée par la modération.',
};

export default async function RetiredJobPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const { slug } = await searchParams;
  const availability = slug
    ? await fetchEmploiServer<JobAvailability>(
        `/jobs-seo/availability/${encodeURIComponent(slug)}`,
        60
      )
    : null;
  const reason = availability?.reason ? REASONS[availability.reason] : undefined;

  return (
    <>
      <EmploiSubnav />
      <main className="container mx-auto max-w-2xl px-4 py-14">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Offre retirée
        </p>
        <h1 className="font-display mt-2 text-2xl font-bold text-foreground">
          Cette offre n&apos;est plus disponible
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {reason ??
            "Elle a peut-être été pourvue, retirée par l'employeur ou expirée. Les offres retirées ne restent pas en ligne : vous ne perdez pas votre temps sur une annonce morte."}
        </p>

        {availability?.similar?.length ? (
          <section className="mt-8">
            <h2 className="text-base font-bold text-foreground">
              Offres ouvertes dans la même ville
            </h2>
            <ul className="mt-3 space-y-2">
              {availability.similar.map((job) => (
                <li key={job.slug} className="rounded-xl border border-border bg-card p-3.5">
                  <Link
                    className="font-semibold text-foreground hover:text-primary hover:underline"
                    href={`/emploi/${job.slug}`}
                  >
                    {job.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {[job.employer?.name, job.city].filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
            href="/emploi"
          >
            Voir toutes les offres
          </Link>
          <Link
            className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
            href="/emploi/salaires"
          >
            Consulter l&apos;indice des salaires
          </Link>
        </div>
      </main>
    </>
  );
}
