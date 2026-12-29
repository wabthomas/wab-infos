import { ImageResponse } from 'next/og';
import { siteConfig } from '@/config/site';
import { fetchEmploiServer } from '@/lib/emploi/seo';
import type { JobDetailPayload } from '@/lib/emploi/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function formatOgSalary(job: JobDetailPayload): string | null {
  if (!job.salaryDisclosed) return null;
  const currency = job.salaryCurrency || '';
  const period =
    job.salaryPeriod === 'MONTH'
      ? '/mois'
      : job.salaryPeriod
        ? `/${job.salaryPeriod.toLowerCase()}`
        : '';
  const min = job.salaryMin ?? null;
  const max = job.salaryMax ?? null;
  if (min === null && max === null) return null;
  const range = min !== null && max !== null && min !== max ? `${min} – ${max}` : `${min ?? max}`;
  return `${range} ${currency}${period}`.trim();
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const job = await fetchEmploiServer<JobDetailPayload>(
    `/jobs/${encodeURIComponent(slug)}`,
    300
  );

  if (!job?.title) {
    return new Response('Offre introuvable', { status: 404 });
  }

  const company = job.employer?.name ?? job.shop?.name ?? 'Employeur';
  const place = [job.district, job.city, job.country].filter(Boolean).join(', ');
  const salary = formatOgSalary(job);
  const badges = [
    job.contractType,
    job.workMode === 'REMOTE' ? 'Télétravail' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px',
          background: 'linear-gradient(135deg, #c41e3a 0%, #8b1538 45%, #1d3557 100%)',
          color: 'white',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <span style={{ fontSize: 28, letterSpacing: 3, fontWeight: 700, opacity: 0.9 }}>
            {siteConfig.name.toUpperCase()} EMPLOI
          </span>
          <span style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.12 }}>
            {job.title.length > 86 ? `${job.title.slice(0, 84)}…` : job.title}
          </span>
          <span style={{ fontSize: 36, opacity: 0.94 }}>{company}</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {place ? <span style={{ fontSize: 32 }}>Lieu : {place}</span> : null}
          {salary ? <span style={{ fontSize: 32 }}>Salaire : {salary}</span> : null}
          {badges ? <span style={{ fontSize: 28, opacity: 0.9 }}>{badges}</span> : null}
          <span style={{ fontSize: 24, opacity: 0.8, marginTop: '8px' }}>
            Candidature en ligne · wab-infos.com/emploi
          </span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    }
  );
}
