import { Suspense } from 'react';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { JobsSearchView } from '@/components/emploi/jobs-search-view';
import { buildSearchQueryString } from '@/lib/emploi/client';
import { fetchEmploiServer } from '@/lib/emploi/seo';
import type {
  JobCategoryInfo,
  JobSearchFilters,
  JobSearchResult,
} from '@/lib/emploi/types';

export const dynamic = 'force-dynamic';

type SearchParamsInput = Record<string, string | string[] | undefined>;

function readParam(params: SearchParamsInput, key: string): string | undefined {
  const val = params[key];
  if (typeof val === 'string') return val.trim() || undefined;
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0].trim() || undefined;
  return undefined;
}

export default async function EmploiPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsInput>;
}) {
  const sp = await searchParams;
  const sortParam = readParam(sp, 'sort');
  const validSort =
    sortParam === 'recent' || sortParam === 'salary' || sortParam === 'relevance'
      ? sortParam
      : 'recent';

  const initialFilters: JobSearchFilters = {
    q: readParam(sp, 'q'),
    city: readParam(sp, 'city'),
    category: readParam(sp, 'category'),
    contractType: readParam(sp, 'contractType'),
    workMode: readParam(sp, 'workMode'),
    company: readParam(sp, 'company'),
    sort: validSort,
    limit: 20,
  };

  const [initialData, initialCategories] = await Promise.all([
    fetchEmploiServer<JobSearchResult>(`/jobs${buildSearchQueryString(initialFilters)}`, 0),
    fetchEmploiServer<JobCategoryInfo[]>('/jobs/categories', 600),
  ]);

  return (
    <>
      <EmploiSubnav />
      <Suspense fallback={<div className="min-h-[60vh] bg-background" />}>
        <JobsSearchView
          initialData={initialData}
          initialCategories={initialCategories ?? []}
          initialFilters={initialFilters}
        />
      </Suspense>
    </>
  );
}
