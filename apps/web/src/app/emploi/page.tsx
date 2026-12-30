import { Suspense } from 'react';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { JobsSearchView } from '@/components/emploi/jobs-search-view';
import { fetchEmploiServer } from '@/lib/emploi/seo';
import type {
  JobCategoryInfo,
  JobSearchFilters,
  JobSearchResult,
} from '@/lib/emploi/types';

export const revalidate = 60;

const DEFAULT_INITIAL_FILTERS: JobSearchFilters = {
  sort: 'recent',
  limit: 20,
};

export default async function EmploiPage() {
  const [initialData, initialCategories] = await Promise.all([
    fetchEmploiServer<JobSearchResult>('/jobs?sort=recent&limit=20', 60),
    fetchEmploiServer<JobCategoryInfo[]>('/jobs/categories', 600),
  ]);

  return (
    <>
      <EmploiSubnav />
      <Suspense fallback={<div className="min-h-[60vh] bg-background" />}>
        <JobsSearchView
          initialData={initialData}
          initialCategories={initialCategories ?? []}
          initialFilters={DEFAULT_INITIAL_FILTERS}
        />
      </Suspense>
    </>
  );
}
