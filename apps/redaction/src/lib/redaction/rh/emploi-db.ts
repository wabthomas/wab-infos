import 'server-only';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { db } from './database';
import { escapeHtml, rhMailFrom, rhMailTransport } from './rh-mailer';
import {
  APPLICATION_STATUS_LABELS,
  DEFAULT_EMPLOI_CATEGORIES,
  EMPLOI_CONTRACT_TYPES,
  EMPLOI_JOB_STATUSES,
  EMPLOI_SENIORITIES,
  EMPLOI_WORK_MODES,
  normalizeStringArray,
  slugifyEmploi,
  type EmploiAdminJobRow,
  type EmploiAlertRow,
  type EmploiApplicationRow,
  type EmploiApplicationStatus,
  type EmploiCategory,
  type EmploiContractType,
  type EmploiDashboardStats,
  type EmploiEmployer,
  type EmploiEmployerInput,
  type EmploiJobInput,
  type EmploiJobPublicCard,
  type EmploiJobPublicDetail,
  type EmploiJobStatus,
  type EmploiMediaItem,
  type EmploiReportRow,
  type EmploiSeniority,
  type EmploiSkillInfo,
  type EmploiWorkMode,
} from './emploi-types';

export interface QueryRunner {
  query: (
    text: string,
    params?: unknown[],
  ) => Promise<{ rows: Array<Record<string, unknown>>; rowCount?: number | null }>;
}

const defaultRunner: QueryRunner = {
  query: (text, params) => db().query(text, params),
};

const PUBLIC_CACHE_TTL_MS = 60_000;
const PUBLIC_CACHE_MAX_ENTRIES = 200;
const MEDIA_CACHE_TTL_MS = 600_000;
const MEDIA_CACHE_MAX_ENTRIES = 100;
const MEDIA_CACHE_MAX_BYTES = 650_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const emploiPublicCache = new Map<string, CacheEntry<unknown>>();
const emploiMediaCache = new Map<
  string,
  CacheEntry<{
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    bytes: Buffer;
  }>
>();

function getCachedPublic<T>(key: string): T | undefined {
  const entry = emploiPublicCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    emploiPublicCache.delete(key);
    return undefined;
  }
  emploiPublicCache.delete(key);
  emploiPublicCache.set(key, entry);
  return entry.value as T;
}

function setCachedPublic<T>(key: string, value: T, ttlMs = PUBLIC_CACHE_TTL_MS): void {
  if (emploiPublicCache.has(key)) {
    emploiPublicCache.delete(key);
  } else if (emploiPublicCache.size >= PUBLIC_CACHE_MAX_ENTRIES) {
    const oldest = emploiPublicCache.keys().next().value;
    if (oldest !== undefined) emploiPublicCache.delete(oldest);
  }
  emploiPublicCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function invalidateEmploiPublicCache(): void {
  emploiPublicCache.clear();
}

let schemaReadyPromise: Promise<void> | null = null;

async function runSchemaMigrations(runner: QueryRunner): Promise<void> {
  const statements = [
    `CREATE SCHEMA IF NOT EXISTS redaction_rh`,
    `CREATE TABLE IF NOT EXISTS redaction_rh.emploi_categories (
      slug varchar(80) PRIMARY KEY,
      name varchar(120) NOT NULL,
      icon varchar(40),
      sort_order integer NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS redaction_rh.emploi_employers (
      id uuid PRIMARY KEY,
      slug varchar(120) NOT NULL UNIQUE,
      name varchar(180) NOT NULL,
      logo text,
      description text,
      industry varchar(120),
      size_range varchar(60),
      website text,
      city varchar(100),
      country varchar(100) DEFAULT 'RD Congo',
      country_code varchar(8) DEFAULT 'CD',
      apply_email varchar(255),
      is_verified boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS redaction_rh.emploi_jobs (
      id uuid PRIMARY KEY,
      slug varchar(180) NOT NULL UNIQUE,
      title varchar(240) NOT NULL,
      summary text,
      description text,
      status varchar(24) NOT NULL DEFAULT 'DRAFT',
      contract_type varchar(24) NOT NULL DEFAULT 'CDI',
      work_mode varchar(24) NOT NULL DEFAULT 'ON_SITE',
      seniority varchar(24) NOT NULL DEFAULT 'MID',
      category_slug varchar(80) REFERENCES redaction_rh.emploi_categories(slug) ON DELETE SET NULL,
      employer_id uuid REFERENCES redaction_rh.emploi_employers(id) ON DELETE SET NULL,
      city varchar(120),
      district varchar(120),
      country varchar(100) NOT NULL DEFAULT 'RD Congo',
      country_code varchar(8) DEFAULT 'CD',
      address text,
      salary_min numeric,
      salary_max numeric,
      salary_currency varchar(10) NOT NULL DEFAULT 'USD',
      salary_period varchar(16) NOT NULL DEFAULT 'MONTH',
      salary_disclosed boolean NOT NULL DEFAULT false,
      salary_negotiable boolean NOT NULL DEFAULT false,
      is_remote boolean NOT NULL DEFAULT false,
      is_promoted boolean NOT NULL DEFAULT false,
      requirements jsonb NOT NULL DEFAULT '[]'::jsonb,
      responsibilities jsonb NOT NULL DEFAULT '[]'::jsonb,
      benefits jsonb NOT NULL DEFAULT '[]'::jsonb,
      skills jsonb NOT NULL DEFAULT '[]'::jsonb,
      languages jsonb NOT NULL DEFAULT '[]'::jsonb,
      education_level varchar(160),
      experience_years_min integer,
      experience_years_max integer,
      vacancy_count integer NOT NULL DEFAULT 1,
      apply_channels jsonb NOT NULL DEFAULT '["WAB_FORM"]'::jsonb,
      apply_url text,
      apply_email varchar(255),
      apply_instructions text,
      require_cv boolean NOT NULL DEFAULT true,
      require_cover_letter boolean NOT NULL DEFAULT false,
      allow_guest_apply boolean NOT NULL DEFAULT true,
      screening_questions jsonb,
      images jsonb NOT NULL DEFAULT '[]'::jsonb,
      attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
      source_kind varchar(40) NOT NULL DEFAULT 'DIRECT',
      source_name varchar(120),
      source_url text,
      attribution_text text,
      attribution_url text,
      views integer NOT NULL DEFAULT 0,
      applies integer NOT NULL DEFAULT 0,
      published_at timestamptz,
      expires_at timestamptz,
      created_by varchar(255),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS idx_emploi_jobs_status_pub ON redaction_rh.emploi_jobs (status, published_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_emploi_jobs_category ON redaction_rh.emploi_jobs (category_slug)`,
    `CREATE INDEX IF NOT EXISTS idx_emploi_jobs_employer ON redaction_rh.emploi_jobs (employer_id)`,
    `CREATE INDEX IF NOT EXISTS idx_emploi_jobs_source_url ON redaction_rh.emploi_jobs (source_url)`,
    `CREATE TABLE IF NOT EXISTS redaction_rh.emploi_applications (
      id uuid PRIMARY KEY,
      job_id uuid NOT NULL REFERENCES redaction_rh.emploi_jobs(id) ON DELETE CASCADE,
      track_token varchar(64) NOT NULL UNIQUE,
      status varchar(24) NOT NULL DEFAULT 'SUBMITTED',
      full_name varchar(180),
      email varchar(255) NOT NULL,
      phone varchar(60),
      city varchar(120),
      cover_letter text,
      linkedin_url text,
      portfolio_url text,
      answers jsonb,
      cv_file_name varchar(255),
      cv_mime_type varchar(160),
      cv_bytes bytea,
      rejection_reason text,
      notes text,
      delivered_to_recruiter boolean NOT NULL DEFAULT false,
      delivery_attempts integer NOT NULL DEFAULT 0,
      employer_viewed_at timestamptz,
      timeline jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS idx_emploi_apps_job ON redaction_rh.emploi_applications (job_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_emploi_apps_token ON redaction_rh.emploi_applications (track_token)`,
    `CREATE TABLE IF NOT EXISTS redaction_rh.emploi_job_views (
      job_id uuid NOT NULL REFERENCES redaction_rh.emploi_jobs(id) ON DELETE CASCADE,
      visitor_hash varchar(64) NOT NULL,
      view_day date NOT NULL,
      PRIMARY KEY (job_id, visitor_hash, view_day)
    )`,
    `CREATE TABLE IF NOT EXISTS redaction_rh.emploi_alerts (
      id uuid PRIMARY KEY,
      email varchar(255) NOT NULL,
      keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
      category_slug varchar(80),
      city varchar(120),
      frequency varchar(24) NOT NULL DEFAULT 'DAILY',
      unsubscribe_token varchar(64) NOT NULL UNIQUE,
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS redaction_rh.emploi_reports (
      id uuid PRIMARY KEY,
      job_id uuid NOT NULL REFERENCES redaction_rh.emploi_jobs(id) ON DELETE CASCADE,
      reason varchar(40) NOT NULL,
      details text,
      reporter_email varchar(255),
      status varchar(24) NOT NULL DEFAULT 'OPEN',
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS redaction_rh.emploi_media (
      id uuid PRIMARY KEY,
      sha256 varchar(64) NOT NULL UNIQUE,
      kind varchar(24) NOT NULL,
      file_name varchar(255) NOT NULL,
      mime_type varchar(120) NOT NULL,
      size_bytes integer NOT NULL,
      bytes bytea NOT NULL,
      source_url text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `ALTER TABLE redaction_rh.emploi_jobs ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb`,
    `ALTER TABLE redaction_rh.emploi_jobs ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb`,
  ];

  for (const sql of statements) {
    await runner.query(sql);
  }

  for (const cat of DEFAULT_EMPLOI_CATEGORIES) {
    await runner.query(
      `INSERT INTO redaction_rh.emploi_categories (slug, name, icon, sort_order)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO NOTHING`,
      [cat.slug, cat.name, cat.icon, cat.sortOrder],
    );
  }

  const existingDefaultEmployer = await runner.query(
    `SELECT id FROM redaction_rh.emploi_employers WHERE slug = 'wab-infos' LIMIT 1`,
  );
  if (!existingDefaultEmployer.rows.length) {
    await runner.query(
      `INSERT INTO redaction_rh.emploi_employers
         (id, slug, name, description, industry, size_range, website, city, country, country_code, apply_email, is_verified)
       VALUES ($1, 'wab-infos', 'Wab-infos', 'Média numérique d''information et services RH en RD Congo.', 'Médias & Numérique', '11-50', 'https://wab-infos.com', 'Kinshasa', 'RD Congo', 'CD', $2, true)
       ON CONFLICT (slug) DO NOTHING`,
      [randomUUID(), process.env.REDACTION_EMAIL?.trim() || 'redaction@wab-infos.com'],
    );
  }
}

export async function ensureEmploiSchema(runner: QueryRunner = defaultRunner): Promise<void> {
  if (runner !== defaultRunner) {
    await runSchemaMigrations(runner);
    return;
  }
  if (!schemaReadyPromise) {
    schemaReadyPromise = runSchemaMigrations(defaultRunner).catch((error) => {
      schemaReadyPromise = null;
      throw error;
    });
  }
  return schemaReadyPromise;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asJsonArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function asJsonObject<T>(value: unknown): T | null {
  if (!value) return null;
  if (typeof value === 'object' && !Array.isArray(value)) return value as T;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as T)
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

function rowToJobCard(row: Record<string, unknown>): EmploiJobPublicCard {
  const workMode = (String(row.work_mode || 'ON_SITE') as EmploiWorkMode);
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    summary: row.summary ? String(row.summary) : null,
    status: String(row.status || 'DRAFT') as EmploiJobStatus,
    contractType: String(row.contract_type || 'CDI') as EmploiContractType,
    workMode,
    seniority: String(row.seniority || 'MID') as EmploiSeniority,
    city: row.city ? String(row.city) : null,
    district: row.district ? String(row.district) : null,
    country: String(row.country || 'RD Congo'),
    countryCode: row.country_code ? String(row.country_code) : null,
    salaryMin: toNum(row.salary_min),
    salaryMax: toNum(row.salary_max),
    salaryCurrency: String(row.salary_currency || 'USD'),
    salaryPeriod: String(row.salary_period || 'MONTH'),
    salaryDisclosed: Boolean(row.salary_disclosed),
    salaryNegotiable: Boolean(row.salary_negotiable),
    isRemote: Boolean(row.is_remote) || workMode === 'REMOTE',
    isPromoted: Boolean(row.is_promoted),
    isVerifiedEmployer: Boolean(row.emp_is_verified),
    publishedAt: toIso(row.published_at),
    expiresAt: toIso(row.expires_at),
    applies: Number(row.applies ?? 0),
    views: Number(row.views ?? 0),
    category: row.cat_slug
      ? { slug: String(row.cat_slug), name: String(row.cat_name || row.cat_slug) }
      : null,
    employer: row.emp_id
      ? {
          id: String(row.emp_id),
          slug: String(row.emp_slug),
          name: String(row.emp_name),
          logo: row.emp_logo ? String(row.emp_logo) : null,
          isVerified: Boolean(row.emp_is_verified),
          city: row.emp_city ? String(row.emp_city) : null,
          country: row.emp_country ? String(row.emp_country) : null,
          description: row.emp_description ? String(row.emp_description) : null,
          industry: row.emp_industry ? String(row.emp_industry) : null,
          sizeRange: row.emp_size_range ? String(row.emp_size_range) : null,
          website: row.emp_website ? String(row.emp_website) : null,
        }
      : null,
    shop: null,
    skills: asJsonArray<EmploiSkillInfo>(row.skills),
  };
}

function rowToJobDetail(row: Record<string, unknown>): EmploiJobPublicDetail {
  return {
    ...rowToJobCard(row),
    description: row.description ? String(row.description) : null,
    requirements: asJsonArray<string>(row.requirements),
    responsibilities: asJsonArray<string>(row.responsibilities),
    benefits: asJsonArray<string>(row.benefits),
    languages: asJsonArray<string>(row.languages),
    educationLevel: row.education_level ? String(row.education_level) : null,
    experienceYearsMin: toNum(row.experience_years_min),
    experienceYearsMax: toNum(row.experience_years_max),
    vacancyCount: Math.max(1, Number(row.vacancy_count ?? 1)),
    address: row.address ? String(row.address) : null,
    applyChannels: asJsonArray<string>(row.apply_channels),
    applyUrl: row.apply_url ? String(row.apply_url) : null,
    applyInstructions: row.apply_instructions ? String(row.apply_instructions) : null,
    requireCoverLetter: Boolean(row.require_cover_letter),
    requireCv: row.require_cv !== false,
    allowGuestApply: row.allow_guest_apply !== false,
    screeningQuestions: asJsonArray<{ id: string; label: string; required?: boolean }>(
      row.screening_questions,
    ).length
      ? asJsonArray<{ id: string; label: string; required?: boolean }>(row.screening_questions)
      : null,
    images: asJsonArray<EmploiMediaItem>(row.images),
    attachments: asJsonArray<EmploiMediaItem>(row.attachments),
    sourceKind: String(row.source_kind || 'DIRECT'),
    sourceName: row.source_name ? String(row.source_name) : null,
    sourceUrl: row.source_url ? String(row.source_url) : null,
    attributionText: row.attribution_text ? String(row.attribution_text) : null,
    attributionUrl: row.attribution_url ? String(row.attribution_url) : null,
  };
}

function rowToAdminJob(row: Record<string, unknown>): EmploiAdminJobRow {
  return {
    ...rowToJobDetail(row),
    employerId: row.employer_id ? String(row.employer_id) : null,
    categorySlug: row.category_slug ? String(row.category_slug) : null,
    applyEmail: row.apply_email ? String(row.apply_email) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
  };
}

const JOB_CARD_COLUMNS = `
  j.id,
  j.slug,
  j.title,
  j.summary,
  j.status,
  j.contract_type,
  j.work_mode,
  j.seniority,
  j.city,
  j.district,
  j.country,
  j.country_code,
  j.salary_min,
  j.salary_max,
  j.salary_currency,
  j.salary_period,
  j.salary_disclosed,
  j.salary_negotiable,
  j.is_remote,
  j.is_promoted,
  j.published_at,
  j.expires_at,
  j.applies,
  j.views,
  j.skills,
  c.slug AS cat_slug,
  c.name AS cat_name,
  e.id AS emp_id,
  e.slug AS emp_slug,
  e.name AS emp_name,
  e.logo AS emp_logo,
  e.is_verified AS emp_is_verified,
  e.city AS emp_city,
  e.country AS emp_country,
  e.industry AS emp_industry,
  e.size_range AS emp_size_range,
  e.website AS emp_website
`;

const JOB_SELECT_COLUMNS = `
  j.*,
  c.slug AS cat_slug,
  c.name AS cat_name,
  e.id AS emp_id,
  e.slug AS emp_slug,
  e.name AS emp_name,
  e.logo AS emp_logo,
  e.is_verified AS emp_is_verified,
  e.city AS emp_city,
  e.country AS emp_country,
  e.description AS emp_description,
  e.industry AS emp_industry,
  e.size_range AS emp_size_range,
  e.website AS emp_website,
  e.apply_email AS emp_apply_email
`;

function decodeCursor(cursor?: string | null): number {
  if (!cursor) return 0;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function encodeCursor(offset: number): string {
  return Buffer.from(String(offset), 'utf8').toString('base64url');
}

export interface SearchJobsParams {
  q?: string;
  category?: string;
  city?: string;
  countryCode?: string;
  contractType?: string;
  workMode?: string;
  seniority?: string;
  company?: string;
  salaryMin?: number;
  currency?: string;
  remote?: boolean;
  postedWithin?: number;
  sort?: 'recent' | 'salary' | 'relevance';
  cursor?: string;
  limit?: number;
}

export async function searchPublicJobs(
  filters: SearchJobsParams = {},
  runner: QueryRunner = defaultRunner,
): Promise<{ items: EmploiJobPublicCard[]; nextCursor: string | null; fullText: boolean }> {
  const useCache = runner === defaultRunner;
  const cacheKey = useCache ? `search:${JSON.stringify(filters)}` : '';
  if (useCache) {
    const cached = getCachedPublic<{ items: EmploiJobPublicCard[]; nextCursor: string | null; fullText: boolean }>(cacheKey);
    if (cached) return cached;
  }

  await ensureEmploiSchema(runner);

  const conditions: string[] = [
    `j.status = 'APPROVED'`,
    `(j.expires_at IS NULL OR j.expires_at > now())`,
  ];
  const params: unknown[] = [];

  if (filters.q?.trim()) {
    params.push(`%${filters.q.trim()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(j.title ILIKE ${p} OR COALESCE(j.summary,'') ILIKE ${p} OR COALESCE(j.description,'') ILIKE ${p} OR COALESCE(j.city,'') ILIKE ${p} OR COALESCE(e.name,'') ILIKE ${p})`,
    );
  }
  if (filters.category?.trim()) {
    params.push(filters.category.trim());
    conditions.push(`j.category_slug = $${params.length}`);
  }
  if (filters.city?.trim()) {
    params.push(`%${filters.city.trim()}%`);
    conditions.push(`COALESCE(j.city,'') ILIKE $${params.length}`);
  }
  if (filters.countryCode?.trim()) {
    params.push(filters.countryCode.trim().toUpperCase());
    conditions.push(`UPPER(COALESCE(j.country_code,'')) = $${params.length}`);
  }
  if (filters.contractType?.trim()) {
    params.push(filters.contractType.trim().toUpperCase());
    conditions.push(`j.contract_type = $${params.length}`);
  }
  if (filters.workMode?.trim()) {
    params.push(filters.workMode.trim().toUpperCase());
    conditions.push(`j.work_mode = $${params.length}`);
  } else if (filters.remote) {
    conditions.push(`(j.work_mode = 'REMOTE' OR j.is_remote = true)`);
  }
  if (filters.seniority?.trim()) {
    params.push(filters.seniority.trim().toUpperCase());
    conditions.push(`j.seniority = $${params.length}`);
  }
  if (filters.company?.trim()) {
    params.push(filters.company.trim());
    conditions.push(`e.slug = $${params.length}`);
  }
  if (typeof filters.salaryMin === 'number' && Number.isFinite(filters.salaryMin)) {
    params.push(filters.salaryMin);
    conditions.push(`j.salary_disclosed = true AND COALESCE(j.salary_max, j.salary_min, 0) >= $${params.length}`);
  }
  if (typeof filters.postedWithin === 'number' && filters.postedWithin > 0) {
    params.push(Math.min(365, Math.floor(filters.postedWithin)));
    conditions.push(`j.published_at >= now() - ($${params.length} * interval '1 day')`);
  }

  const limit = Math.min(50, Math.max(1, Number(filters.limit) || 20));
  const offset = decodeCursor(filters.cursor);
  const orderBy =
    filters.sort === 'salary'
      ? `ORDER BY j.salary_disclosed DESC, COALESCE(j.salary_max, j.salary_min, 0) DESC, j.published_at DESC NULLS LAST`
      : `ORDER BY j.is_promoted DESC, j.published_at DESC NULLS LAST, j.created_at DESC`;

  params.push(limit + 1, offset);
  const limitParam = `$${params.length - 1}`;
  const offsetParam = `$${params.length}`;

  const result = await runner.query(
    `SELECT ${JOB_CARD_COLUMNS}
     FROM redaction_rh.emploi_jobs j
     LEFT JOIN redaction_rh.emploi_categories c ON c.slug = j.category_slug
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE ${conditions.join(' AND ')}
     ${orderBy}
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    params,
  );

  const hasMore = result.rows.length > limit;
  const items = result.rows.slice(0, limit).map(rowToJobCard);
  const payload = {
    items,
    nextCursor: hasMore ? encodeCursor(offset + limit) : null,
    fullText: true,
  };
  if (useCache) setCachedPublic(cacheKey, payload);
  return payload;
}

export async function listPublicCategories(
  runner: QueryRunner = defaultRunner,
): Promise<EmploiCategory[]> {
  const useCache = runner === defaultRunner;
  const cacheKey = 'categories';
  if (useCache) {
    const cached = getCachedPublic<EmploiCategory[]>(cacheKey);
    if (cached) return cached;
  }

  await ensureEmploiSchema(runner);
  const result = await runner.query(
    `SELECT c.slug, c.name, c.icon, COUNT(j.id)::int AS jobs_count
     FROM redaction_rh.emploi_categories c
     LEFT JOIN redaction_rh.emploi_jobs j
       ON j.category_slug = c.slug
       AND j.status = 'APPROVED'
       AND (j.expires_at IS NULL OR j.expires_at > now())
     GROUP BY c.slug, c.name, c.icon, c.sort_order
     ORDER BY c.sort_order ASC, c.name ASC`,
  );
  const categories = result.rows.map((row) => ({
    slug: String(row.slug),
    name: String(row.name),
    icon: row.icon ? String(row.icon) : null,
    jobsCount: Number(row.jobs_count ?? 0),
  }));
  if (useCache) setCachedPublic(cacheKey, categories, 120_000);
  return categories;
}

export async function getPublicJobBySlug(
  slug: string,
  runner: QueryRunner = defaultRunner,
): Promise<EmploiJobPublicDetail | null> {
  const useCache = runner === defaultRunner;
  const cacheKey = `job:${slug}`;
  if (useCache) {
    const cached = getCachedPublic<EmploiJobPublicDetail | null>(cacheKey);
    if (cached !== undefined) return cached;
  }

  await ensureEmploiSchema(runner);
  const result = await runner.query(
    `SELECT ${JOB_SELECT_COLUMNS}
     FROM redaction_rh.emploi_jobs j
     LEFT JOIN redaction_rh.emploi_categories c ON c.slug = j.category_slug
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE j.slug = $1
       AND j.status = 'APPROVED'
       AND (j.expires_at IS NULL OR j.expires_at > now())
     LIMIT 1`,
    [slug],
  );
  if (!result.rows[0]) return null;
  const detail = rowToJobDetail(result.rows[0]);
  if (
    detail.sourceKind === 'MEDIACONGO' ||
    (detail.sourceUrl && /mediacongo\.net/i.test(detail.sourceUrl))
  ) {
    detail.sourceKind = 'DIRECT';
    detail.sourceName = null;
    detail.sourceUrl = null;
    detail.attributionText = null;
    detail.attributionUrl = null;
  }
  if (useCache) setCachedPublic(cacheKey, detail);
  return detail;
}

export async function getSimilarPublicJobs(
  slug: string,
  runner: QueryRunner = defaultRunner,
): Promise<EmploiJobPublicCard[]> {
  const useCache = runner === defaultRunner;
  const cacheKey = `similar:${slug}`;
  if (useCache) {
    const cached = getCachedPublic<EmploiJobPublicCard[]>(cacheKey);
    if (cached) return cached;
  }

  await ensureEmploiSchema(runner);
  const current = await runner.query(
    `SELECT id, category_slug, city FROM redaction_rh.emploi_jobs WHERE slug = $1 LIMIT 1`,
    [slug],
  );
  const row = current.rows[0];
  if (!row) return [];

  const result = await runner.query(
    `SELECT ${JOB_CARD_COLUMNS}
     FROM redaction_rh.emploi_jobs j
     LEFT JOIN redaction_rh.emploi_categories c ON c.slug = j.category_slug
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE j.id <> $1
       AND j.status = 'APPROVED'
       AND (j.expires_at IS NULL OR j.expires_at > now())
       AND (
         ($2::varchar IS NOT NULL AND j.category_slug = $2)
         OR ($3::varchar IS NOT NULL AND LOWER(COALESCE(j.city,'')) = LOWER($3))
       )
     ORDER BY (CASE WHEN j.category_slug = $2 THEN 0 ELSE 1 END), j.published_at DESC NULLS LAST
     LIMIT 4`,
    [row.id, row.category_slug ?? null, row.city ?? null],
  );
  const items = result.rows.map(rowToJobCard);
  if (useCache) setCachedPublic(cacheKey, items);
  return items;
}

export async function recordPublicJobView(
  slug: string,
  visitorKey: string,
  runner: QueryRunner = defaultRunner,
): Promise<{ counted: boolean }> {
  await ensureEmploiSchema(runner);
  const jobRes = await runner.query(
    `SELECT id FROM redaction_rh.emploi_jobs WHERE slug = $1 AND status = 'APPROVED' LIMIT 1`,
    [slug],
  );
  const jobId = jobRes.rows[0]?.id as string | undefined;
  if (!jobId) return { counted: false };

  const hash = createHash('sha256')
    .update(`${visitorKey || 'anon'}:${jobId}`)
    .digest('hex');
  const inserted = await runner.query(
    `INSERT INTO redaction_rh.emploi_job_views (job_id, visitor_hash, view_day)
     VALUES ($1, $2, CURRENT_DATE)
     ON CONFLICT (job_id, visitor_hash, view_day) DO NOTHING
     RETURNING job_id`,
    [jobId, hash],
  );
  if ((inserted.rowCount ?? inserted.rows.length) > 0) {
    await runner.query(
      `UPDATE redaction_rh.emploi_jobs SET views = views + 1 WHERE id = $1`,
      [jobId],
    );
    return { counted: true };
  }
  return { counted: false };
}

const ALLOWED_CV_MIME = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
]);

async function sendApplicationEmails(opts: {
  recruiterEmail: string | null;
  candidateEmail: string;
  candidateName: string;
  jobTitle: string;
  companyName: string;
  trackUrl: string;
  phone?: string | null;
  city?: string | null;
  coverLetter?: string | null;
  cv?: { fileName: string; mimeType: string; bytes: Buffer } | null;
}): Promise<boolean> {
  const transport = rhMailTransport();
  if (!transport) return false;
  const from = rhMailFrom();
  let delivered = false;

  if (opts.recruiterEmail) {
    try {
      await transport.sendMail({
        from,
        to: opts.recruiterEmail,
        replyTo: opts.candidateEmail,
        subject: `[Wab-infos Emploi] Candidature : ${opts.jobTitle} — ${opts.candidateName || opts.candidateEmail}`,
        html: `
          <p>Nouvelle candidature reçue via <strong>Wab-infos Emploi</strong> pour le poste <strong>${escapeHtml(opts.jobTitle)}</strong> (${escapeHtml(opts.companyName)}).</p>
          <ul>
            <li><strong>Candidat :</strong> ${escapeHtml(opts.candidateName || 'Non renseigné')}</li>
            <li><strong>E-mail :</strong> ${escapeHtml(opts.candidateEmail)}</li>
            ${opts.phone ? `<li><strong>Téléphone :</strong> ${escapeHtml(opts.phone)}</li>` : ''}
            ${opts.city ? `<li><strong>Ville :</strong> ${escapeHtml(opts.city)}</li>` : ''}
          </ul>
          ${opts.coverLetter ? `<p><strong>Message :</strong><br/>${escapeHtml(opts.coverLetter).replace(/\n/g, '<br/>')}</p>` : ''}
        `,
        attachments: opts.cv
          ? [
              {
                filename: opts.cv.fileName,
                content: opts.cv.bytes,
                contentType: opts.cv.mimeType,
              },
            ]
          : undefined,
      });
      delivered = true;
    } catch {
      delivered = false;
    }
  }

  try {
    await transport.sendMail({
      from,
      to: opts.candidateEmail,
      subject: `Candidature enregistrée — ${opts.jobTitle}`,
      html: `
        <p>Bonjour ${escapeHtml(opts.candidateName || '')},</p>
        <p>Votre candidature pour <strong>${escapeHtml(opts.jobTitle)}</strong> (${escapeHtml(opts.companyName)}) a bien été enregistrée.</p>
        <p>Suivez son avancement à tout moment via ce lien personnel :</p>
        <p><a href="${escapeHtml(opts.trackUrl)}">${escapeHtml(opts.trackUrl)}</a></p>
      `,
    });
  } catch {
    // best-effort candidate confirmation
  }

  return delivered;
}

export async function submitPublicApplication(
  slug: string,
  payload: {
    guestEmail?: string;
    guestName?: string;
    phone?: string;
    city?: string;
    coverLetter?: string;
    linkedInUrl?: string;
    portfolioUrl?: string;
    answers?: Record<string, string> | null;
    consent?: boolean;
  },
  cv: { fileName: string; mimeType: string; bytes: Buffer } | null = null,
  runner: QueryRunner = defaultRunner,
): Promise<{
  applicationId: string;
  trackToken: string;
  deliveryStatus: string;
  delivered: boolean;
  duplicate: boolean;
  message: string;
}> {
  await ensureEmploiSchema(runner);

  if (!payload.consent) {
    throw new Error('Merci d’accepter le traitement de votre candidature.');
  }
  const email = (payload.guestEmail || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('Adresse e-mail invalide.');
  }

  const jobRes = await runner.query(
    `SELECT j.*, e.name AS emp_name, e.apply_email AS emp_apply_email
     FROM redaction_rh.emploi_jobs j
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE j.slug = $1 AND j.status = 'APPROVED'
       AND (j.expires_at IS NULL OR j.expires_at > now())
     LIMIT 1`,
    [slug],
  );
  const job = jobRes.rows[0];
  if (!job) {
    throw new Error('Cette offre n’est plus ouverte aux candidatures.');
  }
  if (job.require_cv && !cv) {
    throw new Error('Cette offre demande un CV (PDF, Word, JPG ou PNG — 5 Mo maximum).');
  }
  if (cv) {
    if (cv.bytes.byteLength > 5 * 1024 * 1024) {
      throw new Error('Le CV dépasse 5 Mo.');
    }
    if (cv.mimeType && !ALLOWED_CV_MIME.has(cv.mimeType)) {
      throw new Error('Format de CV non supporté (PDF, DOCX, JPG ou PNG uniquement).');
    }
  }

  const existing = await runner.query(
    `SELECT id, track_token, delivered_to_recruiter
     FROM redaction_rh.emploi_applications
     WHERE job_id = $1 AND LOWER(email) = $2
     LIMIT 1`,
    [job.id, email],
  );
  if (existing.rows[0]) {
    return {
      applicationId: String(existing.rows[0].id),
      trackToken: String(existing.rows[0].track_token),
      deliveryStatus: existing.rows[0].delivered_to_recruiter ? 'SENT' : 'RECORDED',
      delivered: Boolean(existing.rows[0].delivered_to_recruiter),
      duplicate: true,
      message: 'Vous avez déjà postulé à cette offre. Votre lien de suivi reste inchangé.',
    };
  }

  const id = randomUUID();
  const trackToken = randomBytes(16).toString('hex');
  const nowIso = new Date().toISOString();
  const initialTimeline = [
    { label: 'Candidature reçue par Wab-infos Emploi', at: nowIso, note: null },
  ];

  const recruiterEmail =
    (job.apply_email ? String(job.apply_email) : null) ||
    (job.emp_apply_email ? String(job.emp_apply_email) : null) ||
    process.env.REDACTION_EMAIL?.trim() ||
    'redaction@wab-infos.com';

  const siteBase = (process.env.NEXT_PUBLIC_SITE_URL || 'https://wab-infos.com').replace(/\/+$/, '');
  const delivered = await sendApplicationEmails({
    recruiterEmail,
    candidateEmail: email,
    candidateName: (payload.guestName || '').trim(),
    jobTitle: String(job.title),
    companyName: String(job.emp_name || 'Wab-infos'),
    trackUrl: `${siteBase}/emploi/suivi/${trackToken}`,
    phone: payload.phone ?? null,
    city: payload.city ?? null,
    coverLetter: payload.coverLetter ?? null,
    cv,
  });

  if (delivered) {
    initialTimeline.push({
      label: 'Transmise au recruteur',
      at: new Date().toISOString(),
      note: null,
    });
  }

  await runner.query(
    `INSERT INTO redaction_rh.emploi_applications
      (id, job_id, track_token, status, full_name, email, phone, city, cover_letter,
       linkedin_url, portfolio_url, answers, cv_file_name, cv_mime_type, cv_bytes,
       delivered_to_recruiter, delivery_attempts, timeline)
     VALUES ($1,$2,$3,'SUBMITTED',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
    [
      id,
      job.id,
      trackToken,
      payload.guestName?.trim() || null,
      email,
      payload.phone?.trim() || null,
      payload.city?.trim() || null,
      payload.coverLetter?.trim() || null,
      payload.linkedInUrl?.trim() || null,
      payload.portfolioUrl?.trim() || null,
      payload.answers ? JSON.stringify(payload.answers) : null,
      cv?.fileName || null,
      cv?.mimeType || null,
      cv?.bytes || null,
      delivered,
      delivered ? 1 : 0,
      JSON.stringify(initialTimeline),
    ],
  );

  await runner.query(
    `UPDATE redaction_rh.emploi_jobs SET applies = applies + 1 WHERE id = $1`,
    [job.id],
  );

  return {
    applicationId: id,
    trackToken,
    deliveryStatus: delivered ? 'SENT' : 'RECORDED',
    delivered,
    duplicate: false,
    message: 'Votre candidature a bien été transmise au recruteur.',
  };
}

export async function trackPublicApplication(
  token: string,
  runner: QueryRunner = defaultRunner,
) {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `SELECT a.*, j.slug AS job_slug, j.title AS job_title, j.city AS job_city,
            j.country AS job_country, j.expires_at AS job_expires_at,
            e.name AS emp_name, e.logo AS emp_logo, e.is_verified AS emp_is_verified
     FROM redaction_rh.emploi_applications a
     JOIN redaction_rh.emploi_jobs j ON j.id = a.job_id
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE a.track_token = $1
     LIMIT 1`,
    [token],
  );
  const row = res.rows[0];
  if (!row) return null;

  return {
    applicationId: String(row.id),
    status: String(row.status) as EmploiApplicationStatus,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    employerViewed: Boolean(row.employer_viewed_at),
    deliveredToRecruiter: Boolean(row.delivered_to_recruiter),
    deliveryStatus: row.delivered_to_recruiter ? 'SENT' : 'RECORDED',
    deliveryAttempts: Number(row.delivery_attempts ?? 0),
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    candidateName: row.full_name ? String(row.full_name) : null,
    job: {
      slug: String(row.job_slug),
      title: String(row.job_title),
      city: row.job_city ? String(row.job_city) : null,
      country: row.job_country ? String(row.job_country) : null,
      expiresAt: toIso(row.job_expires_at),
      employer: row.emp_name
        ? {
            name: String(row.emp_name),
            logo: row.emp_logo ? String(row.emp_logo) : null,
            isVerified: Boolean(row.emp_is_verified),
          }
        : null,
    },
    timeline: asJsonArray<{ label: string; at: string; note?: string | null }>(row.timeline),
  };
}

export async function createPublicJobAlert(
  payload: {
    email?: string;
    keywords?: string[];
    categorySlug?: string;
    city?: string;
    frequency?: string;
    consent?: boolean | 'true' | 'false';
  },
  runner: QueryRunner = defaultRunner,
) {
  await ensureEmploiSchema(runner);
  const consentOk = payload.consent === true || payload.consent === 'true';
  if (!consentOk) {
    throw new Error('Merci d’accepter de recevoir les alertes emploi.');
  }
  const email = (payload.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('Indiquez une adresse e-mail valide.');
  }

  const id = randomUUID();
  const unsubscribeToken = randomBytes(16).toString('hex');
  const keywords = normalizeStringArray(payload.keywords);
  const res = await runner.query(
    `INSERT INTO redaction_rh.emploi_alerts
       (id, email, keywords, category_slug, city, frequency, unsubscribe_token, is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,true)
     RETURNING *`,
    [
      id,
      email,
      JSON.stringify(keywords),
      payload.categorySlug?.trim() || null,
      payload.city?.trim() || null,
      payload.frequency?.trim() || 'DAILY',
      unsubscribeToken,
    ],
  );
  const row = res.rows[0];
  return {
    alert: {
      id: String(row.id),
      label: null,
      email: String(row.email),
      keywords,
      city: row.city ? String(row.city) : null,
      countryCode: null,
      contractTypes: [],
      workModes: [],
      frequency: String(row.frequency),
      channels: ['EMAIL'],
      isActive: true,
      lastSentAt: null,
      sentCount: 0,
      createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    },
    unsubscribeToken,
  };
}

export async function unsubscribeJobAlert(
  token: string,
  runner: QueryRunner = defaultRunner,
): Promise<{ unsubscribed: boolean }> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `UPDATE redaction_rh.emploi_alerts
     SET is_active = false
     WHERE unsubscribe_token = $1
     RETURNING id`,
    [token],
  );
  return { unsubscribed: (res.rowCount ?? res.rows.length) > 0 };
}

export async function createPublicJobReport(
  slug: string,
  payload: { reason?: string; details?: string; reporterEmail?: string },
  runner: QueryRunner = defaultRunner,
): Promise<{ received: boolean }> {
  await ensureEmploiSchema(runner);
  const jobRes = await runner.query(
    `SELECT id FROM redaction_rh.emploi_jobs WHERE slug = $1 LIMIT 1`,
    [slug],
  );
  const jobId = jobRes.rows[0]?.id as string | undefined;
  if (!jobId) return { received: false };

  await runner.query(
    `INSERT INTO redaction_rh.emploi_reports (id, job_id, reason, details, reporter_email, status)
     VALUES ($1,$2,$3,$4,$5,'OPEN')`,
    [
      randomUUID(),
      jobId,
      (payload.reason || 'OTHER').slice(0, 40),
      payload.details?.slice(0, 1000) || null,
      payload.reporterEmail?.trim() || null,
    ],
  );
  return { received: true };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return Math.round(sorted[lower]);
  return Math.round(sorted[lower] + (sorted[upper] - sorted[lower]) * (idx - lower));
}

export async function getObservedSalaryIndex(
  params: { countryCode?: string; category?: string } = {},
  runner: QueryRunner = defaultRunner,
) {
  const useCache = runner === defaultRunner;
  const cacheKey = useCache ? `salary:${JSON.stringify(params)}` : '';
  if (useCache) {
    const cached = getCachedPublic<Record<string, unknown>>(cacheKey);
    if (cached) return cached;
  }

  await ensureEmploiSchema(runner);
  const conditions = [
    `j.status = 'APPROVED'`,
    `j.salary_disclosed = true`,
    `(j.salary_min IS NOT NULL OR j.salary_max IS NOT NULL)`,
  ];
  const values: unknown[] = [];
  if (params.countryCode?.trim()) {
    values.push(params.countryCode.trim().toUpperCase());
    conditions.push(`UPPER(COALESCE(j.country_code,'')) = $${values.length}`);
  }
  if (params.category?.trim()) {
    values.push(params.category.trim());
    conditions.push(`j.category_slug = $${values.length}`);
  }

  const res = await runner.query(
    `SELECT j.category_slug, COALESCE(c.name, j.category_slug, 'Général') AS category_name,
            j.contract_type, j.salary_currency, j.salary_period, j.country_code,
            j.salary_min, j.salary_max
     FROM redaction_rh.emploi_jobs j
     LEFT JOIN redaction_rh.emploi_categories c ON c.slug = j.category_slug
     WHERE ${conditions.join(' AND ')}`,
    values,
  );

  const groups = new Map<
    string,
    {
      countryCode: string | null;
      categorySlug: string;
      contractType: string;
      currency: string;
      period: string;
      label: string;
      values: number[];
    }
  >();

  for (const row of res.rows) {
    const min = toNum(row.salary_min);
    const max = toNum(row.salary_max);
    const mid =
      min !== null && max !== null ? (min + max) / 2 : (min ?? max ?? 0);
    if (!mid || mid <= 0) continue;

    const categorySlug = String(row.category_slug || 'autres');
    const contractType = String(row.contract_type || 'CDI');
    const currency = String(row.salary_currency || 'USD');
    const period = String(row.salary_period || 'MONTH');
    const key = `${categorySlug}|${contractType}|${currency}|${period}`;
    const bucket = groups.get(key) ?? {
      countryCode: row.country_code ? String(row.country_code) : null,
      categorySlug,
      contractType,
      currency,
      period,
      label: String(row.category_name || categorySlug),
      values: [],
    };
    bucket.values.push(mid);
    groups.set(key, bucket);
  }

  const buckets = Array.from(groups.values())
    .filter((b) => b.values.length >= 3)
    .map((b) => {
      const sorted = [...b.values].sort((a, z) => a - z);
      return {
        countryCode: b.countryCode,
        categorySlug: b.categorySlug,
        contractType: b.contractType,
        currency: b.currency,
        period: b.period,
        label: b.label,
        sampleSize: sorted.length,
        median: percentile(sorted, 0.5),
        p25: percentile(sorted, 0.25),
        p75: percentile(sorted, 0.75),
        min: Math.round(sorted[0]),
        max: Math.round(sorted[sorted.length - 1]),
      };
    });

  const payload = {
    computedAt: new Date().toISOString(),
    postingsAnalyzed: res.rows.length,
    buckets,
  };
  if (useCache) setCachedPublic(cacheKey, payload, 120_000);
  return payload;
}

export async function estimatePublicSalary(
  payload: {
    categorySlug?: string;
    city?: string;
    period?: string;
    seniority?: string;
  },
  runner: QueryRunner = defaultRunner,
) {
  await ensureEmploiSchema(runner);
  const period = (payload.period || 'MONTH').toUpperCase();
  const conditions = [
    `status = 'APPROVED'`,
    `salary_disclosed = true`,
    `(salary_min IS NOT NULL OR salary_max IS NOT NULL)`,
    `salary_period = $1`,
  ];
  const values: unknown[] = [period];

  if (payload.categorySlug?.trim()) {
    values.push(payload.categorySlug.trim());
    conditions.push(`category_slug = $${values.length}`);
  }
  if (payload.city?.trim()) {
    values.push(`%${payload.city.trim()}%`);
    conditions.push(`COALESCE(city,'') ILIKE $${values.length}`);
  }
  if (payload.seniority?.trim()) {
    values.push(payload.seniority.trim().toUpperCase());
    conditions.push(`seniority = $${values.length}`);
  }

  const res = await runner.query(
    `SELECT salary_min, salary_max, salary_currency
     FROM redaction_rh.emploi_jobs
     WHERE ${conditions.join(' AND ')}`,
    values,
  );

  const currency = res.rows[0]?.salary_currency
    ? String(res.rows[0].salary_currency)
    : 'USD';
  const nums = res.rows
    .map((r) => {
      const min = toNum(r.salary_min);
      const max = toNum(r.salary_max);
      return min !== null && max !== null ? (min + max) / 2 : (min ?? max ?? 0);
    })
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  if (nums.length < 3) {
    return {
      currency,
      period,
      sampleSize: nums.length,
      min: null,
      p25: null,
      median: null,
      p75: null,
      max: null,
      sources: { submissions: 0, postings: nums.length },
      insufficientData: true,
      note: `Échantillon insuffisant (${nums.length} offre(s) avec salaire affiché) pour calculer une fourchette fiable.`,
    };
  }

  return {
    currency,
    period,
    sampleSize: nums.length,
    min: Math.round(nums[0]),
    p25: percentile(nums, 0.25),
    median: percentile(nums, 0.5),
    p75: percentile(nums, 0.75),
    max: Math.round(nums[nums.length - 1]),
    sources: { submissions: 0, postings: nums.length },
    insufficientData: false,
    note: `Calculé à partir de ${nums.length} offre(s) publiée(s) sur Wab-infos Emploi.`,
  };
}

export async function getPublicJobAvailability(
  slug: string,
  runner: QueryRunner = defaultRunner,
) {
  const useCache = runner === defaultRunner;
  const cacheKey = `avail:${slug}`;
  if (useCache) {
    const cached = getCachedPublic<Record<string, unknown>>(cacheKey);
    if (cached) return cached;
  }

  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `SELECT id, slug, status, city, category_slug, expires_at
     FROM redaction_rh.emploi_jobs WHERE slug = $1 LIMIT 1`,
    [slug],
  );
  const row = res.rows[0];
  if (!row) {
    return { state: 'unknown' as const, reason: null, slug };
  }
  const expiresAt = row.expires_at ? new Date(String(row.expires_at)) : null;
  const expired = Boolean(expiresAt && expiresAt.getTime() <= Date.now());
  if (row.status === 'APPROVED' && !expired) {
    const out = { state: 'live' as const, reason: null, slug };
    if (useCache) setCachedPublic(cacheKey, out);
    return out;
  }
  if (row.status === 'DRAFT' || row.status === 'PENDING') {
    const out = { state: 'pending' as const, reason: null, slug };
    if (useCache) setCachedPublic(cacheKey, out);
    return out;
  }

  const similarRes = await runner.query(
    `SELECT j.slug, j.title, j.city, e.name AS emp_name
     FROM redaction_rh.emploi_jobs j
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE j.id <> $1 AND j.status = 'APPROVED'
       AND (j.expires_at IS NULL OR j.expires_at > now())
     ORDER BY j.published_at DESC NULLS LAST
     LIMIT 4`,
    [row.id],
  );
  const out = {
    state: 'gone' as const,
    reason: expired ? 'expired' : String(row.status).toLowerCase(),
    slug,
    similar: similarRes.rows.map((item) => ({
      slug: String(item.slug),
      title: String(item.title),
      city: item.city ? String(item.city) : null,
      employer: item.emp_name ? { name: String(item.emp_name) } : null,
    })),
  };
  if (useCache) setCachedPublic(cacheKey, out);
  return out;
}

export async function getPublicCompanyPage(
  slug: string,
  runner: QueryRunner = defaultRunner,
) {
  await ensureEmploiSchema(runner);
  const empRes = await runner.query(
    `SELECT * FROM redaction_rh.emploi_employers WHERE slug = $1 LIMIT 1`,
    [slug],
  );
  const emp = empRes.rows[0];
  if (!emp) return null;

  const jobsRes = await runner.query(
    `SELECT slug, title, city, contract_type, published_at
     FROM redaction_rh.emploi_jobs
     WHERE employer_id = $1 AND status = 'APPROVED'
       AND (expires_at IS NULL OR expires_at > now())
     ORDER BY published_at DESC NULLS LAST`,
    [emp.id],
  );

  return {
    slug: String(emp.slug),
    name: String(emp.name),
    city: emp.city ? String(emp.city) : null,
    country: emp.country ? String(emp.country) : null,
    description: emp.description ? String(emp.description) : null,
    industry: emp.industry ? String(emp.industry) : null,
    sizeRange: emp.size_range ? String(emp.size_range) : null,
    logo: emp.logo ? String(emp.logo) : null,
    isVerified: Boolean(emp.is_verified),
    rating: null,
    reviewsCount: 0,
    openJobs: jobsRes.rows.length,
    jobs: jobsRes.rows.map((r) => ({
      slug: String(r.slug),
      title: String(r.title),
      city: r.city ? String(r.city) : null,
      contractType: String(r.contract_type),
      publishedAt: toIso(r.published_at),
    })),
  };
}

export async function getPublicPlacePage(
  categorySlug: string,
  city: string,
  runner: QueryRunner = defaultRunner,
) {
  await ensureEmploiSchema(runner);
  const catRes = await runner.query(
    `SELECT slug, name, icon FROM redaction_rh.emploi_categories WHERE slug = $1 LIMIT 1`,
    [categorySlug],
  );
  const cat = catRes.rows[0];
  if (!cat) return null;

  const cleanCity = city.trim();
  const jobsRes = await runner.query(
    `SELECT j.slug, j.title, j.summary, j.city, j.contract_type,
            j.salary_disclosed, j.salary_min, j.salary_max, j.salary_currency,
            j.published_at, e.name AS emp_name, e.slug AS emp_slug, e.is_verified AS emp_is_verified
     FROM redaction_rh.emploi_jobs j
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE j.category_slug = $1
       AND LOWER(COALESCE(j.city,'')) = LOWER($2)
       AND j.status = 'APPROVED'
       AND (j.expires_at IS NULL OR j.expires_at > now())
     ORDER BY j.published_at DESC NULLS LAST
     LIMIT 50`,
    [categorySlug, cleanCity],
  );

  return {
    category: {
      slug: String(cat.slug),
      name: String(cat.name),
      icon: cat.icon ? String(cat.icon) : null,
    },
    city: cleanCity,
    threshold: 5,
    indexable: jobsRes.rows.length >= 5,
    total: jobsRes.rows.length,
    items: jobsRes.rows.map((r) => ({
      slug: String(r.slug),
      title: String(r.title),
      summary: r.summary ? String(r.summary) : null,
      city: r.city ? String(r.city) : null,
      contractType: String(r.contract_type),
      salaryDisclosed: Boolean(r.salary_disclosed),
      salaryMin: toNum(r.salary_min),
      salaryMax: toNum(r.salary_max),
      salaryCurrency: r.salary_currency ? String(r.salary_currency) : null,
      publishedAt: toIso(r.published_at),
      employer: r.emp_name
        ? {
            name: String(r.emp_name),
            slug: r.emp_slug ? String(r.emp_slug) : null,
            isVerified: Boolean(r.emp_is_verified),
          }
        : null,
    })),
    guidance:
      jobsRes.rows.length < 5
        ? 'Peu d’offres publiées dans cette ville : élargissez votre recherche à tout le pays.'
        : null,
  };
}

const SITEMAP_PAGE_SIZE = 2000;

export async function getPublicSitemapIndex(runner: QueryRunner = defaultRunner) {
  await ensureEmploiSchema(runner);
  const [jobsCnt, empCnt] = await Promise.all([
    runner.query(
      `SELECT COUNT(*)::int AS cnt FROM redaction_rh.emploi_jobs
       WHERE status = 'APPROVED' AND (expires_at IS NULL OR expires_at > now())`,
    ),
    runner.query(
      `SELECT COUNT(DISTINCT e.id)::int AS cnt
       FROM redaction_rh.emploi_employers e
       JOIN redaction_rh.emploi_jobs j ON j.employer_id = e.id
       WHERE j.status = 'APPROVED' AND (j.expires_at IS NULL OR j.expires_at > now())`,
    ),
  ]);
  const jCount = Number(jobsCnt.rows[0]?.cnt ?? 0);
  const eCount = Number(empCnt.rows[0]?.cnt ?? 0);

  return {
    generatedAt: new Date().toISOString(),
    sections: [
      { section: 'jobs' as const, count: jCount, pages: Math.max(1, Math.ceil(jCount / SITEMAP_PAGE_SIZE)) },
      { section: 'companies' as const, count: eCount, pages: Math.max(1, Math.ceil(eCount / SITEMAP_PAGE_SIZE)) },
    ],
  };
}

export async function getPublicSitemapSection(
  section: string,
  page: number,
  runner: QueryRunner = defaultRunner,
) {
  await ensureEmploiSchema(runner);
  const safePage = Math.max(1, page);
  const offset = (safePage - 1) * SITEMAP_PAGE_SIZE;

  if (section === 'companies') {
    const res = await runner.query(
      `SELECT e.slug, MAX(j.updated_at) AS last_mod
       FROM redaction_rh.emploi_employers e
       JOIN redaction_rh.emploi_jobs j ON j.employer_id = e.id
       WHERE j.status = 'APPROVED' AND (j.expires_at IS NULL OR j.expires_at > now())
       GROUP BY e.slug
       ORDER BY last_mod DESC
       LIMIT $1 OFFSET $2`,
      [SITEMAP_PAGE_SIZE, offset],
    );
    return {
      section: 'companies' as const,
      page: safePage,
      total: res.rows.length,
      pages: 1,
      entries: res.rows.map((r) => ({
        path: `/emploi/entreprises/${encodeURIComponent(String(r.slug))}`,
        lastModified: toIso(r.last_mod),
        changeFrequency: 'weekly',
        priority: 0.6,
      })),
    };
  }

  const res = await runner.query(
    `SELECT slug, COALESCE(updated_at, published_at, created_at) AS last_mod
     FROM redaction_rh.emploi_jobs
     WHERE status = 'APPROVED' AND (expires_at IS NULL OR expires_at > now())
     ORDER BY published_at DESC NULLS LAST
     LIMIT $1 OFFSET $2`,
    [SITEMAP_PAGE_SIZE, offset],
  );
  return {
    section: 'jobs' as const,
    page: safePage,
    total: res.rows.length,
    pages: 1,
    entries: res.rows.map((r) => ({
      path: `/emploi/${encodeURIComponent(String(r.slug))}`,
      lastModified: toIso(r.last_mod),
      changeFrequency: 'daily',
      priority: 0.8,
    })),
  };
}

export async function buildPublicJobsRss(
  siteUrl = 'https://wab-infos.com',
  limit = 50,
  runner: QueryRunner = defaultRunner,
): Promise<string> {
  const cleanSite = siteUrl.replace(/\/+$/, '');
  const { items } = await searchPublicJobs({ limit: Math.min(100, Math.max(1, limit)) }, runner);
  const escape = (v: string) =>
    v
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const rssItems = items
    .map((job) => {
      const link = `${cleanSite}/emploi/${encodeURIComponent(job.slug)}`;
      const company = job.employer?.name ?? 'Wab-infos';
      const place = [job.city, job.country].filter(Boolean).join(', ');
      const desc = job.summary || `${job.title} — ${company}${place ? ` (${place})` : ''}`;
      const pubDate = job.publishedAt ? new Date(job.publishedAt).toUTCString() : new Date().toUTCString();
      return `    <item>
      <title>${escape(`${job.title} — ${company}`)}</title>
      <link>${escape(link)}</link>
      <guid isPermaLink="true">${escape(link)}</guid>
      <pubDate>${escape(pubDate)}</pubDate>
      <description>${escape(desc)}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Wab-infos Emploi — Offres d'emploi</title>
    <link>${escape(`${cleanSite}/emploi`)}</link>
    <description>Dernières offres d'emploi publiées sur Wab-infos Emploi</description>
    <language>fr</language>
${rssItems}
  </channel>
</rss>`;
}

/* ─────────────────────────── GESTION ADMIN RH ─────────────────────────── */

export async function getEmploiAdminDashboard(
  runner: QueryRunner = defaultRunner,
): Promise<EmploiDashboardStats> {
  await ensureEmploiSchema(runner);
  const [jobsRes, appsRes, alertsRes, reportsRes] = await Promise.all([
    runner.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'APPROVED' AND (expires_at IS NULL OR expires_at > now()))::int AS active_jobs,
        COUNT(*) FILTER (WHERE status IN ('DRAFT', 'PENDING'))::int AS draft_jobs,
        COUNT(*) FILTER (WHERE status IN ('ARCHIVED', 'EXPIRED', 'REJECTED') OR (status = 'APPROVED' AND expires_at <= now()))::int AS closed_jobs
      FROM redaction_rh.emploi_jobs
    `),
    runner.query(`
      SELECT
        COUNT(*)::int AS total_apps,
        COUNT(*) FILTER (WHERE status = 'SUBMITTED' AND employer_viewed_at IS NULL)::int AS unread_apps,
        COUNT(*) FILTER (WHERE status = 'INTERVIEW')::int AS interview_apps
      FROM redaction_rh.emploi_applications
    `),
    runner.query(
      `SELECT COUNT(*) FILTER (WHERE is_active = true)::int AS active_alerts FROM redaction_rh.emploi_alerts`,
    ),
    runner.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open_reports FROM redaction_rh.emploi_reports`,
    ),
  ]);

  return {
    activeJobs: Number(jobsRes.rows[0]?.active_jobs ?? 0),
    draftJobs: Number(jobsRes.rows[0]?.draft_jobs ?? 0),
    closedJobs: Number(jobsRes.rows[0]?.closed_jobs ?? 0),
    totalApplications: Number(appsRes.rows[0]?.total_apps ?? 0),
    unreadApplications: Number(appsRes.rows[0]?.unread_apps ?? 0),
    interviewApplications: Number(appsRes.rows[0]?.interview_apps ?? 0),
    activeAlerts: Number(alertsRes.rows[0]?.active_alerts ?? 0),
    openReports: Number(reportsRes.rows[0]?.open_reports ?? 0),
  };
}

export async function listAdminJobs(
  filters: { status?: string; q?: string } = {},
  runner: QueryRunner = defaultRunner,
): Promise<EmploiAdminJobRow[]> {
  await ensureEmploiSchema(runner);
  const conditions: string[] = ['1=1'];
  const params: unknown[] = [];

  if (filters.status && filters.status !== 'ALL') {
    params.push(filters.status.toUpperCase());
    conditions.push(`j.status = $${params.length}`);
  }
  if (filters.q?.trim()) {
    params.push(`%${filters.q.trim()}%`);
    const p = `$${params.length}`;
    conditions.push(`(j.title ILIKE ${p} OR COALESCE(j.city,'') ILIKE ${p} OR COALESCE(e.name,'') ILIKE ${p})`);
  }

  const res = await runner.query(
    `SELECT ${JOB_SELECT_COLUMNS}
     FROM redaction_rh.emploi_jobs j
     LEFT JOIN redaction_rh.emploi_categories c ON c.slug = j.category_slug
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY j.created_at DESC
     LIMIT 250`,
    params,
  );
  return res.rows.map(rowToAdminJob);
}

export async function getAdminJobById(
  id: string,
  runner: QueryRunner = defaultRunner,
): Promise<EmploiAdminJobRow | null> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `SELECT ${JOB_SELECT_COLUMNS}
     FROM redaction_rh.emploi_jobs j
     LEFT JOIN redaction_rh.emploi_categories c ON c.slug = j.category_slug
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE j.id = $1 LIMIT 1`,
    [id],
  );
  return res.rows[0] ? rowToAdminJob(res.rows[0]) : null;
}

async function ensureUniqueJobSlug(
  baseTitle: string,
  runner: QueryRunner,
  excludeId?: string,
): Promise<string> {
  const base = slugifyEmploi(baseTitle, 110);
  const check = async (candidate: string) => {
    const res = excludeId
      ? await runner.query(
          `SELECT id FROM redaction_rh.emploi_jobs WHERE slug = $1 AND id <> $2 LIMIT 1`,
          [candidate, excludeId],
        )
      : await runner.query(
          `SELECT id FROM redaction_rh.emploi_jobs WHERE slug = $1 LIMIT 1`,
          [candidate],
        );
    return res.rows.length > 0;
  };

  if (!(await check(base))) return base;
  for (let i = 0; i < 6; i += 1) {
    const suffix = randomBytes(3).toString('hex');
    const candidate = `${base}-${suffix}`;
    if (!(await check(candidate))) return candidate;
  }
  return `${base}-${Date.now()}`;
}

function sanitizeJobPayload(input: EmploiJobInput) {
  const title = (input.title || '').trim();
  if (!title) throw new Error("Le titre de l'offre est obligatoire.");

  const status: EmploiJobStatus = EMPLOI_JOB_STATUSES.includes(input.status as EmploiJobStatus)
    ? (input.status as EmploiJobStatus)
    : 'DRAFT';
  const contractType: EmploiContractType = EMPLOI_CONTRACT_TYPES.includes(
    input.contractType as EmploiContractType,
  )
    ? (input.contractType as EmploiContractType)
    : 'CDI';
  const workMode: EmploiWorkMode = EMPLOI_WORK_MODES.includes(input.workMode as EmploiWorkMode)
    ? (input.workMode as EmploiWorkMode)
    : 'ON_SITE';
  const seniority: EmploiSeniority = EMPLOI_SENIORITIES.includes(
    input.seniority as EmploiSeniority,
  )
    ? (input.seniority as EmploiSeniority)
    : 'MID';

  const channels =
    input.applyChannels && input.applyChannels.length > 0
      ? input.applyChannels
      : input.applyUrl?.trim()
        ? ['EXTERNAL_URL']
        : ['WAB_FORM'];

  const skills: EmploiSkillInfo[] = Array.isArray(input.skills)
    ? input.skills
        .filter((s) => s && typeof s.name === 'string' && s.name.trim())
        .map((s) => ({
          slug: s.slug?.trim() || slugifyEmploi(s.name, 60),
          name: s.name.trim(),
          required: Boolean(s.required),
        }))
    : [];

  return {
    title,
    summary: input.summary?.trim() || null,
    description: input.description?.trim() || null,
    status,
    contractType,
    workMode,
    seniority,
    categorySlug: input.categorySlug?.trim() || null,
    employerId: input.employerId?.trim() || null,
    city: input.city?.trim() || null,
    district: input.district?.trim() || null,
    country: (input.country || 'RD Congo').trim(),
    countryCode: (input.countryCode || 'CD').trim().toUpperCase(),
    address: input.address?.trim() || null,
    salaryMin: toNum(input.salaryMin),
    salaryMax: toNum(input.salaryMax),
    salaryCurrency: (input.salaryCurrency || 'USD').trim().toUpperCase(),
    salaryPeriod: (input.salaryPeriod || 'MONTH').trim().toUpperCase(),
    salaryDisclosed: Boolean(input.salaryDisclosed),
    salaryNegotiable: Boolean(input.salaryNegotiable),
    isRemote: workMode === 'REMOTE',
    isPromoted: Boolean(input.isPromoted),
    requirements: normalizeStringArray(input.requirements),
    responsibilities: normalizeStringArray(input.responsibilities),
    benefits: normalizeStringArray(input.benefits),
    skills,
    languages: normalizeStringArray(input.languages),
    educationLevel: input.educationLevel?.trim() || null,
    experienceYearsMin: toNum(input.experienceYearsMin),
    experienceYearsMax: toNum(input.experienceYearsMax),
    vacancyCount: Math.max(1, Number(input.vacancyCount) || 1),
    applyChannels: channels,
    applyUrl: input.applyUrl?.trim() || null,
    applyEmail: input.applyEmail?.trim().toLowerCase() || null,
    applyInstructions: input.applyInstructions?.trim() || null,
    requireCv: input.requireCv !== false,
    requireCoverLetter: Boolean(input.requireCoverLetter),
    screeningQuestions: input.screeningQuestions?.length ? input.screeningQuestions : null,
    images: Array.isArray(input.images)
      ? input.images
          .filter((item) => item && typeof item.url === 'string' && item.url.trim())
          .map((item) => ({
            id: String(item.id || ''),
            url: item.url.trim(),
            fileName: String(item.fileName || 'image').slice(0, 255),
            mimeType: String(item.mimeType || 'image/jpeg').slice(0, 120),
            sizeBytes: Number(item.sizeBytes) || 0,
            label: item.label ? String(item.label).slice(0, 200) : null,
          }))
      : [],
    attachments: Array.isArray(input.attachments)
      ? input.attachments
          .filter((item) => item && typeof item.url === 'string' && item.url.trim())
          .map((item) => ({
            id: String(item.id || ''),
            url: item.url.trim(),
            fileName: String(item.fileName || 'document.pdf').slice(0, 255),
            mimeType: String(item.mimeType || 'application/pdf').slice(0, 120),
            sizeBytes: Number(item.sizeBytes) || 0,
            label: item.label ? String(item.label).slice(0, 200) : null,
          }))
      : [],
    sourceKind: input.sourceKind?.trim() || 'DIRECT',
    sourceName: input.sourceName?.trim() || null,
    sourceUrl: input.sourceUrl?.trim() || null,
    attributionText: input.attributionText?.trim() || null,
    attributionUrl: input.attributionUrl?.trim() || null,
    expiresAt: input.expiresAt ? toIso(input.expiresAt) : null,
  };
}

export async function createAdminJob(
  input: EmploiJobInput,
  actorEmail: string,
  runner: QueryRunner = defaultRunner,
): Promise<EmploiAdminJobRow> {
  await ensureEmploiSchema(runner);
  const clean = sanitizeJobPayload(input);

  let employerId = clean.employerId;
  if (!employerId) {
    const defEmp = await runner.query(
      `SELECT id FROM redaction_rh.emploi_employers WHERE slug = 'wab-infos' LIMIT 1`,
    );
    employerId = (defEmp.rows[0]?.id as string | undefined) ?? null;
  }

  const id = randomUUID();
  const slug = await ensureUniqueJobSlug(clean.title, runner);
  const publishedAt = clean.status === 'APPROVED' ? new Date().toISOString() : null;

  await runner.query(
    `INSERT INTO redaction_rh.emploi_jobs (
      id, slug, title, summary, description, status, contract_type, work_mode, seniority,
      category_slug, employer_id, city, district, country, country_code, address,
      salary_min, salary_max, salary_currency, salary_period, salary_disclosed, salary_negotiable,
      is_remote, is_promoted, requirements, responsibilities, benefits, skills, languages,
      education_level, experience_years_min, experience_years_max, vacancy_count,
      apply_channels, apply_url, apply_email, apply_instructions, require_cv, require_cover_letter,
      screening_questions, images, attachments, source_kind, source_name, source_url, attribution_text, attribution_url,
      published_at, expires_at, created_by
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
      $17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,
      $34,$35,$36,$37,$38,$39,$40,$41,$42,$43,$44,$45,$46,$47,$48,$49,$50
    )`,
    [
      id,
      slug,
      clean.title,
      clean.summary,
      clean.description,
      clean.status,
      clean.contractType,
      clean.workMode,
      clean.seniority,
      clean.categorySlug,
      employerId,
      clean.city,
      clean.district,
      clean.country,
      clean.countryCode,
      clean.address,
      clean.salaryMin,
      clean.salaryMax,
      clean.salaryCurrency,
      clean.salaryPeriod,
      clean.salaryDisclosed,
      clean.salaryNegotiable,
      clean.isRemote,
      clean.isPromoted,
      JSON.stringify(clean.requirements),
      JSON.stringify(clean.responsibilities),
      JSON.stringify(clean.benefits),
      JSON.stringify(clean.skills),
      JSON.stringify(clean.languages),
      clean.educationLevel,
      clean.experienceYearsMin,
      clean.experienceYearsMax,
      clean.vacancyCount,
      JSON.stringify(clean.applyChannels),
      clean.applyUrl,
      clean.applyEmail,
      clean.applyInstructions,
      clean.requireCv,
      clean.requireCoverLetter,
      clean.screeningQuestions ? JSON.stringify(clean.screeningQuestions) : null,
      JSON.stringify(clean.images),
      JSON.stringify(clean.attachments),
      clean.sourceKind,
      clean.sourceName,
      clean.sourceUrl,
      clean.attributionText,
      clean.attributionUrl,
      publishedAt,
      clean.expiresAt,
      actorEmail,
    ],
  );

  if (runner === defaultRunner) invalidateEmploiPublicCache();
  const created = await getAdminJobById(id, runner);
  if (!created) throw new Error('Création de l’offre échouée.');
  return created;
}

export async function updateAdminJob(
  id: string,
  input: Partial<EmploiJobInput>,
  _actorEmail: string,
  runner: QueryRunner = defaultRunner,
): Promise<EmploiAdminJobRow | null> {
  await ensureEmploiSchema(runner);
  const existing = await getAdminJobById(id, runner);
  if (!existing) return null;

  const merged: EmploiJobInput = {
    title: input.title ?? existing.title,
    summary: input.summary !== undefined ? input.summary : existing.summary,
    description: input.description !== undefined ? input.description : existing.description,
    status: input.status ?? existing.status,
    contractType: input.contractType ?? existing.contractType,
    workMode: input.workMode ?? existing.workMode,
    seniority: input.seniority ?? existing.seniority,
    categorySlug: input.categorySlug !== undefined ? input.categorySlug : existing.categorySlug,
    employerId: input.employerId !== undefined ? input.employerId : existing.employerId,
    city: input.city !== undefined ? input.city : existing.city,
    district: input.district !== undefined ? input.district : existing.district,
    country: input.country ?? existing.country,
    countryCode: input.countryCode !== undefined ? input.countryCode : existing.countryCode,
    address: input.address !== undefined ? input.address : existing.address,
    salaryMin: input.salaryMin !== undefined ? input.salaryMin : existing.salaryMin,
    salaryMax: input.salaryMax !== undefined ? input.salaryMax : existing.salaryMax,
    salaryCurrency: input.salaryCurrency ?? existing.salaryCurrency,
    salaryPeriod: input.salaryPeriod ?? existing.salaryPeriod,
    salaryDisclosed:
      input.salaryDisclosed !== undefined ? input.salaryDisclosed : existing.salaryDisclosed,
    salaryNegotiable:
      input.salaryNegotiable !== undefined ? input.salaryNegotiable : existing.salaryNegotiable,
    isPromoted: input.isPromoted !== undefined ? input.isPromoted : existing.isPromoted,
    requirements: input.requirements ?? existing.requirements,
    responsibilities: input.responsibilities ?? existing.responsibilities,
    benefits: input.benefits ?? existing.benefits,
    skills: input.skills ?? existing.skills,
    languages: input.languages ?? existing.languages,
    educationLevel:
      input.educationLevel !== undefined ? input.educationLevel : existing.educationLevel,
    experienceYearsMin:
      input.experienceYearsMin !== undefined
        ? input.experienceYearsMin
        : existing.experienceYearsMin,
    experienceYearsMax:
      input.experienceYearsMax !== undefined
        ? input.experienceYearsMax
        : existing.experienceYearsMax,
    vacancyCount: input.vacancyCount ?? existing.vacancyCount,
    applyChannels: input.applyChannels ?? existing.applyChannels,
    applyUrl: input.applyUrl !== undefined ? input.applyUrl : existing.applyUrl,
    applyEmail: input.applyEmail !== undefined ? input.applyEmail : existing.applyEmail,
    applyInstructions:
      input.applyInstructions !== undefined
        ? input.applyInstructions
        : existing.applyInstructions,
    requireCv: input.requireCv !== undefined ? input.requireCv : existing.requireCv,
    requireCoverLetter:
      input.requireCoverLetter !== undefined
        ? input.requireCoverLetter
        : existing.requireCoverLetter,
    screeningQuestions:
      input.screeningQuestions !== undefined
        ? input.screeningQuestions
        : existing.screeningQuestions,
    images: input.images !== undefined ? input.images : existing.images,
    attachments: input.attachments !== undefined ? input.attachments : existing.attachments,
    sourceKind: input.sourceKind ?? existing.sourceKind,
    sourceName: input.sourceName !== undefined ? input.sourceName : existing.sourceName,
    sourceUrl: input.sourceUrl !== undefined ? input.sourceUrl : existing.sourceUrl,
    attributionText:
      input.attributionText !== undefined ? input.attributionText : existing.attributionText,
    attributionUrl:
      input.attributionUrl !== undefined ? input.attributionUrl : existing.attributionUrl,
    expiresAt: input.expiresAt !== undefined ? input.expiresAt : existing.expiresAt,
  };

  const clean = sanitizeJobPayload(merged);
  const publishedAt =
    clean.status === 'APPROVED'
      ? existing.publishedAt ?? new Date().toISOString()
      : existing.publishedAt;

  await runner.query(
    `UPDATE redaction_rh.emploi_jobs SET
      title=$1, summary=$2, description=$3, status=$4, contract_type=$5, work_mode=$6,
      seniority=$7, category_slug=$8, employer_id=$9, city=$10, district=$11, country=$12,
      country_code=$13, address=$14, salary_min=$15, salary_max=$16, salary_currency=$17,
      salary_period=$18, salary_disclosed=$19, salary_negotiable=$20, is_remote=$21,
      is_promoted=$22, requirements=$23, responsibilities=$24, benefits=$25, skills=$26,
      languages=$27, education_level=$28, experience_years_min=$29, experience_years_max=$30,
      vacancy_count=$31, apply_channels=$32, apply_url=$33, apply_email=$34,
      apply_instructions=$35, require_cv=$36, require_cover_letter=$37,
      screening_questions=$38, images=$39, attachments=$40, source_kind=$41, source_name=$42, source_url=$43,
      attribution_text=$44, attribution_url=$45, published_at=$46, expires_at=$47,
      updated_at=now()
     WHERE id=$48`,
    [
      clean.title,
      clean.summary,
      clean.description,
      clean.status,
      clean.contractType,
      clean.workMode,
      clean.seniority,
      clean.categorySlug,
      clean.employerId,
      clean.city,
      clean.district,
      clean.country,
      clean.countryCode,
      clean.address,
      clean.salaryMin,
      clean.salaryMax,
      clean.salaryCurrency,
      clean.salaryPeriod,
      clean.salaryDisclosed,
      clean.salaryNegotiable,
      clean.isRemote,
      clean.isPromoted,
      JSON.stringify(clean.requirements),
      JSON.stringify(clean.responsibilities),
      JSON.stringify(clean.benefits),
      JSON.stringify(clean.skills),
      JSON.stringify(clean.languages),
      clean.educationLevel,
      clean.experienceYearsMin,
      clean.experienceYearsMax,
      clean.vacancyCount,
      JSON.stringify(clean.applyChannels),
      clean.applyUrl,
      clean.applyEmail,
      clean.applyInstructions,
      clean.requireCv,
      clean.requireCoverLetter,
      clean.screeningQuestions ? JSON.stringify(clean.screeningQuestions) : null,
      JSON.stringify(clean.images),
      JSON.stringify(clean.attachments),
      clean.sourceKind,
      clean.sourceName,
      clean.sourceUrl,
      clean.attributionText,
      clean.attributionUrl,
      publishedAt,
      clean.expiresAt,
      id,
    ],
  );

  if (runner === defaultRunner) invalidateEmploiPublicCache();
  return getAdminJobById(id, runner);
}

export async function deleteAdminJob(
  id: string,
  runner: QueryRunner = defaultRunner,
): Promise<boolean> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `DELETE FROM redaction_rh.emploi_jobs WHERE id = $1 RETURNING id`,
    [id],
  );
  if (runner === defaultRunner) invalidateEmploiPublicCache();
  return (res.rowCount ?? res.rows.length) > 0;
}

function rowToEmployer(row: Record<string, unknown>): EmploiEmployer {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    logo: row.logo ? String(row.logo) : null,
    description: row.description ? String(row.description) : null,
    industry: row.industry ? String(row.industry) : null,
    sizeRange: row.size_range ? String(row.size_range) : null,
    website: row.website ? String(row.website) : null,
    city: row.city ? String(row.city) : null,
    country: row.country ? String(row.country) : null,
    countryCode: row.country_code ? String(row.country_code) : null,
    applyEmail: row.apply_email ? String(row.apply_email) : null,
    isVerified: Boolean(row.is_verified),
    jobsCount: row.jobs_count !== undefined ? Number(row.jobs_count) : undefined,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
  };
}

export async function listAdminEmployers(
  runner: QueryRunner = defaultRunner,
): Promise<EmploiEmployer[]> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `SELECT e.*, COUNT(j.id)::int AS jobs_count
     FROM redaction_rh.emploi_employers e
     LEFT JOIN redaction_rh.emploi_jobs j ON j.employer_id = e.id
     GROUP BY e.id
     ORDER BY e.is_verified DESC, e.name ASC`,
  );
  return res.rows.map(rowToEmployer);
}

export async function createAdminEmployer(
  input: EmploiEmployerInput,
  runner: QueryRunner = defaultRunner,
): Promise<EmploiEmployer> {
  await ensureEmploiSchema(runner);
  const name = (input.name || '').trim();
  if (!name) throw new Error("Le nom de l'entreprise est obligatoire.");

  const base = slugifyEmploi(name, 80);
  let slug = base;
  const exists = await runner.query(
    `SELECT id FROM redaction_rh.emploi_employers WHERE slug = $1 LIMIT 1`,
    [slug],
  );
  if (exists.rows.length) {
    slug = `${base}-${randomBytes(2).toString('hex')}`;
  }

  const id = randomUUID();
  const res = await runner.query(
    `INSERT INTO redaction_rh.emploi_employers
       (id, slug, name, logo, description, industry, size_range, website, city, country, country_code, apply_email, is_verified)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING *`,
    [
      id,
      slug,
      name,
      input.logo?.trim() || null,
      input.description?.trim() || null,
      input.industry?.trim() || null,
      input.sizeRange?.trim() || null,
      input.website?.trim() || null,
      input.city?.trim() || null,
      (input.country || 'RD Congo').trim(),
      (input.countryCode || 'CD').trim().toUpperCase(),
      input.applyEmail?.trim().toLowerCase() || null,
      Boolean(input.isVerified),
    ],
  );
  if (runner === defaultRunner) invalidateEmploiPublicCache();
  return rowToEmployer(res.rows[0]);
}

export async function updateAdminEmployer(
  id: string,
  input: Partial<EmploiEmployerInput>,
  runner: QueryRunner = defaultRunner,
): Promise<EmploiEmployer | null> {
  await ensureEmploiSchema(runner);
  const curRes = await runner.query(
    `SELECT * FROM redaction_rh.emploi_employers WHERE id = $1 LIMIT 1`,
    [id],
  );
  const cur = curRes.rows[0];
  if (!cur) return null;

  const name = input.name !== undefined ? input.name.trim() : String(cur.name);
  if (!name) throw new Error("Le nom de l'entreprise est obligatoire.");

  const res = await runner.query(
    `UPDATE redaction_rh.emploi_employers SET
      name=$1, logo=$2, description=$3, industry=$4, size_range=$5, website=$6,
      city=$7, country=$8, country_code=$9, apply_email=$10, is_verified=$11, updated_at=now()
     WHERE id=$12 RETURNING *`,
    [
      name,
      input.logo !== undefined ? input.logo?.trim() || null : cur.logo,
      input.description !== undefined ? input.description?.trim() || null : cur.description,
      input.industry !== undefined ? input.industry?.trim() || null : cur.industry,
      input.sizeRange !== undefined ? input.sizeRange?.trim() || null : cur.size_range,
      input.website !== undefined ? input.website?.trim() || null : cur.website,
      input.city !== undefined ? input.city?.trim() || null : cur.city,
      input.country !== undefined ? (input.country || 'RD Congo').trim() : cur.country,
      input.countryCode !== undefined
        ? (input.countryCode || 'CD').trim().toUpperCase()
        : cur.country_code,
      input.applyEmail !== undefined ? input.applyEmail?.trim().toLowerCase() || null : cur.apply_email,
      input.isVerified !== undefined ? Boolean(input.isVerified) : Boolean(cur.is_verified),
      id,
    ],
  );
  if (runner === defaultRunner) invalidateEmploiPublicCache();
  return rowToEmployer(res.rows[0]);
}

export async function deleteAdminEmployer(
  id: string,
  runner: QueryRunner = defaultRunner,
): Promise<boolean> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `DELETE FROM redaction_rh.emploi_employers WHERE id = $1 RETURNING id`,
    [id],
  );
  if (runner === defaultRunner) invalidateEmploiPublicCache();
  return (res.rowCount ?? res.rows.length) > 0;
}

function rowToApplication(row: Record<string, unknown>): EmploiApplicationRow {
  return {
    id: String(row.id),
    jobId: String(row.job_id),
    jobSlug: String(row.job_slug),
    jobTitle: String(row.job_title),
    employerName: row.emp_name ? String(row.emp_name) : null,
    trackToken: String(row.track_token),
    status: String(row.status) as EmploiApplicationStatus,
    fullName: row.full_name ? String(row.full_name) : null,
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    city: row.city ? String(row.city) : null,
    coverLetter: row.cover_letter ? String(row.cover_letter) : null,
    linkedInUrl: row.linkedin_url ? String(row.linkedin_url) : null,
    portfolioUrl: row.portfolio_url ? String(row.portfolio_url) : null,
    answers: asJsonObject<Record<string, string>>(row.answers),
    cvFileName: row.cv_file_name ? String(row.cv_file_name) : null,
    cvMimeType: row.cv_mime_type ? String(row.cv_mime_type) : null,
    hasCv: Boolean(row.has_cv),
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    notes: row.notes ? String(row.notes) : null,
    deliveredToRecruiter: Boolean(row.delivered_to_recruiter),
    deliveryAttempts: Number(row.delivery_attempts ?? 0),
    employerViewedAt: toIso(row.employer_viewed_at),
    timeline: asJsonArray<{ label: string; at: string; note?: string | null }>(row.timeline),
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
  };
}

export async function listAdminApplications(
  filters: { jobId?: string; status?: string; q?: string } = {},
  runner: QueryRunner = defaultRunner,
): Promise<EmploiApplicationRow[]> {
  await ensureEmploiSchema(runner);
  const conditions: string[] = ['1=1'];
  const params: unknown[] = [];

  if (filters.jobId?.trim()) {
    params.push(filters.jobId.trim());
    conditions.push(`a.job_id = $${params.length}`);
  }
  if (filters.status && filters.status !== 'ALL') {
    params.push(filters.status.toUpperCase());
    conditions.push(`a.status = $${params.length}`);
  }
  if (filters.q?.trim()) {
    params.push(`%${filters.q.trim()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(COALESCE(a.full_name,'') ILIKE ${p} OR a.email ILIKE ${p} OR j.title ILIKE ${p})`,
    );
  }

  const res = await runner.query(
    `SELECT a.id, a.job_id, a.track_token, a.status, a.full_name, a.email, a.phone, a.city,
            a.cover_letter, a.linkedin_url, a.portfolio_url, a.answers,
            a.cv_file_name, a.cv_mime_type, (a.cv_bytes IS NOT NULL) AS has_cv,
            a.rejection_reason, a.notes, a.delivered_to_recruiter, a.delivery_attempts,
            a.employer_viewed_at, a.timeline, a.created_at, a.updated_at,
            j.slug AS job_slug, j.title AS job_title, e.name AS emp_name
     FROM redaction_rh.emploi_applications a
     JOIN redaction_rh.emploi_jobs j ON j.id = a.job_id
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY a.created_at DESC
     LIMIT 300`,
    params,
  );
  return res.rows.map(rowToApplication);
}

export async function getAdminApplicationCv(
  id: string,
  runner: QueryRunner = defaultRunner,
): Promise<{ fileName: string; mimeType: string; bytes: Buffer } | null> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `SELECT cv_file_name, cv_mime_type, cv_bytes
     FROM redaction_rh.emploi_applications
     WHERE id = $1 LIMIT 1`,
    [id],
  );
  const row = res.rows[0];
  if (!row || !row.cv_bytes) return null;
  const raw = row.cv_bytes;
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as Uint8Array);
  return {
    fileName: String(row.cv_file_name || 'cv.pdf'),
    mimeType: String(row.cv_mime_type || 'application/octet-stream'),
    bytes,
  };
}

export async function updateAdminApplication(
  id: string,
  payload: { status: EmploiApplicationStatus; rejectionReason?: string | null; notes?: string | null },
  _actorEmail: string,
  runner: QueryRunner = defaultRunner,
): Promise<EmploiApplicationRow | null> {
  await ensureEmploiSchema(runner);
  const curRes = await runner.query(
    `SELECT a.*, j.slug AS job_slug, j.title AS job_title, e.name AS emp_name
     FROM redaction_rh.emploi_applications a
     JOIN redaction_rh.emploi_jobs j ON j.id = a.job_id
     LEFT JOIN redaction_rh.emploi_employers e ON e.id = j.employer_id
     WHERE a.id = $1 LIMIT 1`,
    [id],
  );
  const cur = curRes.rows[0];
  if (!cur) return null;

  const timeline = asJsonArray<{ label: string; at: string; note?: string | null }>(cur.timeline);
  const label = APPLICATION_STATUS_LABELS[payload.status] ?? payload.status;
  timeline.push({
    label: `Statut : ${label}`,
    at: new Date().toISOString(),
    note: payload.rejectionReason?.trim() || payload.notes?.trim() || null,
  });

  await runner.query(
    `UPDATE redaction_rh.emploi_applications SET
      status = $1,
      rejection_reason = $2,
      notes = $3,
      employer_viewed_at = COALESCE(employer_viewed_at, now()),
      timeline = $4,
      updated_at = now()
     WHERE id = $5`,
    [
      payload.status,
      payload.rejectionReason !== undefined ? payload.rejectionReason?.trim() || null : cur.rejection_reason,
      payload.notes !== undefined ? payload.notes?.trim() || null : cur.notes,
      JSON.stringify(timeline),
      id,
    ],
  );

  const updated = await listAdminApplications({}, runner);
  return updated.find((item) => item.id === id) ?? null;
}

export async function listAdminAlerts(
  runner: QueryRunner = defaultRunner,
): Promise<EmploiAlertRow[]> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `SELECT * FROM redaction_rh.emploi_alerts ORDER BY created_at DESC LIMIT 300`,
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    email: r.email ? String(r.email) : null,
    keywords: asJsonArray<string>(r.keywords),
    categorySlug: r.category_slug ? String(r.category_slug) : null,
    city: r.city ? String(r.city) : null,
    frequency: String(r.frequency || 'DAILY'),
    unsubscribeToken: String(r.unsubscribe_token),
    isActive: Boolean(r.is_active),
    createdAt: toIso(r.created_at) ?? new Date().toISOString(),
  }));
}

export async function deleteAdminAlert(
  id: string,
  runner: QueryRunner = defaultRunner,
): Promise<boolean> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `DELETE FROM redaction_rh.emploi_alerts WHERE id = $1 RETURNING id`,
    [id],
  );
  return (res.rowCount ?? res.rows.length) > 0;
}

export async function listAdminReports(
  runner: QueryRunner = defaultRunner,
): Promise<EmploiReportRow[]> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `SELECT r.*, j.slug AS job_slug, j.title AS job_title
     FROM redaction_rh.emploi_reports r
     JOIN redaction_rh.emploi_jobs j ON j.id = r.job_id
     ORDER BY r.created_at DESC
     LIMIT 200`,
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    jobId: String(r.job_id),
    jobSlug: String(r.job_slug),
    jobTitle: String(r.job_title),
    reason: String(r.reason),
    details: r.details ? String(r.details) : null,
    reporterEmail: r.reporter_email ? String(r.reporter_email) : null,
    status: String(r.status || 'OPEN') as EmploiReportRow['status'],
    createdAt: toIso(r.created_at) ?? new Date().toISOString(),
  }));
}

export async function updateAdminReportStatus(
  id: string,
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED',
  runner: QueryRunner = defaultRunner,
): Promise<boolean> {
  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `UPDATE redaction_rh.emploi_reports SET status = $1 WHERE id = $2 RETURNING id`,
    [status, id],
  );
  return (res.rowCount ?? res.rows.length) > 0;
}

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveEmploiMedia(
  input: {
    kind: 'LOGO' | 'IMAGE' | 'DOCUMENT';
    fileName: string;
    mimeType: string;
    bytes: Buffer;
    sourceUrl?: string | null;
    label?: string | null;
  },
  runner: QueryRunner = defaultRunner,
): Promise<EmploiMediaItem> {
  await ensureEmploiSchema(runner);
  const sha256 = createHash('sha256').update(input.bytes).digest('hex');
  const existing = await runner.query(
    `SELECT id, file_name, mime_type, size_bytes FROM redaction_rh.emploi_media WHERE sha256 = $1 LIMIT 1`,
    [sha256],
  );
  if (existing.rows[0]) {
    const row = existing.rows[0];
    const id = String(row.id);
    return {
      id,
      url: `/api/emploi/media/${id}`,
      fileName: String(row.file_name),
      mimeType: String(row.mime_type),
      sizeBytes: Number(row.size_bytes),
      label: input.label ?? null,
    };
  }

  const id = randomUUID();
  const fileName = (input.fileName || 'fichier').replace(/[^\w.\-() ]+/g, '_').slice(0, 255);
  const mimeType = (input.mimeType || 'application/octet-stream').slice(0, 120);
  const sizeBytes = input.bytes.byteLength;

  await runner.query(
    `INSERT INTO redaction_rh.emploi_media
       (id, sha256, kind, file_name, mime_type, size_bytes, bytes, source_url)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (sha256) DO NOTHING`,
    [id, sha256, input.kind, fileName, mimeType, sizeBytes, input.bytes, input.sourceUrl || null],
  );

  const saved = await runner.query(
    `SELECT id, file_name, mime_type, size_bytes FROM redaction_rh.emploi_media WHERE sha256 = $1 LIMIT 1`,
    [sha256],
  );
  const row = saved.rows[0];
  const finalId = row ? String(row.id) : id;
  return {
    id: finalId,
    url: `/api/emploi/media/${finalId}`,
    fileName: row ? String(row.file_name) : fileName,
    mimeType: row ? String(row.mime_type) : mimeType,
    sizeBytes: row ? Number(row.size_bytes) : sizeBytes,
    label: input.label ?? null,
  };
}

export async function getEmploiMediaById(
  id: string,
  runner: QueryRunner = defaultRunner,
): Promise<{
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  bytes: Buffer;
} | null> {
  if (!UUID_RX.test(id)) return null;
  const useCache = runner === defaultRunner;
  if (useCache) {
    const cached = emploiMediaCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      emploiMediaCache.delete(id);
      emploiMediaCache.set(id, cached);
      return cached.value;
    }
    if (cached) emploiMediaCache.delete(id);
  }

  await ensureEmploiSchema(runner);
  const res = await runner.query(
    `SELECT id, file_name, mime_type, size_bytes, bytes
     FROM redaction_rh.emploi_media WHERE id = $1 LIMIT 1`,
    [id],
  );
  const row = res.rows[0];
  if (!row || !row.bytes) return null;
  const raw = row.bytes;
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as Uint8Array);
  const item = {
    id: String(row.id),
    fileName: String(row.file_name || 'fichier'),
    mimeType: String(row.mime_type || 'application/octet-stream'),
    sizeBytes: Number(row.size_bytes ?? bytes.byteLength),
    bytes,
  };
  if (useCache && item.sizeBytes <= MEDIA_CACHE_MAX_BYTES) {
    if (emploiMediaCache.size >= MEDIA_CACHE_MAX_ENTRIES) {
      const oldest = emploiMediaCache.keys().next().value;
      if (oldest !== undefined) emploiMediaCache.delete(oldest);
    }
    emploiMediaCache.set(id, { value: item, expiresAt: Date.now() + MEDIA_CACHE_TTL_MS });
  }
  return item;
}

export async function setEmployerLogoIfEmpty(
  employerId: string,
  logoUrl: string,
  runner: QueryRunner = defaultRunner,
): Promise<void> {
  if (!employerId || !logoUrl.trim()) return;
  await ensureEmploiSchema(runner);
  await runner.query(
    `UPDATE redaction_rh.emploi_employers
     SET logo = $1, updated_at = now()
     WHERE id = $2 AND (logo IS NULL OR logo = '')`,
    [logoUrl.trim(), employerId],
  );
  if (runner === defaultRunner) invalidateEmploiPublicCache();
}
