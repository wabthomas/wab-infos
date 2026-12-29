import 'server-only';
import {
  createAdminEmployer,
  createAdminJob,
  ensureEmploiSchema,
  listAdminEmployers,
  type QueryRunner,
} from './emploi-db';
import { slugifyEmploi } from './emploi-types';

type ReliefWebJobItem = {
  id: number | string;
  fields?: {
    title?: string;
    url?: string;
    body?: string;
    how_to_apply?: string;
    date?: { created?: string; closing?: string };
    source?: Array<{ name?: string; shortname?: string; homepage?: string }>;
    city?: Array<{ name?: string }>;
    type?: Array<{ name?: string }>;
    career_categories?: Array<{ name?: string }>;
    experience?: Array<{ name?: string }>;
  };
};

function mapCategorySlug(categories: string[] = [], title = ''): string {
  const haystack = `${categories.join(' ')} ${title}`.toLowerCase();
  if (/finance|comptab|budget|audit|treasury/.test(haystack)) return 'finance-comptabilite';
  if (/logist|supply|transport|fleet|procurement/.test(haystack)) return 'logistique-transport';
  if (/medic|health|sant|nutri|doctor|nurse|wash/.test(haystack)) return 'sante-medical';
  if (/human|hr|rh|admin|assist/.test(haystack)) return 'administration-rh';
  if (/tech|it|data|software|informat|gis|dev/.test(haystack)) return 'informatique-tech';
  if (/communic|media|journal/.test(haystack)) return 'journalisme-medias';
  if (/legal|jurid|law|advocacy/.test(haystack)) return 'juridique';
  if (/educ|school|teach|form/.test(haystack)) return 'education-formation';
  if (/engineer|ingen|construct|infra|shelter/.test(haystack)) return 'ingenierie-btp';
  return 'humanitaire-ong';
}

function mapContractType(types: string[] = []) {
  const joined = types.join(' ').toLowerCase();
  if (joined.includes('consult')) return 'CONSULTING' as const;
  if (joined.includes('intern') || joined.includes('stage')) return 'STAGE' as const;
  if (joined.includes('volunt') || joined.includes('bénévol')) return 'BENEVOLAT' as const;
  return 'CDD' as const;
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function importReliefWebRdcJobs(
  actorEmail: string,
  limit = 15,
  runner?: QueryRunner,
): Promise<{ imported: number; skipped: number; totalFetched: number }> {
  const safeLimit = Math.min(30, Math.max(1, limit));
  const queryRunner = runner;
  if (queryRunner) await ensureEmploiSchema(queryRunner);
  else await ensureEmploiSchema();

  const payload = {
    limit: safeLimit,
    preset: 'latest',
    filter: {
      operator: 'AND',
      conditions: [
        { field: 'country.iso3', value: 'COD' },
        { field: 'status', value: 'open' },
      ],
    },
    fields: {
      include: [
        'title',
        'url',
        'body',
        'how_to_apply',
        'date.created',
        'date.closing',
        'source.name',
        'source.shortname',
        'source.homepage',
        'city.name',
        'type.name',
        'career_categories.name',
      ],
    },
  };

  let items: ReliefWebJobItem[] = [];
  const res = await fetch('https://api.reliefweb.int/v1/jobs?appname=wab-infos-emploi', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12_000),
  });

  if (res.ok) {
    const json = (await res.json()) as { data?: ReliefWebJobItem[] };
    items = Array.isArray(json.data) ? json.data : [];
  } else {
    throw new Error(`ReliefWeb indisponible (HTTP ${res.status}).`);
  }

  const employers = await listAdminEmployers(queryRunner);
  const employerBySlug = new Map(employers.map((e) => [e.slug, e]));

  let imported = 0;
  let skipped = 0;

  for (const item of items) {
    const fields = item.fields;
    const title = fields?.title?.trim();
    const url = fields?.url?.trim();
    if (!title || !url) {
      skipped += 1;
      continue;
    }

    // Déduplication par source_url
    const { db } = await import('./database');
    const runnerToUse = queryRunner ?? { query: (t: string, p?: unknown[]) => db().query(t, p) };
    const dup = await runnerToUse.query(
      `SELECT id FROM redaction_rh.emploi_jobs WHERE source_url = $1 LIMIT 1`,
      [url],
    );
    if (dup.rows.length > 0) {
      skipped += 1;
      continue;
    }

    const org = fields?.source?.[0];
    const orgName = org?.name?.trim() || org?.shortname?.trim() || 'Organisation Humanitaire';
    const orgSlug = slugifyEmploi(orgName, 80);
    let employer = employerBySlug.get(orgSlug);
    if (!employer) {
      employer = await createAdminEmployer(
        {
          name: orgName,
          industry: 'Humanitaire & ONG',
          website: org?.homepage || null,
          city: fields?.city?.[0]?.name || 'Kinshasa',
          country: 'RD Congo',
          countryCode: 'CD',
          isVerified: true,
        },
        queryRunner,
      );
      employerBySlug.set(employer.slug, employer);
    }

    const plainSummary = stripTags(fields?.body || '').slice(0, 260) || null;
    const categories = (fields?.career_categories ?? [])
      .map((c) => c.name || '')
      .filter(Boolean);
    const contractTypes = (fields?.type ?? [])
      .map((t) => t.name || '')
      .filter(Boolean);

    await createAdminJob(
      {
        title,
        summary: plainSummary,
        description: fields?.body || plainSummary || title,
        status: 'APPROVED',
        contractType: mapContractType(contractTypes),
        workMode: 'ON_SITE',
        seniority: 'MID',
        categorySlug: mapCategorySlug(categories, title),
        employerId: employer.id,
        city: fields?.city?.[0]?.name?.trim() || 'Kinshasa',
        country: 'RD Congo',
        countryCode: 'CD',
        applyChannels: ['EXTERNAL_URL'],
        applyUrl: url,
        applyInstructions: fields?.how_to_apply ? stripTags(fields.how_to_apply).slice(0, 400) : null,
        requireCv: false,
        sourceKind: 'RELIEFWEB',
        sourceName: 'ReliefWeb',
        sourceUrl: url,
        attributionText: 'Offre publiée via ReliefWeb (RD Congo). Candidature sur la plateforme d’origine.',
        attributionUrl: url,
        expiresAt: fields?.date?.closing || null,
      },
      actorEmail,
      queryRunner,
    );
    imported += 1;
  }

  return { imported, skipped, totalFetched: items.length };
}
