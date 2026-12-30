import type { Metadata } from 'next';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { SalaryIndexView } from '@/components/emploi/salary-index-view';
import { siteConfig } from '@/config/site';
import { fetchEmploiServer } from '@/lib/emploi/seo';
import type { JobCategoryInfo, ObservedSalaryIndex } from '@/lib/emploi/types';

export const revalidate = 300;

const siteUrl = siteConfig.url.replace(/\/+$/, '');
const salairesOgImage = `${siteUrl}/og/emploi?variant=salaires`;

export const metadata: Metadata = {
  title: 'Salaires par métier en RDC',
  description:
    'Fourchettes de salaires réellement observées sur les offres publiées : médianes, percentiles et estimation par métier et ville.',
  alternates: { canonical: `${siteUrl}/emploi/salaires` },
  openGraph: {
    type: 'website',
    url: `${siteUrl}/emploi/salaires`,
    title: 'Salaires par métier en RDC — Wab-infos Emploi',
    description:
      'Fourchettes de salaires réellement observées sur les offres publiées en RDC.',
    images: [{ url: salairesOgImage, width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Salaires par métier en RDC — Wab-infos Emploi',
    description:
      'Fourchettes de salaires réellement observées sur les offres publiées en RDC.',
    images: [salairesOgImage],
  },
};

export default async function EmploiSalairesPage() {
  const [observed, categories] = await Promise.all([
    fetchEmploiServer<ObservedSalaryIndex>('/jobs/salary-index', 300),
    fetchEmploiServer<JobCategoryInfo[]>('/jobs/categories', 600),
  ]);

  return (
    <>
      <EmploiSubnav />
      <SalaryIndexView initialObserved={observed} initialCategories={categories ?? []} />
    </>
  );
}
