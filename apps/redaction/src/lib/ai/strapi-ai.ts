import qs from 'qs';
import { getStrapiUrl } from '@/lib/redaction/config';
import type { ArticleSeoMeta } from '@wab-infos/shared';

const STRAPI_TOKEN = process.env.STRAPI_API_TOKEN;

export interface AiArticleRow {
  documentId: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  seoTitle?: string;
  seoDescription?: string;
  seoMeta?: ArticleSeoMeta | null;
  status?: string;
  isImported?: boolean;
  isBreaking?: boolean;
  aiAssisted?: boolean;
  aiProcessedAt?: string | null;
  sourceName?: string;
  sourceUrl?: string;
  publishedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  category?: { documentId: string; name: string; slug: string } | null;
  author?: { documentId: string; name: string; slug: string } | null;
  featuredImage?: {
    id: number;
    url: string;
    alternativeText?: string;
  } | null;
}

function requireToken(): string {
  if (!STRAPI_TOKEN?.trim()) {
    throw new Error('STRAPI_API_TOKEN manquant');
  }
  return STRAPI_TOKEN.trim();
}

export async function aiStrapiFetch<T>(
  path: string,
  query?: Record<string, unknown>,
  init?: RequestInit
): Promise<T> {
  const queryString = query
    ? `?${qs.stringify(query, { encodeValuesOnly: true })}`
    : '';
  const response = await fetch(`${getStrapiUrl()}/api${path}${queryString}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${requireToken()}`,
      ...init?.headers,
    },
    cache: 'no-store',
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Strapi ${path}: ${response.status} ${text.slice(0, 240)}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

function mapRow(entity: Record<string, unknown>): AiArticleRow {
  const category = entity.category as Record<string, unknown> | null | undefined;
  const author = entity.author as Record<string, unknown> | null | undefined;
  const featuredImage = entity.featuredImage as Record<string, unknown> | null | undefined;
  return {
    documentId: entity.documentId as string,
    title: (entity.title as string) || '',
    slug: (entity.slug as string) || '',
    excerpt: (entity.excerpt as string) || '',
    content: (entity.content as string) || '',
    seoTitle: entity.seoTitle as string | undefined,
    seoDescription: entity.seoDescription as string | undefined,
    seoMeta: (entity.seoMeta as ArticleSeoMeta | null | undefined) ?? null,
    status: entity.status as string | undefined,
    isImported: Boolean(entity.isImported),
    isBreaking: Boolean(entity.isBreaking),
    aiAssisted: Boolean(entity.aiAssisted),
    aiProcessedAt: (entity.aiProcessedAt as string | null | undefined) ?? null,
    sourceName: entity.sourceName as string | undefined,
    sourceUrl: entity.sourceUrl as string | undefined,
    publishedAt: (entity.publishedAt as string | null | undefined) ?? null,
    createdAt: (entity.createdAt as string | null | undefined) ?? null,
    updatedAt: (entity.updatedAt as string | null | undefined) ?? null,
    category: category?.documentId
      ? {
          documentId: category.documentId as string,
          name: (category.name as string) || '',
          slug: (category.slug as string) || '',
        }
      : null,
    author: author?.documentId
      ? {
          documentId: author.documentId as string,
          name: (author.name as string) || '',
          slug: (author.slug as string) || '',
        }
      : null,
    featuredImage: featuredImage?.id
      ? {
          id: featuredImage.id as number,
          url: (featuredImage.url as string) || '',
          alternativeText: featuredImage.alternativeText as string | undefined,
        }
      : null,
  };
}

export async function resolveRedactionHouseAuthor(): Promise<{ documentId: string; name: string }> {
  const existing = await aiStrapiFetch<{ data: Array<Record<string, unknown>> }>('/authors', {
    filters: {
      $or: [
        { slug: { $in: ['la-redaction', 'redaction-wabinfos'] } },
        { name: { $eq: 'La Rédaction' } },
      ],
    },
    fields: ['name', 'slug'],
    pagination: { pageSize: 5 },
  });
  const preferred =
    existing.data.find((row) => row.slug === 'la-redaction') ||
    existing.data.find((row) => row.slug === 'redaction-wabinfos') ||
    existing.data[0];
  if (preferred?.documentId) {
    return {
      documentId: preferred.documentId as string,
      name: (preferred.name as string) || 'La Rédaction',
    };
  }

  const created = await aiStrapiFetch<{ data: Record<string, unknown> }>('/authors', undefined, {
    method: 'POST',
    body: JSON.stringify({
      data: {
        name: 'La Rédaction',
        slug: 'la-redaction',
        role: 'Rédaction',
        bio: 'Équipe éditoriale de Wab-infos.',
      },
    }),
  });
  return {
    documentId: created.data.documentId as string,
    name: 'La Rédaction',
  };
}

const ARTICLE_FIELDS = [
  'title',
  'slug',
  'excerpt',
  'content',
  'seoTitle',
  'seoDescription',
  'seoMeta',
  'status',
  'isImported',
  'isBreaking',
  'aiAssisted',
  'aiProcessedAt',
  'sourceName',
  'sourceUrl',
  'publishedAt',
  'createdAt',
  'updatedAt',
];

export const DEFAULT_AI_DRAFT_MAX_AGE_HOURS = 24;

export function getAiDraftMaxAgeHours(): number {
  const raw = Number(process.env.AI_DRAFT_MAX_AGE_HOURS || DEFAULT_AI_DRAFT_MAX_AGE_HOURS);
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_AI_DRAFT_MAX_AGE_HOURS;
  return Math.min(Math.floor(raw), 168);
}

export function isFreshDraft(
  row: Pick<AiArticleRow, 'createdAt' | 'updatedAt'>,
  maxAgeHours = getAiDraftMaxAgeHours(),
  nowMs = Date.now()
): boolean {
  const raw = row.createdAt || row.updatedAt;
  if (!raw) return false;
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts <= maxAgeHours * 3_600_000;
}

function stripHtmlForCheck(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isProcessableDraft(row: AiArticleRow): boolean {
  const title = row.title.trim();
  if (!title || /^sans titre$/i.test(title)) return false;
  return stripHtmlForCheck(row.content).length >= 80;
}

/**
 * Strapi v5 renvoie aussi la copie draft des articles déjà publiés quand on interroge `status=draft`.
 * On exclut tout `documentId` déjà présent côté `status=published` pour ne jamais réécrire un article en ligne.
 */
async function filterUnpublishedDrafts(rows: AiArticleRow[]): Promise<AiArticleRow[]> {
  if (!rows.length) return [];
  const docIds = [...new Set(rows.map((row) => row.documentId).filter(Boolean))];
  if (!docIds.length) return [];

  const publishedResponse = await aiStrapiFetch<{ data?: Array<{ documentId?: string }> }>(
    '/articles',
    {
      filters: { documentId: { $in: docIds } },
      fields: ['documentId'],
      pagination: { pageSize: Math.max(docIds.length, 25) },
      status: 'published',
    }
  );
  const publishedIds = new Set(
    (publishedResponse.data ?? [])
      .map((item) => item.documentId)
      .filter((id): id is string => Boolean(id))
  );

  return rows.filter(
    (row) => !publishedIds.has(row.documentId) && !row.aiProcessedAt && row.status !== 'published'
  );
}

export async function listDraftsForAi(
  limit: number,
  options?: { breakingOnly?: boolean; maxAgeHours?: number }
): Promise<AiArticleRow[]> {
  const max = Math.min(Math.max(limit, 1), 20);
  const breakingOnly = Boolean(options?.breakingOnly);
  const maxAgeHours = options?.maxAgeHours ?? getAiDraftMaxAgeHours();
  const cutoffIso = new Date(Date.now() - maxAgeHours * 3_600_000).toISOString();
  const filters: Record<string, unknown> = breakingOnly
    ? {
        isBreaking: { $eq: true },
        status: { $eq: 'draft' },
        aiProcessedAt: { $null: true },
        createdAt: { $gte: cutoffIso },
      }
    : {
        $or: [{ isBreaking: { $eq: true } }, { isImported: { $eq: true } }],
        status: { $eq: 'draft' },
        aiProcessedAt: { $null: true },
        createdAt: { $gte: cutoffIso },
      };

  const response = await aiStrapiFetch<{ data: Array<Record<string, unknown>> }>('/articles', {
    filters,
    populate: {
      category: { fields: ['name', 'slug'] },
      author: { fields: ['name', 'slug'] },
      featuredImage: { fields: ['url', 'alternativeText'] },
    },
    fields: ARTICLE_FIELDS,
    sort: breakingOnly ? ['updatedAt:desc'] : ['isBreaking:desc', 'updatedAt:desc'],
    pagination: { pageSize: Math.min(Math.max(max * 4, breakingOnly ? 20 : 25), 50) },
    status: 'draft',
  });

  const mapped = (response.data ?? []).map(mapRow);
  const unpublished = await filterUnpublishedDrafts(mapped);
  return unpublished
    .filter((row) => isProcessableDraft(row) && isFreshDraft(row, maxAgeHours))
    .slice(0, max);
}

export async function deleteAiArticleDraft(documentId: string): Promise<void> {
  await aiStrapiFetch(`/articles/${documentId}`, undefined, { method: 'DELETE' });
}

/**
 * Supprime les anciens brouillons non publiés (jamais de suppression si une version publiée existe).
 */
export async function purgeStaleDraftsForAi(options?: {
  maxAgeHours?: number;
  limit?: number;
}): Promise<{
  deleted: number;
  documentIds: string[];
  errors: Array<{ documentId: string; error: string }>;
}> {
  const maxAgeHours = options?.maxAgeHours ?? getAiDraftMaxAgeHours();
  const max = Math.min(Math.max(options?.limit ?? 25, 1), 100);
  const cutoffIso = new Date(Date.now() - maxAgeHours * 3_600_000).toISOString();

  const response = await aiStrapiFetch<{
    data?: Array<{
      documentId?: string;
      title?: string;
      status?: string;
      createdAt?: string | null;
      updatedAt?: string | null;
      scheduledAt?: string | null;
    }>;
  }>('/articles', {
    filters: {
      status: { $eq: 'draft' },
      createdAt: { $lt: cutoffIso },
      scheduledAt: { $null: true },
    },
    fields: ['documentId', 'title', 'status', 'createdAt', 'updatedAt', 'scheduledAt'],
    sort: ['createdAt:asc'],
    pagination: { pageSize: max },
    status: 'draft',
  });

  const candidates = (response.data ?? []).filter(
    (row): row is {
      documentId: string;
      title?: string;
      status?: string;
      createdAt?: string | null;
      updatedAt?: string | null;
      scheduledAt?: string | null;
    } => Boolean(row.documentId)
  );
  if (!candidates.length) {
    return { deleted: 0, documentIds: [], errors: [] };
  }

  const docIds = [...new Set(candidates.map((row) => row.documentId))];
  const publishedResponse = await aiStrapiFetch<{ data?: Array<{ documentId?: string }> }>(
    '/articles',
    {
      filters: { documentId: { $in: docIds } },
      fields: ['documentId'],
      pagination: { pageSize: Math.max(docIds.length, 25) },
      status: 'published',
    }
  );
  const publishedIds = new Set(
    (publishedResponse.data ?? [])
      .map((item) => item.documentId)
      .filter((id): id is string => Boolean(id))
  );

  const staleRows = candidates.filter(
    (row) =>
      !publishedIds.has(row.documentId) &&
      row.status === 'draft' &&
      !row.scheduledAt &&
      !isFreshDraft(row, maxAgeHours)
  );

  const documentIds: string[] = [];
  const errors: Array<{ documentId: string; error: string }> = [];

  for (const row of staleRows) {
    try {
      await deleteAiArticleDraft(row.documentId);
      documentIds.push(row.documentId);
    } catch (error) {
      errors.push({
        documentId: row.documentId,
        error: error instanceof Error ? error.message : 'suppression impossible',
      });
    }
  }

  return { deleted: documentIds.length, documentIds, errors };
}

export async function listImportedDraftsForAi(limit: number): Promise<AiArticleRow[]> {
  return listDraftsForAi(limit, { breakingOnly: false });
}

export async function getAiArticle(documentId: string): Promise<AiArticleRow | null> {
  try {
    const draft = await aiStrapiFetch<{ data: Record<string, unknown> | null }>(
      `/articles/${documentId}`,
      {
        populate: {
          category: { fields: ['name', 'slug'] },
          author: { fields: ['name', 'slug'] },
          featuredImage: { fields: ['url', 'alternativeText'] },
        },
        status: 'draft',
      }
    );
    if (draft.data?.documentId) return mapRow(draft.data);
  } catch {
    // try published
  }
  try {
    const published = await aiStrapiFetch<{ data: Record<string, unknown> | null }>(
      `/articles/${documentId}`,
      {
        populate: {
          category: { fields: ['name', 'slug'] },
          author: { fields: ['name', 'slug'] },
          featuredImage: { fields: ['url', 'alternativeText'] },
        },
        status: 'published',
      }
    );
    if (published.data?.documentId) return mapRow(published.data);
  } catch {
    return null;
  }
  return null;
}

export async function listCategoriesForAi(): Promise<Array<{ documentId: string; name: string; slug: string }>> {
  const response = await aiStrapiFetch<{ data: Array<Record<string, unknown>> }>('/categories', {
    fields: ['name', 'slug'],
    pagination: { pageSize: 100 },
    sort: ['name:asc'],
  });
  return (response.data ?? [])
    .filter((row) => row.documentId)
    .map((row) => ({
      documentId: row.documentId as string,
      name: (row.name as string) || '',
      slug: (row.slug as string) || '',
    }));
}

export async function saveAiArticleDraft(
  documentId: string,
  data: Record<string, unknown>
): Promise<void> {
  await aiStrapiFetch(`/articles/${documentId}?status=draft`, undefined, {
    method: 'PUT',
    body: JSON.stringify({ data }),
  });
}

export async function publishAiArticle(
  documentId: string,
  data: Record<string, unknown>
): Promise<{ slug?: string; categorySlug?: string }> {
  const now = new Date().toISOString();
  const res = await aiStrapiFetch<{
    data?: { slug?: string; category?: { slug?: string } | null };
  }>(`/articles/${documentId}?status=published`, { populate: { category: { fields: ['slug'] } } }, {
    method: 'PUT',
    body: JSON.stringify({
      data: {
        ...data,
        status: 'published',
        scheduledAt: null,
        publishedAt: now,
        wpPublishedAt: now,
      },
    }),
  });
  return {
    slug: res.data?.slug,
    categorySlug: res.data?.category?.slug,
  };
}

export async function createAiDraftArticle(data: Record<string, unknown>): Promise<string> {
  const response = await aiStrapiFetch<{ data: Record<string, unknown> }>(
    '/articles?status=draft',
    undefined,
    {
      method: 'POST',
      body: JSON.stringify({ data: { ...data, status: 'draft', publishedAt: null, scheduledAt: null } }),
    }
  );
  return response.data.documentId as string;
}
