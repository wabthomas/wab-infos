import type { Metadata } from 'next';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { SalaryIndexView } from '@/components/emploi/salary-index-view';
import { siteConfig } from '@/config/site';
import { fetchEmploiServer } from '@/lib/emploi/seo';
import type { JobCategoryInfo, ObservedSalaryIndex } from '@/lib/emploi/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Salaires par métier en RDC',
  description:
    'Fourchettes de salaires réellement observées sur les offres publiées : médianes, percentiles et estimation par métier et ville.',
  alternates: { canonical: `${siteConfig.url}/emploi/salaires` },
};

export default async function EmploiSalairesPage() {
  const [observed, categories] = await Promise.all([
    fetchEmploiServer<ObservedSalaryIndex>('/jobs/salary-index', 0),
    fetchEmploiServer<JobCategoryInfo[]>('/jobs/categories', 600),
  ]);

  return (
    <>
      <EmploiSubnav />
      <SalaryIndexView initialObserved={observed} initialCategories={categories ?? []} />
    </>
  );
}
