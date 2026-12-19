import type { SeoCompetitionSnapshot } from '@wab-infos/shared';
import { fetchSiteInternal } from '@/lib/redaction/site-internal-fetch';

export async function fetchSiteCompetition(options?: {
  hours?: number;
  refresh?: boolean;
}): Promise<SeoCompetitionSnapshot> {
  const secret = process.env.REVALIDATION_SECRET?.trim();
  if (!secret) {
    throw new Error('REVALIDATION_SECRET manquant côté rédaction');
  }

  const params = new URLSearchParams();
  if (options?.hours && Number.isFinite(options.hours) && options.hours > 0) {
    params.set('hours', String(options.hours));
  }
  if (options?.refresh) {
    params.set('refresh', '1');
  }

  const query = params.toString();
  const response = await fetchSiteInternal(
    `/api/seo/competition${query ? `?${query}` : ''}`,
    {
      headers: {
        'x-revalidation-secret': secret,
      },
      cache: 'no-store',
      timeoutMs: 30_000,
    }
  );

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || `Erreur API veille SEO (${response.status})`);
  }

  return (await response.json()) as SeoCompetitionSnapshot;
}
