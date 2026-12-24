import { cache } from 'react';
import { cookies } from 'next/headers';
import { unstable_cache } from 'next/cache';
import qs from 'qs';
import { ensureStrapiLoopback } from '@/lib/redaction/cms-loopback';
import { getStrapiUrl, REDACTION_COOKIE } from '@/lib/redaction/config';

ensureStrapiLoopback();
import type {
  ArticleEditorPayload,
  ArticleListSort,
  EditorAuthorProfilePayload,
  FcmSubscriptionPayload,
  ListEditorArticlesOptions,
  ListEditorArticlesResult,
  RedactionArticle,
  RedactionAuthor,
  RedactionCategory,
  RedactionComment,
  RedactionMediaItem,
  RedactionStats,
  RedactionUser,
} from '@/lib/redaction/types';
import { calculateReadingTime, generateSeoDescription, generateSeoTitle, slugify } from '@/lib/utils';
import { isLiveRedactionArticle } from '@/lib/redaction/status-label';
import { computeMediaContentHash } from '@/lib/redaction/media-fingerprint';
import { DuplicateMediaError } from '@/lib/redaction/duplicate-media-error';
import { triggerSiteArticleRevalidation } from '@/lib/redaction/trigger-site-revalidation';
import {
  analyzeArticleSeo,
  DEFAULT_ARTICLE_UI,
  normalizeArticleSeoMeta,
  trimArticleSeoMeta,
} from '@wab-infos/shared';

export { isLiveRedactionArticle };

const STRAPI_TOKEN = process.env.STRAPI_API_TOKEN;
const STATS_REVALIDATE_SEC = 60;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface StrapiEntity {
  id: number;
  documentId: string;
  [key: string]: unknown;
}

interface StrapiListResponse<T = StrapiEntity> {
  data: T[];
  meta: { pagination: { page: number; pageCount: number; total: number } };
}

function apiTokenHeaders(): HeadersInit {
  if (!STRAPI_TOKEN) {
    throw new Error('STRAPI_API_TOKEN manquant pour l’espace rédaction');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${STRAPI_TOKEN}`,
  };
}

async function strapiFetch<T>(
  path: string,
  params?: Record<string, unknown>,
  options?: RequestInit
): Promise<T> {
  const query = params ? `?${qs.stringify(params, { encodeValuesOnly: true })}` : '';
  const url = `${getStrapiUrl()}/api${path}${query}`;
  const method = (options?.method ?? 'GET').toUpperCase();
  const canRetry = method === 'GET' || method === 'HEAD';

  let res: Response | null = null;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < (canRetry ? 3 : 1); attempt += 1) {
    try {
      res = await fetch(url, {
        ...options,
        headers: { ...apiTokenHeaders(), ...options?.headers },
        cache: 'no-store',
      });
      break;
    } catch (err) {
      lastError = err;
      const causeCode = (err as { cause?: { code?: string } })?.cause?.code ?? '';
      const transient = ['ECONNRESET', 'UND_ERR_SOCKET', 'ETIMEDOUT', 'EPIPE'].includes(causeCode);
      if (!canRetry || !transient || attempt === 2) throw err;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  if (!res) throw lastError ?? new Error('Strapi fetch failed');

  const text = await res.text();

  if (!res.ok) {
    throw new Error(`Strapi ${res.status}: ${text.slice(0, 200)}`);
  }

  if (!text.trim()) {
    return {} as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Réponse Strapi invalide: ${text.slice(0, 120)}`);
  }
}

export async function getRedactionJwt(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(`__Host-${REDACTION_COOKIE}`)?.value ?? jar.get(REDACTION_COOKIE)?.value ?? null;
}

async function verifyUsersPermissionsUser(jwt: string): Promise<RedactionUser | null> {
  const res = await fetch(`${getStrapiUrl()}/api/users/me`, {
    headers: { Authorization: `Bearer ${jwt}` },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const user = (await res.json()) as { id: number; email: string; username: string };
  if (!user.email) return null;

  return resolveRedactionUserAfterAuth(user, jwt);
}

function normalizeStrapiRoleName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const SUPER_ADMIN_ROLE_NAMES = new Set(
  [
    'super admin',
    'superadmin',
    'super-admin',
    'strapi-super-admin',
    'administrateur',
    'admin',
    ...(process.env.REDACTION_SUPER_ADMIN_ROLES?.split(',').map((s) => s.trim()).filter(Boolean) ??
      []),
  ].map(normalizeStrapiRoleName)
);

const EDITOR_ROLE_NAMES = new Set(
  [
    'editor',
    'editeur',
    'éditeur',
    'strapi-editor',
    'redacteur',
    'rédacteur',
    ...(process.env.REDACTION_EDITOR_ROLES?.split(',').map((s) => s.trim()).filter(Boolean) ??
      []),
  ].map(normalizeStrapiRoleName)
);

function isSuperAdminStrapiRoleName(roleName?: string): boolean {
  if (!roleName) return false;
  return SUPER_ADMIN_ROLE_NAMES.has(normalizeStrapiRoleName(roleName));
}

function isEditorStrapiRoleName(roleName?: string): boolean {
  if (!roleName) return false;
  return EDITOR_ROLE_NAMES.has(normalizeStrapiRoleName(roleName));
}

function mapUsersPermissionsToRedactionUser(
  user: { id: number; email: string; username: string },
  strapiRoleName?: string
): RedactionUser {
  let role: RedactionUser['role'] = 'author';
  if (isSuperAdminStrapiRoleName(strapiRoleName)) {
    role = 'admin';
  } else if (isEditorStrapiRoleName(strapiRoleName)) {
    role = 'editor';
  }

  return {
    id: user.id,
    email: user.email.toLowerCase(),
    username: user.username,
    role,
    strapiRoleName,
  };
}

function mapAdminPanelToRedactionUser(
  admin: { id: number; email: string; username: string },
  strapiRoleNames: string[]
): RedactionUser {
  const normalized = strapiRoleNames.map(normalizeStrapiRoleName);
  let role: RedactionUser['role'] = 'admin';

  if (normalized.some((name) => SUPER_ADMIN_ROLE_NAMES.has(name))) {
    role = 'admin';
  } else if (normalized.some((name) => EDITOR_ROLE_NAMES.has(name))) {
    role = 'editor';
  } else if (normalized.length > 0) {
    role = 'editor';
  }

  return {
    id: admin.id,
    email: admin.email.toLowerCase(),
    username: admin.username,
    role,
    strapiRoleName: strapiRoleNames.join(', ') || undefined,
  };
}

async function fetchUsersPermissionsRoleNameByEmail(
  email: string
): Promise<string | undefined> {
  try {
    const response = await strapiFetch<{
      data?: Array<{ role?: { name?: string } }>;
    }>('/users', {
      filters: { email: { $eqi: email.toLowerCase() } },
      populate: { role: true },
      pagination: { pageSize: 1 },
    });
    const row = response.data?.[0];
    return row?.role?.name;
  } catch {
    return undefined;
  }
}

async function fetchRedactionProfileFromCms(email: string): Promise<{
  adminPanelRoles: string[];
  usersPermissionsRole: string | null;
} | null> {
  const secret =
    process.env.REVALIDATION_SECRET?.trim() || process.env.PUSH_SECRET?.trim();
  if (!secret) return null;

  try {
    const url = new URL(`${getStrapiUrl()}/auth/redaction-profile`);
    url.searchParams.set('email', email.toLowerCase());
    const res = await fetch(url, {
      headers: { 'x-revalidation-secret': secret },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      adminPanelRoles?: string[];
      usersPermissionsRole?: string | null;
    };
    return {
      adminPanelRoles: body.adminPanelRoles ?? [],
      usersPermissionsRole: body.usersPermissionsRole ?? null,
    };
  } catch {
    return null;
  }
}

async function resolveRedactionUserAfterAuth(
  user: { id: number; email: string; username: string },
  jwt: string
): Promise<RedactionUser> {
  const email = user.email.toLowerCase();
  const username = user.username || email.split('@')[0] || 'user';

  let strapiRoleName = await fetchUsersPermissionsRoleName(user.id, jwt);
  if (!strapiRoleName) {
    strapiRoleName = await fetchUsersPermissionsRoleNameByEmail(email);
  }

  const profile = await fetchRedactionProfileFromCms(email);
  if (!strapiRoleName && profile?.usersPermissionsRole) {
    strapiRoleName = profile.usersPermissionsRole;
  }

  const adminPanelRoles = profile?.adminPanelRoles ?? [];
  if (adminPanelRoles.length > 0) {
    return mapAdminPanelToRedactionUser({ id: user.id, email, username }, adminPanelRoles);
  }

  return mapUsersPermissionsToRedactionUser({ id: user.id, email, username }, strapiRoleName);
}

async function fetchUsersPermissionsRoleName(
  userId: number,
  jwt?: string
): Promise<string | undefined> {
  try {
    const response = await strapiFetch<{
      role?: { name?: string };
    }>(`/users/${userId}`, { populate: { role: true } });
    if (response.role?.name) return response.role.name;
  } catch {
    // token API ou populate indisponible — repli JWT ci-dessous
  }

  if (!jwt) return undefined;

  try {
    const res = await fetch(`${getStrapiUrl()}/api/users/me?populate=role`, {
      headers: { Authorization: `Bearer ${jwt}` },
      cache: 'no-store',
    });
    if (!res.ok) return undefined;
    const body = (await res.json()) as { role?: { name?: string } };
    return body.role?.name;
  } catch {
    return undefined;
  }
}

async function verifyAdminUser(jwt: string): Promise<RedactionUser | null> {
  const res = await fetch(`${getStrapiUrl()}/admin/users/me`, {
    headers: { Authorization: `Bearer ${jwt}` },
    cache: 'no-store',
  });
  if (!res.ok) return null;

  const body = (await res.json()) as {
    data?: {
      id: number;
      email: string;
      firstname?: string;
      lastname?: string;
      username?: string;
      roles?: Array<{ name?: string; code?: string }>;
    };
  };
  const admin = body.data;
  if (!admin?.email) return null;

  const displayName = [admin.firstname, admin.lastname].filter(Boolean).join(' ').trim();
  const roleNames =
    admin.roles?.map((role) => role.name || role.code || '').filter(Boolean) ?? [];

  return mapAdminPanelToRedactionUser(
    {
      id: admin.id,
      email: admin.email,
      username: admin.username || displayName || admin.email.split('@')[0],
    },
    roleNames
  );
}

export async function verifyRedactionUser(jwt: string): Promise<RedactionUser | null> {
  try {
    const fromUsers = await verifyUsersPermissionsUser(jwt);
    if (fromUsers) return fromUsers;
    return await verifyAdminUser(jwt);
  } catch {
    return null;
  }
}

export const requireRedactionUser = cache(async (): Promise<RedactionUser> => {
  const jwt = await getRedactionJwt();
  if (!jwt) throw new RedactionAuthError('Non connecté');
  const user = await verifyRedactionUser(jwt);
  if (!user) throw new RedactionAuthError('Session expirée');
  return user;
});

export function isRedactionSuperAdmin(user: RedactionUser): boolean {
  return user.role === 'admin';
}

/** Peut publier au nom d'un autre rédacteur (rôle Super Admin Strapi uniquement). */
export function canAssignArticleAuthor(user: RedactionUser): boolean {
  return user.role === 'admin';
}

/** Peut supprimer n'importe quel article (publié, planifié, brouillon). */
export function canDeleteAnyArticle(user: RedactionUser): boolean {
  return user.role === 'admin';
}

export function canDeleteArticle(user: RedactionUser, article: RedactionArticle): boolean {
  if (canDeleteAnyArticle(user)) return true;
  return article.status === 'draft' && !isLiveRedactionArticle(article);
}

export async function requireRedactionSuperAdmin(): Promise<RedactionUser> {
  const user = await requireRedactionUser();
  if (!isRedactionSuperAdmin(user)) {
    throw new RedactionAuthError('Accès réservé aux administrateurs');
  }
  return user;
}

export class RedactionAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RedactionAuthError';
  }
}

function resolveArticleStatus(entity: StrapiEntity): RedactionArticle['status'] {
  const raw = (entity.status as RedactionArticle['status']) ?? 'draft';
  const publishedAt = entity.publishedAt as string | undefined;
  const scheduledAt = entity.scheduledAt as string | undefined;

  if (raw === 'archived') return 'archived';

  if (!publishedAt) {
    if (raw === 'scheduled' && scheduledAt && new Date(scheduledAt).getTime() > Date.now()) {
      return 'scheduled';
    }
    return 'draft';
  }

  if (raw === 'scheduled' && scheduledAt && new Date(scheduledAt).getTime() > Date.now()) {
    return 'scheduled';
  }

  return 'published';
}

function mapArticle(entity: StrapiEntity): RedactionArticle {
  const category = entity.category as StrapiEntity | null | undefined;
  const secondaryCategories = (entity.secondaryCategories as StrapiEntity[] | null | undefined) ?? [];
  const tags = (entity.tags as StrapiEntity[] | null | undefined) ?? [];
  const featuredImage = entity.featuredImage as StrapiEntity | null | undefined;

  return {
    documentId: entity.documentId,
    title: entity.title as string,
    slug: entity.slug as string,
    excerpt: entity.excerpt as string,
    content: entity.content as string,
    seoTitle: entity.seoTitle as string | undefined,
    seoDescription: entity.seoDescription as string | undefined,
    canonicalUrl: entity.canonicalUrl as string | undefined,
    seoMeta: normalizeArticleSeoMeta(entity.seoMeta),
    status: resolveArticleStatus(entity),
    isBreaking: (entity.isBreaking as boolean) ?? false,
    isFeatured: (entity.isFeatured as boolean) ?? false,
    viewCount: (entity.viewCount as number) ?? 0,
    readingTime: (entity.readingTime as number) ?? 3,
    isImported: Boolean(entity.isImported),
    aiAssisted: Boolean(entity.aiAssisted),
    aiProcessedAt: (entity.aiProcessedAt as string | undefined) || undefined,
    sourceName: (entity.sourceName as string | undefined) || undefined,
    sourceUrl: (entity.sourceUrl as string | undefined) || undefined,
    publishedAt: entity.publishedAt as string | undefined,
    wpPublishedAt: entity.wpPublishedAt as string | undefined,
    scheduledAt: entity.scheduledAt as string | undefined,
    updatedAt: entity.updatedAt as string,
    category: category
      ? {
          documentId: category.documentId,
          name: category.name as string,
          slug: category.slug as string,
          color: category.color as string | undefined,
        }
      : undefined,
    secondaryCategories: secondaryCategories.map((item) => ({
      documentId: item.documentId,
      name: item.name as string,
      slug: item.slug as string,
      color: item.color as string | undefined,
    })),
    tagNames: tags.map((item) => item.name as string).filter(Boolean),
    featuredImage: featuredImage?.url
      ? {
          id: featuredImage.id,
          url: featuredImage.url as string,
          alternativeText: featuredImage.alternativeText as string | undefined,
          caption: featuredImage.caption as string | undefined,
        }
      : undefined,
    author: (() => {
      const authorEntity = entity.author as StrapiEntity | null | undefined;
      if (!authorEntity?.documentId) return undefined;
      return {
        documentId: authorEntity.documentId,
        name: authorEntity.name as string,
        slug: authorEntity.slug as string,
      };
    })(),
  };
}

function mapAuthorEntity(entity: StrapiEntity): RedactionAuthor {
  const avatar = entity.avatar as StrapiEntity | null | undefined;
  return {
    documentId: entity.documentId,
    name: entity.name as string,
    slug: entity.slug as string,
    email: (entity.email as string | undefined) || undefined,
    bio: (entity.bio as string | undefined) || undefined,
    role: (entity.role as string | undefined) || undefined,
    twitter: (entity.twitter as string | undefined) || undefined,
    avatar: avatar?.url
      ? {
          id: avatar.id,
          url: avatar.url as string,
        }
      : undefined,
  };
}

const resolveAuthorForUser = cache(async (user: RedactionUser): Promise<RedactionAuthor> => {
  const response = await strapiFetch<{ data: StrapiEntity[] }>('/authors', {
    filters: { email: { $eqi: user.email } },
    populate: { avatar: true },
    pagination: { pageSize: 1 },
  });

  if (response.data[0]) {
    return mapAuthorEntity(response.data[0]);
  }

  const slug = user.username
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  const created = await strapiFetch<{ data: StrapiEntity }>('/authors', {
    populate: { avatar: true },
  }, {
    method: 'POST',
    body: JSON.stringify({
      data: {
        name: user.username || user.email.split('@')[0],
        slug: slug || `auteur-${user.id}`,
        email: user.email,
        role: 'Journaliste',
      },
    }),
  });

  return mapAuthorEntity(created.data);
});

function normalizeAuthorUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 60);
}

/** Met à jour le profil public du rédacteur (nom, @username, bio, photo, X…). */
export async function updateEditorAuthorProfile(
  user: RedactionUser,
  payload: EditorAuthorProfilePayload
): Promise<RedactionAuthor> {
  const author = await resolveAuthorForUser(user);
  const data: Record<string, unknown> = {};

  if (payload.name !== undefined) {
    const name = payload.name.trim();
    if (!name) {
      throw new RedactionAuthError('Le nom affiché est requis');
    }
    if (name.length > 120) {
      throw new RedactionAuthError('Nom trop long (120 caractères max)');
    }
    data.name = name;
  }

  if (payload.username !== undefined) {
    const username = normalizeAuthorUsername(payload.username);
    if (!username || username.length < 2) {
      throw new RedactionAuthError('Nom d’utilisateur invalide (2 caractères min.)');
    }
    if (!/^[a-z0-9]([a-z0-9_-]*[a-z0-9])?$/.test(username)) {
      throw new RedactionAuthError('Nom d’utilisateur : lettres, chiffres, _ ou -');
    }
    if (username !== author.slug) {
      const existing = await strapiFetch<{ data: StrapiEntity[] }>('/authors', {
        filters: {
          slug: { $eqi: username },
          documentId: { $ne: author.documentId },
        },
        pagination: { pageSize: 1 },
      });
      if (existing.data[0]) {
        throw new RedactionAuthError('Ce nom d’utilisateur est déjà pris');
      }
      data.slug = username;
    }
  }

  if (payload.bio !== undefined) {
    const bio = payload.bio?.trim() || null;
    if (bio && bio.length > 2000) {
      throw new RedactionAuthError('Bio trop longue (2000 caractères max)');
    }
    data.bio = bio;
  }

  if (payload.role !== undefined) {
    const role = payload.role?.trim() || null;
    if (role && role.length > 80) {
      throw new RedactionAuthError('Fonction trop longue (80 caractères max)');
    }
    data.role = role;
  }

  if (payload.twitter !== undefined) {
    let twitter = payload.twitter?.trim() || null;
    if (twitter) {
      twitter = twitter.replace(/^@+/, '');
      if (/^https?:\/\//i.test(twitter)) {
        try {
          const parsed = new URL(twitter);
          const handle = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
          twitter = handle.replace(/^@+/, '') || twitter;
        } catch {
          // garder tel quel
        }
      }
      if (twitter.length > 100) {
        throw new RedactionAuthError('Identifiant X trop long');
      }
    }
    data.twitter = twitter;
  }

  if (payload.avatarId !== undefined) {
    data.avatar = payload.avatarId;
  }

  if (Object.keys(data).length === 0) {
    return author;
  }

  // Conserver l’e-mail de compte lié (ne pas le modifier depuis le formulaire).
  if (!author.email && user.email) {
    data.email = user.email;
  }

  const response = await strapiFetch<{ data: StrapiEntity }>(
    `/authors/${author.documentId}`,
    { populate: { avatar: true } },
    {
      method: 'PUT',
      body: JSON.stringify({ data }),
    }
  );

  return mapAuthorEntity(response.data);
}

export const getEditorProfile = cache(async function getEditorProfile(user: RedactionUser): Promise<{
  user: RedactionUser;
  author: RedactionAuthor;
  isSuperAdmin: boolean;
  canAssignAuthor: boolean;
  canDeleteAnyArticle: boolean;
  canManageAllArticles: boolean;
}> {
  const author = await resolveAuthorForUser(user);
  const isSuperAdmin = isRedactionSuperAdmin(user);
  return {
    user,
    author,
    isSuperAdmin,
    canAssignAuthor: canAssignArticleAuthor(user),
    canDeleteAnyArticle: canDeleteAnyArticle(user),
    canManageAllArticles: isSuperAdmin,
  };
});

const PLACEHOLDER_TITLE = 'Sans titre';

function isPlaceholderTitle(title: string | undefined): boolean {
  return !title?.trim() || title.trim().toLowerCase() === PLACEHOLDER_TITLE.toLowerCase();
}

function isGenericSlug(slug: string | undefined): boolean {
  if (!slug?.trim()) return true;
  return ['article', 'articles', 'post', 'nouveau', 'brouillon', 'sans-titre'].includes(
    slug.trim().toLowerCase()
  );
}

function generateArticleSlug(title: string): string {
  const base = slugify(title).slice(0, 100);
  return base || `article-${Date.now().toString(36)}`;
}

function resolveArticleSlug(
  existing: { slug?: string; title?: string },
  newTitle: string
): string {
  const title = newTitle.trim();
  if (isGenericSlug(existing.slug)) return generateArticleSlug(title);
  if (
    isPlaceholderTitle(existing.title) &&
    !isPlaceholderTitle(title) &&
    existing.slug?.trim().toLowerCase() === slugify(PLACEHOLDER_TITLE)
  ) {
    return generateArticleSlug(title);
  }
  return existing.slug!.trim();
}

async function buildListAuthorFilter(
  user: RedactionUser,
  authorDocumentId?: string
): Promise<Record<string, unknown>> {
  if (isRedactionSuperAdmin(user)) {
    if (authorDocumentId?.trim()) {
      return { author: { documentId: { $eq: authorDocumentId.trim() } } };
    }
    return {};
  }

  const author = await resolveAuthorForUser(user);
  return { author: { documentId: { $eq: author.documentId } } };
}

function buildArticleSearchFilter(search?: string): Record<string, unknown> {
  const q = search?.trim();
  if (!q) return {};
  return {
    $or: [
      { title: { $containsi: q } },
      { excerpt: { $containsi: q } },
      { slug: { $containsi: q } },
    ],
  };
}

function mergeArticleListFilters(
  authorFilter: Record<string, unknown>,
  search?: string,
  categoryDocumentId?: string,
  importedOnly?: boolean
): Record<string, unknown> {
  const parts: Record<string, unknown>[] = [];
  if (Object.keys(authorFilter).length > 0) parts.push(authorFilter);
  const searchFilter = buildArticleSearchFilter(search);
  if (Object.keys(searchFilter).length > 0) parts.push(searchFilter);
  if (categoryDocumentId?.trim()) {
    parts.push({ category: { documentId: { $eq: categoryDocumentId.trim() } } });
  }
  if (importedOnly) {
    parts.push({ isImported: { $eq: true } });
  }
  if (parts.length === 0) return {};
  if (parts.length === 1) return parts[0]!;
  return { $and: parts };
}

function computeArticleSeoScore(article: RedactionArticle): number {
  return analyzeArticleSeo({
    title: article.title ?? '',
    excerpt: article.excerpt ?? '',
    contentHtml: article.content ?? '',
    slug: article.slug,
    seoTitle: article.seoTitle ?? '',
    seoDescription: article.seoDescription ?? '',
    canonicalUrl: article.canonicalUrl,
    hasFeaturedImage: Boolean(article.featuredImage?.url),
    featuredImageAlt: article.featuredImage?.alternativeText,
    categoryName: article.category?.name,
    categorySlug: article.category?.slug,
    tagNames: article.tagNames,
    seoMeta: normalizeArticleSeoMeta(article.seoMeta),
    articleUi: DEFAULT_ARTICLE_UI,
  }).score;
}

function withSeoScores(
  articles: RedactionArticle[],
  omitContent: boolean
): RedactionArticle[] {
  return articles.map((article) => {
    const seoScore = computeArticleSeoScore(article);
    return {
      ...article,
      seoScore,
      content: omitContent ? '' : article.content,
    };
  });
}

function sortEditorArticles(
  articles: RedactionArticle[],
  sort: ArticleListSort = 'updatedAt:desc'
): RedactionArticle[] {
  const [field, direction] = sort.split(':') as [string, 'asc' | 'desc'];
  const mul = direction === 'asc' ? 1 : -1;

  return [...articles].sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case 'views':
        cmp = (a.viewCount ?? 0) - (b.viewCount ?? 0);
        break;
      case 'seo':
        cmp = (a.seoScore ?? 0) - (b.seoScore ?? 0);
        break;
      case 'title':
        cmp = (a.title || '').localeCompare(b.title || '', 'fr', { sensitivity: 'base' });
        break;
      case 'category':
        cmp = (a.category?.name || 'zzz').localeCompare(b.category?.name || 'zzz', 'fr', {
          sensitivity: 'base',
        });
        break;
      case 'author':
        cmp = (a.author?.name || 'zzz').localeCompare(b.author?.name || 'zzz', 'fr', {
          sensitivity: 'base',
        });
        break;
      case 'publishedAt': {
        const at = a.publishedAt || a.wpPublishedAt || '';
        const bt = b.publishedAt || b.wpPublishedAt || '';
        cmp = new Date(at || 0).getTime() - new Date(bt || 0).getTime();
        break;
      }
      case 'updatedAt':
      default:
        cmp = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
        break;
    }
    if (cmp !== 0) return cmp * mul;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

function strapiSortForList(sort: ArticleListSort | undefined): string[] {
  switch (sort) {
    case 'updatedAt:asc':
      return ['updatedAt:asc'];
    case 'publishedAt:desc':
      return ['publishedAt:desc'];
    case 'views:desc':
      return ['viewCount:desc'];
    case 'views:asc':
      return ['viewCount:asc'];
    case 'title:asc':
      return ['title:asc'];
    case 'updatedAt:desc':
    default:
      return ['updatedAt:desc'];
  }
}

async function fetchAllArticleEntities(
  listParams: Record<string, unknown>,
  authorFilter: Record<string, unknown>,
  publicationStatus: 'published' | 'draft',
  extraFilters?: Record<string, unknown>
): Promise<StrapiEntity[]> {
  const pageSize = 100;
  let page = 1;
  const all: StrapiEntity[] = [];

  while (true) {
    const response = await strapiFetch<StrapiListResponse>('/articles', {
      ...listParams,
      filters: { ...authorFilter, ...extraFilters },
      pagination: { page, pageSize },
      status: publicationStatus,
    });
    all.push(...response.data);
    const pageCount = response.meta?.pagination?.pageCount ?? 1;
    if (page >= pageCount) break;
    page += 1;
  }

  return all;
}

async function getStrapiArticleTotal(
  authorFilter: Record<string, unknown>,
  publicationStatus: 'published' | 'draft',
  extraFilters?: Record<string, unknown>
): Promise<number> {
  const response = await strapiFetch<StrapiListResponse>('/articles', {
    filters: { ...authorFilter, ...extraFilters },
    pagination: { page: 1, pageSize: 1 },
    status: publicationStatus,
  });
  return response.meta?.pagination?.total ?? 0;
}

async function fetchArticleDocumentIds(
  authorFilter: Record<string, unknown>,
  publicationStatus: 'published' | 'draft',
  extraFilters?: Record<string, unknown>
): Promise<Set<string>> {
  const pageSize = 250;
  let page = 1;
  const ids = new Set<string>();

  while (true) {
    const response = await strapiFetch<StrapiListResponse>('/articles', {
      filters: { ...authorFilter, ...extraFilters },
      fields: ['documentId'],
      pagination: { page, pageSize },
      status: publicationStatus,
    });
    for (const item of response.data) {
      if (item.documentId) ids.add(item.documentId);
    }
    const pageCount = response.meta?.pagination?.pageCount ?? 1;
    if (page >= pageCount) break;
    page += 1;
  }

  return ids;
}

async function fetchPublishedDocumentIds(
  authorFilter: Record<string, unknown>
): Promise<Set<string>> {
  return fetchArticleDocumentIds(authorFilter, 'published');
}

async function countDraftOnlyArticles(
  authorFilter: Record<string, unknown>,
  publishedIds: Set<string>
): Promise<number> {
  const draftIds = await fetchArticleDocumentIds(authorFilter, 'draft', {
    status: { $eq: 'draft' },
  });
  let count = 0;
  for (const id of draftIds) {
    if (!publishedIds.has(id)) count += 1;
  }
  return count;
}

async function collectDraftOnlyArticles(
  authorFilter: Record<string, unknown>,
  listParams: Record<string, unknown>,
  publishedIds: Set<string>,
  skip: number,
  take: number
): Promise<RedactionArticle[]> {
  const results: RedactionArticle[] = [];
  let strapiPage = 1;
  const fetchSize = Math.max(take + skip, 24);
  let skipped = 0;
  const maxPages = 40;

  while (results.length < take && strapiPage <= maxPages) {
    const response = await strapiFetch<StrapiListResponse>('/articles', {
      ...listParams,
      filters: { ...authorFilter, status: { $eq: 'draft' } },
      pagination: { page: strapiPage, pageSize: fetchSize },
      status: 'draft',
    });

    if (!response.data.length) break;

    for (const entity of response.data) {
      if (publishedIds.has(entity.documentId)) continue;
      const article = mapArticle(entity);
      if (article.status !== 'draft' || isLiveRedactionArticle(article)) continue;
      if (skipped < skip) {
        skipped += 1;
        continue;
      }
      results.push(article);
      if (results.length >= take) break;
    }

    const pageCount = response.meta?.pagination?.pageCount ?? 1;
    if (strapiPage >= pageCount) break;
    strapiPage += 1;
  }

  return results;
}

async function fetchPaginatedLivePublished(
  authorFilter: Record<string, unknown>,
  listParams: Record<string, unknown>,
  page: number,
  pageSize: number
): Promise<RedactionArticle[]> {
  const needSkip = (page - 1) * pageSize;
  let strapiPage = 1;
  let skipped = 0;
  const collected: RedactionArticle[] = [];
  const fetchSize = Math.max(pageSize, 24);
  const maxPages = Math.max(page + 4, 12);

  while (strapiPage <= maxPages && (skipped < needSkip || collected.length < pageSize)) {
    const response = await strapiFetch<StrapiListResponse>('/articles', {
      ...listParams,
      filters: authorFilter,
      pagination: { page: strapiPage, pageSize: fetchSize },
      status: 'published',
    });

    for (const entity of response.data) {
      const article = mapArticle(entity);
      if (!isLiveRedactionArticle(article)) continue;
      if (skipped < needSkip) {
        skipped += 1;
        continue;
      }
      collected.push(article);
      if (collected.length >= pageSize) break;
    }

    if (collected.length >= pageSize) break;
    const pageCount = response.meta?.pagination?.pageCount ?? 1;
    if (strapiPage >= pageCount) break;
    strapiPage += 1;
  }

  return collected;
}

async function fetchPublishedEngagementTotals(
  authorFilter: Record<string, unknown>,
  publishedCount?: number
): Promise<{ totalViews: number; breakingCount: number }> {
  const totalPublished = publishedCount ?? (await getStrapiArticleTotal(authorFilter, 'published'));
  const pageSize = 100;
  const maxPages = totalPublished > 500 ? 5 : Math.ceil(totalPublished / pageSize) || 1;
  let page = 1;
  let totalViews = 0;

  const breakingCountPromise = getStrapiArticleTotal(authorFilter, 'published', {
    isBreaking: { $eq: true },
  });

  while (page <= maxPages) {
    const response = await strapiFetch<StrapiListResponse>('/articles', {
      filters: authorFilter,
      fields: ['viewCount', 'publishedAt'],
      pagination: { page, pageSize },
      status: 'published',
    });

    for (const entity of response.data) {
      const article = mapArticle(entity);
      if (!isLiveRedactionArticle(article)) continue;
      totalViews += article.viewCount ?? 0;
    }

    const pageCount = response.meta?.pagination?.pageCount ?? 1;
    if (page >= pageCount) break;
    page += 1;
  }

  return { totalViews, breakingCount: await breakingCountPromise };
}

async function listEditorArticlesPage(
  authorFilter: Record<string, unknown>,
  listParams: Record<string, unknown>,
  status: 'draft' | 'published' | 'scheduled' | 'all',
  page: number,
  pageSize: number
): Promise<ListEditorArticlesResult> {
  const start = (page - 1) * pageSize;

  if (status === 'published') {
    const articles = await fetchPaginatedLivePublished(
      authorFilter,
      listParams,
      page,
      pageSize
    );
    const total = await getStrapiArticleTotal(authorFilter, 'published');
    return {
      articles,
      pagination: {
        page,
        pageSize,
        total,
        pageCount: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  if (status === 'scheduled') {
    const response = await strapiFetch<StrapiListResponse>('/articles', {
      ...listParams,
      filters: { ...authorFilter, status: { $eq: 'scheduled' } },
      pagination: { page, pageSize },
      status: 'draft',
    });
    const articles = response.data
      .map(mapArticle)
      .filter((article) => article.status === 'scheduled');
    const total = await getStrapiArticleTotal(authorFilter, 'draft', {
      status: { $eq: 'scheduled' },
    });
    return {
      articles,
      pagination: {
        page,
        pageSize,
        total,
        pageCount: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  if (status === 'draft') {
    const publishedIds = await fetchPublishedDocumentIds(authorFilter);
    const articles = await collectDraftOnlyArticles(
      authorFilter,
      listParams,
      publishedIds,
      start,
      pageSize
    );
    const total = await countDraftOnlyArticles(authorFilter, publishedIds);
    return {
      articles,
      pagination: {
        page,
        pageSize,
        total,
        pageCount: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  const publishedIds = await fetchPublishedDocumentIds(authorFilter);
  const windowSize = page * pageSize;
  const [publishedArticles, draftArticles] = await Promise.all([
    fetchPaginatedLivePublished(authorFilter, listParams, 1, windowSize),
    collectDraftOnlyArticles(authorFilter, listParams, publishedIds, 0, windowSize),
  ]);
  const merged = sortArticlesByUpdated([...publishedArticles, ...draftArticles]);
  const [publishedTotal, draftTotal] = await Promise.all([
    getStrapiArticleTotal(authorFilter, 'published'),
    countDraftOnlyArticles(authorFilter, publishedIds),
  ]);
  const total = publishedTotal + draftTotal;

  return {
    articles: merged.slice(start, start + pageSize),
    pagination: {
      page,
      pageSize,
      total,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

function filterArticlesByStatus(
  articles: RedactionArticle[],
  status: 'draft' | 'published' | 'scheduled' | 'all'
): RedactionArticle[] {
  if (status === 'published') {
    return articles.filter(isLiveRedactionArticle);
  }
  if (status === 'scheduled') {
    return articles.filter((article) => article.status === 'scheduled');
  }
  if (status === 'draft') {
    return articles.filter(
      (article) => article.status === 'draft' && !isLiveRedactionArticle(article)
    );
  }
  return articles;
}

function sortArticlesByUpdated(articles: RedactionArticle[]): RedactionArticle[] {
  return articles.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

async function mergeEditorArticles(
  authorFilter: Record<string, unknown>,
  listParams: Record<string, unknown>,
  status: 'draft' | 'published' | 'scheduled' | 'all'
): Promise<RedactionArticle[]> {
  const sortByUpdated = (articles: RedactionArticle[]) => sortArticlesByUpdated(articles);

  if (status === 'published') {
    const published = await fetchAllArticleEntities(listParams, authorFilter, 'published');
    return sortByUpdated(published.map(mapArticle).filter(isLiveRedactionArticle));
  }

  if (status === 'scheduled') {
    const drafts = await fetchAllArticleEntities(
      listParams,
      authorFilter,
      'draft',
      { status: { $eq: 'scheduled' } }
    );
    return sortByUpdated(
      drafts.map(mapArticle).filter((article) => article.status === 'scheduled')
    );
  }

  if (status === 'draft') {
    const publishedIds = await fetchPublishedDocumentIds(authorFilter);
    const drafts = await fetchAllArticleEntities(
      listParams,
      authorFilter,
      'draft',
      { status: { $eq: 'draft' } }
    );
    return sortByUpdated(
      drafts
        .filter((item) => !publishedIds.has(item.documentId))
        .map(mapArticle)
        .filter((article) => article.status === 'draft' && !isLiveRedactionArticle(article))
    );
  }

  const publishedDocIds = await fetchPublishedDocumentIds(authorFilter);
  const [published, drafts] = await Promise.all([
    fetchAllArticleEntities(listParams, authorFilter, 'published'),
    fetchAllArticleEntities(listParams, authorFilter, 'draft'),
  ]);
  const merged = new Map<string, RedactionArticle>();

  for (const item of drafts) {
    if (!publishedDocIds.has(item.documentId)) {
      merged.set(item.documentId, mapArticle(item));
    }
  }
  for (const item of published) {
    merged.set(item.documentId, mapArticle(item));
  }

  return sortByUpdated([...merged.values()]);
}

export async function listEditorArticles(
  user: RedactionUser,
  status: 'draft' | 'published' | 'scheduled' | 'all' = 'all',
  options?: ListEditorArticlesOptions
): Promise<ListEditorArticlesResult> {
  const page = Math.max(1, options?.page ?? 1);
  const pageSize = Math.min(50, Math.max(6, options?.pageSize ?? 20));
  const sort: ArticleListSort = options?.sort ?? 'updatedAt:desc';
  const omitContent = Boolean(options?.omitContent);
  const authorFilter = await buildListAuthorFilter(user, options?.authorDocumentId);
  const listFilter = mergeArticleListFilters(
    authorFilter,
    options?.search,
    options?.categoryDocumentId,
    options?.importedOnly
  );

  const populate = {
    category: true,
    featuredImage: true,
    author: true,
    tags: true,
    ...(omitContent
      ? {}
      : {
          secondaryCategories: true,
        }),
  };

  const listFields = [
    'title',
    'slug',
    'excerpt',
    'content',
    'status',
    'isBreaking',
    'isFeatured',
    'isImported',
    'sourceName',
    'sourceUrl',
    'viewCount',
    'readingTime',
    'seoTitle',
    'seoDescription',
    'canonicalUrl',
    'seoMeta',
    'publishedAt',
    'wpPublishedAt',
    'scheduledAt',
    'updatedAt',
  ];

  const listParams = {
    populate,
    sort: strapiSortForList(sort),
    ...(omitContent ? { fields: listFields } : {}),
  };

  const useFullMerge =
    Boolean(options?.categoryDocumentId) ||
    Boolean(options?.importedOnly) ||
    sort.startsWith('seo:') ||
    sort.startsWith('category:') ||
    sort.startsWith('author:') ||
    (status === 'all' && sort !== 'updatedAt:desc') ||
    options?.paginate === false;

  if (options?.paginate === false || useFullMerge) {
    const merged = await mergeEditorArticles(listFilter, listParams, status ?? 'all');
    const filtered = filterArticlesByStatus(merged, status ?? 'all');
    const scored = withSeoScores(filtered, omitContent);
    const sorted = sortEditorArticles(scored, sort);
    const total = sorted.length;
    if (options?.paginate === false) {
      return {
        articles: sorted,
        pagination: { page: 1, pageSize: total, total, pageCount: 1 },
      };
    }
    const start = (page - 1) * pageSize;
    return {
      articles: sorted.slice(start, start + pageSize),
      pagination: {
        page,
        pageSize,
        total,
        pageCount: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  const pageResult = await listEditorArticlesPage(
    listFilter,
    listParams,
    status ?? 'all',
    page,
    pageSize
  );

  return {
    ...pageResult,
    articles: withSeoScores(pageResult.articles, omitContent),
  };
}

async function fetchEditorArticleVersion(
  documentId: string,
  publicationStatus: 'draft' | 'published'
): Promise<StrapiEntity | null> {
  try {
    const response = await strapiFetch<{ data: StrapiEntity }>(`/articles/${documentId}`, {
      populate: {
        category: true,
        secondaryCategories: true,
        tags: true,
        featuredImage: true,
        author: true,
      },
      status: publicationStatus,
    });
    return response.data ?? null;
  } catch {
    return null;
  }
}

/**
 * Charge l’article pour l’éditeur : contenu draft en priorité (autosave / brouillon),
 * tout en conservant publishedAt de la version live si elle existe encore.
 */
export async function getEditorArticle(
  user: RedactionUser,
  documentId: string
): Promise<RedactionArticle | null> {
  const author = await resolveAuthorForUser(user);

  const [draftEntity, publishedEntity] = await Promise.all([
    fetchEditorArticleVersion(documentId, 'draft'),
    fetchEditorArticleVersion(documentId, 'published'),
  ]);

  const entity = draftEntity ?? publishedEntity;
  if (!entity) return null;

  const articleAuthor = entity.author as StrapiEntity | undefined;
  if (
    !isRedactionSuperAdmin(user) &&
    articleAuthor?.documentId !== author.documentId
  ) {
    throw new RedactionAuthError('Accès refusé à cet article');
  }

  const article = mapArticle(entity);

  // Version draft sans publishedAt alors qu’une version live existe encore
  if (!article.publishedAt && publishedEntity) {
    const live = mapArticle(publishedEntity);
    return {
      ...article,
      publishedAt: live.publishedAt,
      wpPublishedAt: article.wpPublishedAt ?? live.wpPublishedAt,
      // Conservé pour détecter « encore en ligne » ; le contenu affiché reste le draft.
      status: article.status === 'scheduled' ? 'scheduled' : 'published',
    };
  }

  return article;
}

async function unpublishArticleDocument(
  documentId: string,
  meta?: { slug?: string | null; categorySlug?: string | null }
): Promise<boolean> {
  let unpublished = false;

  // 1) Endpoint CMS dédié (évite le WAF LiteSpeed sur « unpublish »).
  try {
    const force = await strapiFetch<{
      data?: { stillLive?: boolean; deletedPublished?: number; documentUnpublished?: boolean };
    }>(`/articles/${documentId}/retire-public`, undefined, { method: 'PUT' });
    if (force?.data && force.data.stillLive !== true) {
      unpublished = true;
    }
  } catch (err) {
    console.error('[unpublish] retire-public indisponible', err);
  }

  if (!unpublished) {
    try {
      const force = await strapiFetch<{
        data?: { stillLive?: boolean };
      }>(`/articles/${documentId}/to-draft`, undefined, { method: 'POST' });
      if (force?.data && force.data.stillLive !== true) {
        unpublished = true;
      }
    } catch (err) {
      console.error('[unpublish] to-draft indisponible', err);
    }
  }

  // Vérification finale : plus aucune version avec publishedAt.
  const stillPublished = await fetchEditorArticleVersion(documentId, 'published');
  const stillLive = Boolean(stillPublished?.publishedAt);
  if (stillLive) {
    console.error(
      '[unpublish] version published encore présente après tentatives',
      documentId
    );
  } else {
    unpublished = true;
  }

  await triggerSiteArticleRevalidation({
    slug: meta?.slug,
    categorySlug: meta?.categorySlug,
  });

  return unpublished && !stillLive;
}

const TAG_STOP_WORDS = new Set([
  'le', 'la', 'les', 'de', 'du', 'des', 'et', 'en', 'un', 'une', 'pour', 'dans', 'sur', 'par',
  'au', 'aux', 'ce', 'cette', 'son', 'sa', 'ses', 'leur', 'leurs', 'qui', 'que', 'est', 'sont',
  'avec', 'entre', 'plus', 'moins', 'pas', 'se', 'il', 'elle', 'ils', 'elles', 'the', 'and',
  'une', 'ont', 'été', 'ete', 'être', 'etre', 'aux', 'ces', 'cette', 'comme', 'mais', 'ou',
]);

function extractTagCandidates(title: string, excerpt?: string): string[] {
  const text = `${title} ${excerpt ?? ''}`;
  const seen = new Set<string>();
  const candidates: string[] = [];

  for (const match of text.matchAll(/\b[A-Z]{2,}\b/g)) {
    const name = match[0];
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push(name);
    }
  }

  for (const word of text.replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/)) {
    const cleaned = word.trim();
    if (cleaned.length < 3) continue;
    const key = cleaned.toLowerCase();
    if (TAG_STOP_WORDS.has(key) || seen.has(key)) continue;
    seen.add(key);
    candidates.push(cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase());
    if (candidates.length >= 6) break;
  }

  return candidates.slice(0, 5);
}

async function findOrCreateTag(name: string): Promise<string | null> {
  const slug = slugify(name);
  if (!slug) return null;

  const existing = await strapiFetch<{ data: StrapiEntity[] }>('/tags', {
    filters: { slug: { $eq: slug } },
    pagination: { pageSize: 1 },
  });
  if (existing.data[0]) return existing.data[0].documentId;

  try {
    const created = await strapiFetch<{ data: StrapiEntity }>('/tags', undefined, {
      method: 'POST',
      body: JSON.stringify({ data: { name, slug } }),
    });
    return created.data.documentId;
  } catch {
    return null;
  }
}

async function syncArticleTags(options: {
  title: string;
  excerpt?: string;
  tagNames?: string[];
}): Promise<string[]> {
  if (options.tagNames) {
    const normalized = options.tagNames.map((name) => name.trim()).filter(Boolean).slice(0, 12);
    const ids = await Promise.all(normalized.map((name) => findOrCreateTag(name)));
    return ids.filter((id): id is string => Boolean(id));
  }

  const candidates = extractTagCandidates(options.title, options.excerpt);
  const ids = await Promise.all(candidates.map((name) => findOrCreateTag(name)));
  return ids.filter((id): id is string => Boolean(id));
}

function normalizeEditorContent(text: string): string {
  const trimmed = text.trim();
  if (
    !trimmed ||
    trimmed === '<p></p>' ||
    trimmed === '<h2></h2>' ||
    trimmed === '<p><br></p>' ||
    trimmed === '<h2><br></h2>'
  ) {
    return '';
  }

  // HTML issu de l'éditeur riche — conserver tel quel
  if (/<[a-z][\s\S]*>/i.test(trimmed)) {
    return trimmed;
  }

  // Texte brut (anciens articles) — les paragraphes sont ajoutés à l'affichage
  return trimmed.replace(/\r\n/g, '\n');
}

/**
 * Force brouillon si l'éditeur envoie l'en-tête X-Redaction-Draft (autosave).
 */
export function applyDraftSaveHeader(
  payload: Partial<ArticleEditorPayload>,
  request: Request
): Partial<ArticleEditorPayload> {
  if (request.headers.get('x-redaction-draft') !== '1') return payload;
  // Autosave : jamais de dépublication.
  return { ...payload, draftOnly: true, publish: false, unpublishIfLive: false };
}

function isFutureSchedule(payload: Partial<ArticleEditorPayload>): boolean {
  const at = payload.scheduledAt?.trim();
  if (!at || payload.publish === true) return false;
  return new Date(at).getTime() > Date.now();
}

export function isExplicitEditorPublish(payload: Partial<ArticleEditorPayload>): boolean {
  return payload.publish === true && payload.draftOnly !== true;
}

/**
 * Normalise les intentions de sauvegarde : autosave et brouillons ne doivent jamais publier.
 * POST sans publication/planification explicite → brouillon uniquement.
 */
export function normalizeEditorSavePayload<T extends Partial<ArticleEditorPayload>>(
  payload: T,
  options?: { defaultToDraft?: boolean; isUpdate?: boolean }
): T {
  if (isExplicitEditorPublish(payload)) {
    return { ...payload, draftOnly: false, publish: true };
  }

  if (isFutureSchedule(payload)) {
    return {
      ...payload,
      draftOnly: false,
      publish: false,
    };
  }

  const isDraftIntent =
    payload.draftOnly === true || (options?.defaultToDraft === true && !isExplicitEditorPublish(payload));

  if (isDraftIntent) {
    return {
      ...payload,
      draftOnly: true,
      publish: false,
      ...(options?.isUpdate ? {} : { scheduledAt: null }),
    };
  }

  return payload;
}

function resolveArticleSaveMode(payload: Partial<ArticleEditorPayload>): {
  strapiStatus: 'draft' | 'published';
  customStatus: RedactionArticle['status'];
  scheduledAt: string | null;
} | null {
  if (payload.draftOnly) {
    return { strapiStatus: 'draft', customStatus: 'draft', scheduledAt: null };
  }

  if (payload.publish === undefined && payload.scheduledAt === undefined) {
    return null;
  }

  const scheduledAt = payload.scheduledAt?.trim() || null;
  const scheduleFuture =
    scheduledAt && payload.publish !== true && new Date(scheduledAt).getTime() > Date.now();

  if (scheduleFuture) {
    return { strapiStatus: 'draft', customStatus: 'scheduled', scheduledAt };
  }

  if (payload.publish) {
    return { strapiStatus: 'published', customStatus: 'published', scheduledAt: null };
  }

  return { strapiStatus: 'draft', customStatus: 'draft', scheduledAt: null };
}

function buildArticleData(
  payload: Partial<ArticleEditorPayload>,
  author: RedactionAuthor,
  slug?: string,
  saveMode?: ReturnType<typeof resolveArticleSaveMode>,
  tagIds?: string[]
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  let resolvedTitle = '';
  let resolvedContent = '';
  let resolvedExcerpt = '';

  if (saveMode) {
    data.status = saveMode.customStatus;
    data.scheduledAt = saveMode.scheduledAt;
  }

  if (slug) data.slug = slug;
  if (payload.title !== undefined) {
    resolvedTitle = payload.title.trim();
    data.title = resolvedTitle;
  }
  if (payload.excerpt !== undefined) {
    resolvedExcerpt = payload.excerpt.trim().slice(0, 500);
    data.excerpt = resolvedExcerpt;
  }
  if (payload.content !== undefined) {
    resolvedContent = normalizeEditorContent(payload.content);
    data.content = resolvedContent;
    data.readingTime = calculateReadingTime(resolvedContent);
  }
  if (payload.categoryDocumentIds !== undefined) {
    const categoryIds = payload.categoryDocumentIds.map((id) => id.trim()).filter(Boolean);
    if (categoryIds[0]) data.category = categoryIds[0];
    data.secondaryCategories = categoryIds.slice(1);
  }
  if (payload.seoTitle !== undefined) {
    const seoTitle = payload.seoTitle.trim();
    if (seoTitle) data.seoTitle = seoTitle.slice(0, 70);
  }
  if (payload.seoDescription !== undefined) {
    const seoDescription = payload.seoDescription.trim();
    if (seoDescription) data.seoDescription = seoDescription.slice(0, 160);
  }
  if (payload.canonicalUrl !== undefined) {
    data.canonicalUrl = payload.canonicalUrl.trim() || null;
  }
  if (payload.seoMeta !== undefined) {
    data.seoMeta = trimArticleSeoMeta(normalizeArticleSeoMeta(payload.seoMeta));
  }
  if (payload.featuredImageId !== undefined) data.featuredImage = payload.featuredImageId;
  if (payload.isBreaking !== undefined) data.isBreaking = payload.isBreaking;
  if (author.documentId) data.author = author.documentId;
  if (tagIds !== undefined) data.tags = tagIds;

  if (!data.seoTitle && (resolvedTitle || resolvedContent)) {
    data.seoTitle = generateSeoTitle(resolvedTitle, resolvedContent);
  }
  if (!data.seoDescription) {
    if (resolvedContent) {
      data.seoDescription = generateSeoDescription(resolvedContent);
    } else if (resolvedExcerpt) {
      data.seoDescription = resolvedExcerpt.slice(0, 160);
    }
  }

  return data;
}

export async function listRedactionAuthors(user: RedactionUser): Promise<RedactionAuthor[]> {
  if (!canAssignArticleAuthor(user)) {
    throw new RedactionAuthError('Accès réservé aux super administrateurs');
  }

  const response = await strapiFetch<{ data: StrapiEntity[] }>('/authors', {
    sort: ['name:asc'],
    populate: { avatar: true },
    pagination: { pageSize: 100 },
  });

  return response.data.map(mapAuthorEntity);
}

async function resolveAuthorByDocumentId(documentId: string): Promise<RedactionAuthor | null> {
  try {
    const response = await strapiFetch<{ data: StrapiEntity }>(`/authors/${documentId}`, {
      populate: { avatar: true },
    });
    const entity = response.data;
    if (!entity?.documentId) return null;
    return mapAuthorEntity(entity);
  } catch {
    return null;
  }
}

async function resolveAuthorForArticleSave(
  user: RedactionUser,
  payload: Partial<ArticleEditorPayload>,
  saveMode: ReturnType<typeof resolveArticleSaveMode> | null
): Promise<RedactionAuthor> {
  const ownAuthor = await resolveAuthorForUser(user);
  const publishing =
    saveMode?.strapiStatus === 'published' || saveMode?.customStatus === 'scheduled';
  const requestedAuthorId = payload.authorDocumentId?.trim();

  if (!publishing || !requestedAuthorId || requestedAuthorId === ownAuthor.documentId) {
    return ownAuthor;
  }

  if (!canAssignArticleAuthor(user)) {
    return ownAuthor;
  }

  const targetAuthor = await resolveAuthorByDocumentId(requestedAuthorId);
  if (!targetAuthor) {
    throw new RedactionAuthError('Rédacteur introuvable');
  }

  return targetAuthor;
}

export async function deleteEditorArticle(
  user: RedactionUser,
  documentId: string
): Promise<void> {
  const article = await getEditorArticle(user, documentId);
  if (!article) throw new RedactionAuthError('Article introuvable');
  if (!canDeleteArticle(user, article)) {
    throw new RedactionAuthError('Seuls les brouillons peuvent être supprimés');
  }

  await strapiFetch(`/articles/${documentId}`, undefined, { method: 'DELETE' });
}

export async function createEditorArticle(
  user: RedactionUser,
  payload: ArticleEditorPayload
): Promise<RedactionArticle> {
  const normalized = normalizeEditorSavePayload(payload, { defaultToDraft: true });
  const slug = generateArticleSlug(normalized.title);
  const saveMode = normalized.draftOnly
    ? { strapiStatus: 'draft' as const, customStatus: 'draft' as const, scheduledAt: null }
    : resolveArticleSaveMode(normalized) ?? {
        strapiStatus: 'draft' as const,
        customStatus: 'draft' as const,
        scheduledAt: null,
      };
  const author = await resolveAuthorForArticleSave(user, normalized, saveMode);
  const tagIds =
    saveMode.strapiStatus === 'published'
      ? await syncArticleTags({
          title: normalized.title,
          excerpt: normalized.excerpt,
          tagNames: normalized.tagNames,
        })
      : undefined;
  const endpoint =
    saveMode.strapiStatus === 'published' ? '/articles?status=published' : '/articles';

  const data = buildArticleData(normalized, author, slug, saveMode, tagIds);
  // Première publication : figer la date de classement (évite qu’une re-édition remonte l’article).
  if (saveMode.strapiStatus === 'published') {
    const now = new Date().toISOString();
    data.publishedAt = now;
    data.wpPublishedAt = now;
  }

  const response = await strapiFetch<{ data: StrapiEntity }>(endpoint, undefined, {
    method: 'POST',
    body: JSON.stringify({ data }),
  });

  return mapArticle(response.data);
}

function stablePublicationDates(existing: RedactionArticle): {
  publishedAt?: string;
  wpPublishedAt?: string;
} {
  const stable =
    existing.wpPublishedAt?.trim() ||
    existing.publishedAt?.trim() ||
    undefined;
  if (!stable) return {};
  return {
    publishedAt: stable,
    wpPublishedAt: existing.wpPublishedAt?.trim() || stable,
  };
}

export async function updateEditorArticle(
  user: RedactionUser,
  documentId: string,
  payload: Partial<ArticleEditorPayload>
): Promise<RedactionArticle> {
  const normalized = normalizeEditorSavePayload(payload, { isUpdate: true });
  const existing = await getEditorArticle(user, documentId);
  if (!existing) throw new RedactionAuthError('Article introuvable');

  const isDraftOnly = Boolean(normalized.draftOnly);
  const wasLive = isLiveRedactionArticle(existing);

  // « Enregistrer brouillon » sur un article en ligne → retirer du site public (best-effort).
  let didUnpublish = false;
  if (isDraftOnly && wasLive && normalized.unpublishIfLive === true) {
    const dates = stablePublicationDates(existing);
    if (dates.wpPublishedAt && !existing.wpPublishedAt) {
      try {
        await strapiFetch(`/articles/${documentId}?status=published`, undefined, {
          method: 'PUT',
          body: JSON.stringify({ data: { wpPublishedAt: dates.wpPublishedAt } }),
        });
      } catch {
        // Best-effort : la date stable sera quand même renvoyée à la republication
      }
    }
    try {
      didUnpublish = await unpublishArticleDocument(documentId, {
        slug: existing.slug,
        categorySlug: existing.category?.slug,
      });
    } catch (err) {
      // Ne jamais bloquer l’enregistrement du brouillon à cause de la dépublication.
      console.error('[updateEditorArticle] unpublish non bloquant', err);
      didUnpublish = false;
    }
  }

  const saveMode = isDraftOnly
    ? {
        strapiStatus: 'draft' as const,
        customStatus: 'draft' as const,
        scheduledAt: null,
      }
    : resolveArticleSaveMode(normalized);
  const author = await resolveAuthorForArticleSave(user, normalized, saveMode);
  // Ne jamais écrire sur la version published sauf publication explicite.
  const statusParam: 'draft' | 'published' = isDraftOnly
    ? 'draft'
    : saveMode?.strapiStatus === 'published'
      ? 'published'
      : 'draft';

  const title = normalized.title?.trim() || existing.title;
  const excerpt = normalized.excerpt?.trim() || existing.excerpt;
  const slug = isDraftOnly ? undefined : resolveArticleSlug(existing, title);

  const publishing = saveMode?.strapiStatus === 'published';
  const tagIds = publishing
    ? await syncArticleTags({
        title,
        excerpt,
        tagNames: normalized.tagNames ?? existing.tagNames,
      })
    : undefined;

  const data = buildArticleData(normalized, author, slug, saveMode, tagIds);

  // Première publication : figer publishedAt + wpPublishedAt (tri public = dates).
  // Republication / édition : conserver la date d’origine (ne pas remonter l’article).
  if (publishing) {
    const dates = stablePublicationDates(existing);
    if (dates.publishedAt) {
      data.publishedAt = dates.publishedAt;
      data.wpPublishedAt = dates.wpPublishedAt;
    } else {
      const now = new Date().toISOString();
      data.publishedAt = now;
      data.wpPublishedAt = now;
    }
  }

  const response = await strapiFetch<{ data: StrapiEntity }>(
    `/articles/${documentId}?status=${statusParam}`,
    undefined,
    {
      method: 'PUT',
      body: JSON.stringify({ data }),
    }
  );

  if (!response?.data) {
    // Repli : relire le draft après écriture.
    const fallback = await fetchEditorArticleVersion(documentId, 'draft');
    if (!fallback) {
      throw new Error('Sauvegarde brouillon : réponse Strapi vide');
    }
    const savedFallback = mapArticle(fallback);
    if (isDraftOnly && wasLive && normalized.unpublishIfLive === true) {
      return {
        ...savedFallback,
        publishedAt: didUnpublish ? undefined : savedFallback.publishedAt,
        status: savedFallback.status === 'scheduled' ? 'scheduled' : 'draft',
      };
    }
    return savedFallback;
  }

  const saved = mapArticle(response.data);

  // Après unpublish + PUT draft, renvoyer un article clairement hors ligne.
  if (isDraftOnly && wasLive && normalized.unpublishIfLive === true) {
    return {
      ...saved,
      publishedAt: didUnpublish ? undefined : saved.publishedAt,
      status: saved.status === 'scheduled' ? 'scheduled' : 'draft',
    };
  }

  return saved;
}

export async function publishDueScheduledArticles(): Promise<{
  published: number;
  documentIds: string[];
}> {
  const now = new Date().toISOString();
  const response = await strapiFetch<{ data: StrapiEntity[] }>('/articles', {
    filters: {
      status: { $eq: 'scheduled' },
      scheduledAt: { $lte: now },
    },
    populate: { category: true },
    pagination: { pageSize: 50 },
    status: 'draft',
  });

  const documentIds: string[] = [];

  for (const article of response.data) {
    const title = (article.title as string | undefined)?.trim() ?? '';
    const existingSlug = (article.slug as string | undefined)?.trim() ?? '';
    const publishData: Record<string, unknown> = {
      status: 'published',
      scheduledAt: null,
    };
    if (title && (isGenericSlug(existingSlug) || existingSlug === slugify(PLACEHOLDER_TITLE))) {
      publishData.slug = generateArticleSlug(title);
    }

    await strapiFetch(`/articles/${article.documentId}?status=published`, undefined, {
      method: 'PUT',
      body: JSON.stringify({
        data: {
          ...publishData,
          // Première mise en ligne planifiée : dater maintenant. Sinon conserver l’existant.
          ...(() => {
            const wp = article.wpPublishedAt as string | undefined;
            const pub = article.publishedAt as string | undefined;
            const stable = (typeof wp === 'string' && wp) || (typeof pub === 'string' && pub) || null;
            if (stable) {
              return { publishedAt: stable, wpPublishedAt: wp || stable };
            }
            const nowIso = new Date().toISOString();
            return { publishedAt: nowIso, wpPublishedAt: nowIso };
          })(),
        },
      }),
    });
    documentIds.push(article.documentId);
  }

  return { published: documentIds.length, documentIds };
}

export function computeEditorStats(articles: RedactionArticle[]): RedactionStats {
  const published = articles.filter((a) => isLiveRedactionArticle(a));
  const drafts = articles.filter(
    (a) => a.status === 'draft' && !isLiveRedactionArticle(a)
  );
  const scheduled = articles.filter((a) => a.status === 'scheduled');
  return {
    totalArticles: published.length + drafts.length + scheduled.length,
    publishedCount: published.length,
    draftCount: drafts.length,
    scheduledCount: scheduled.length,
    totalViews: articles.reduce((sum, a) => sum + (a.viewCount ?? 0), 0),
    breakingCount: articles.filter((a) => a.isBreaking && isLiveRedactionArticle(a)).length,
    pushSubscriberCount: 0,
  };
}

export async function getEditorStats(user: RedactionUser): Promise<RedactionStats> {
  const scopeKey = isRedactionSuperAdmin(user)
    ? `super-${user.id}`
    : `author-${(await resolveAuthorForUser(user)).documentId}`;

  return unstable_cache(() => computeEditorStatsFromStrapi(user), ['editor-stats', scopeKey], {
    revalidate: STATS_REVALIDATE_SEC,
    tags: ['redaction-stats'],
  })();
}

async function countReaderPushSubscriptions(): Promise<number> {
  try {
    const response = await strapiFetch<{
      meta?: { pagination?: { total?: number } };
    }>('/reader-push-subscriptions', {
      pagination: { page: 1, pageSize: 1 },
    });
    return response.meta?.pagination?.total ?? 0;
  } catch (err) {
    console.error('[stats] reader-push-subscriptions', err);
    return 0;
  }
}

async function computeEditorStatsFromStrapi(user: RedactionUser): Promise<RedactionStats> {
  const authorFilter = await buildListAuthorFilter(user);
  const publishedIdsPromise = fetchPublishedDocumentIds(authorFilter);
  const publishedCountPromise = getStrapiArticleTotal(authorFilter, 'published');

  const [publishedCount, scheduledCount, publishedIds, engagement, pushSubscriberCount] =
    await Promise.all([
      publishedCountPromise,
      getStrapiArticleTotal(authorFilter, 'draft', { status: { $eq: 'scheduled' } }),
      publishedIdsPromise,
      publishedCountPromise.then((count) => fetchPublishedEngagementTotals(authorFilter, count)),
      countReaderPushSubscriptions(),
    ]);

  // Aligné sur la liste « Brouillons » : exclure les drafts qui ont encore une version live.
  const draftCount = await countDraftOnlyArticles(authorFilter, publishedIds);

  return {
    totalArticles: publishedCount + draftCount + scheduledCount,
    publishedCount,
    draftCount,
    scheduledCount,
    totalViews: engagement.totalViews,
    breakingCount: engagement.breakingCount,
    pushSubscriberCount,
  };
}

/** Publie ou dépublie un article (super admin — tous les rédacteurs). */
export async function setEditorArticlePublication(
  user: RedactionUser,
  documentId: string,
  publish: boolean
): Promise<RedactionArticle> {
  if (!isRedactionSuperAdmin(user)) {
    throw new RedactionAuthError('Accès réservé aux super administrateurs');
  }

  const existing = await getEditorArticle(user, documentId);
  if (!existing) throw new RedactionAuthError('Article introuvable');

  if (publish) {
    if (isLiveRedactionArticle(existing)) return existing;
    if (!existing.category?.documentId) {
      throw new RedactionAuthError('Rubrique requise pour publier');
    }
    const title = existing.title?.trim();
    const excerpt = existing.excerpt?.trim();
    const plainContent = existing.content?.replace(/<[^>]+>/g, '').trim();
    if (!title || !excerpt || !plainContent) {
      throw new RedactionAuthError('Titre, chapô et contenu requis pour publier');
    }

    return updateEditorArticle(user, documentId, {
      title: existing.title,
      excerpt: existing.excerpt,
      content: existing.content,
      categoryDocumentIds: [
        existing.category.documentId,
        ...(existing.secondaryCategories?.map((c) => c.documentId) ?? []),
      ],
      tagNames: existing.tagNames,
      publish: true,
      draftOnly: false,
    });
  }

  if (!isLiveRedactionArticle(existing)) return existing;

  try {
    await unpublishArticleDocument(documentId, {
      slug: existing.slug,
      categorySlug: existing.category?.slug,
    });
  } catch (err) {
    console.error('[setEditorArticlePublication] unpublish', err);
    throw new RedactionAuthError(
      err instanceof Error ? err.message : 'Dépublication impossible'
    );
  }

  const refreshed = await getEditorArticle(user, documentId);
  if (!refreshed) throw new RedactionAuthError('Article introuvable après dépublication');
  return {
    ...refreshed,
    publishedAt: undefined,
    status: refreshed.status === 'scheduled' ? 'scheduled' : 'draft',
  };
}

export async function listEditorCategories(): Promise<RedactionCategory[]> {
  const response = await strapiFetch<{ data: StrapiEntity[] }>('/categories', {
    sort: ['name:asc'],
    pagination: { pageSize: 50 },
  });

  return response.data.map((c) => ({
    documentId: c.documentId,
    name: c.name as string,
    slug: c.slug as string,
    color: c.color as string | undefined,
  }));
}

export async function uploadEditorImage(
  user: RedactionUser,
  file: File
): Promise<{ id: number; url: string; name?: string; alternativeText?: string }> {
  await resolveAuthorForUser(user);

  if (!STRAPI_TOKEN) {
    throw new Error('STRAPI_API_TOKEN manquant');
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const hash = computeMediaContentHash(buffer);
  const existing = await findEditorMediaByHash(hash);
  if (existing) {
    throw new DuplicateMediaError(existing);
  }

  const mime = file.type && file.type !== 'application/octet-stream' ? file.type : 'image/jpeg';
  const ext = mime.includes('png')
    ? 'png'
    : mime.includes('gif')
      ? 'gif'
      : mime.includes('svg')
        ? 'svg'
        : mime.includes('webp')
          ? 'webp'
          : 'jpg';
  const filename = (file.name || `image.${ext}`).replace(/[^\w.\-]+/g, '-');
  const safeName = /\.[a-z0-9]+$/i.test(filename) ? filename : `image.${ext}`;

  const form = new FormData();
  form.append('files', new File([buffer], safeName, { type: mime }));

  const res = await fetch(`${getStrapiUrl()}/api/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${STRAPI_TOKEN}` },
    body: form,
    cache: 'no-store',
  });

  const text = await res.text();
  if (!res.ok) {
    let detail = text.replace(/\s+/g, ' ').trim().slice(0, 200);
    try {
      const json = JSON.parse(text) as { error?: { message?: string }; message?: string };
      detail = json.error?.message ?? json.message ?? detail;
    } catch {
      // corps HTML ou texte brut
    }
    throw new Error(
      /not a valid image/i.test(detail)
        ? 'Cette image n’est pas lisible par le CMS. Enregistrez-la en JPEG ou PNG et réessayez.'
        : detail
          ? `Upload Strapi échoué : ${detail}`
          : `Upload échoué (${res.status})`
    );
  }

  let data: { id: number; url: string }[];
  try {
    data = JSON.parse(text) as { id: number; url: string }[];
  } catch {
    throw new Error('Réponse Strapi invalide après upload');
  }
  const media = data[0];
  if (!media?.id) throw new Error('Upload sans identifiant');

  return {
    id: media.id,
    url: media.url,
    name: (media as { name?: string }).name,
    alternativeText: (media as { alternativeText?: string }).alternativeText,
  };
}

/** Upload générique (ex. polices TTF) — sans optimisation image. */
export async function uploadEditorFile(
  user: RedactionUser,
  file: File
): Promise<{ id: number; url: string; name?: string; mime?: string }> {
  await resolveAuthorForUser(user);

  if (!STRAPI_TOKEN) {
    throw new Error('STRAPI_API_TOKEN manquant');
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const form = new FormData();
  form.append(
    'files',
    new Blob([buffer], { type: file.type || 'application/octet-stream' }),
    file.name
  );

  const res = await fetch(`${getStrapiUrl()}/api/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${STRAPI_TOKEN}` },
    body: form,
    cache: 'no-store',
  });

  const text = await res.text();
  if (!res.ok) {
    let detail = text.replace(/\s+/g, ' ').trim().slice(0, 200);
    try {
      const json = JSON.parse(text) as { error?: { message?: string }; message?: string };
      detail = json.error?.message ?? json.message ?? detail;
    } catch {
      // corps HTML ou texte brut
    }
    throw new Error(detail ? `Upload Strapi échoué : ${detail}` : `Upload échoué (${res.status})`);
  }

  let data: { id: number; url: string; mime?: string; name?: string }[];
  try {
    data = JSON.parse(text) as { id: number; url: string; mime?: string; name?: string }[];
  } catch {
    throw new Error('Réponse Strapi invalide après upload');
  }
  const media = data[0];
  if (!media?.id) throw new Error('Upload sans identifiant');

  return {
    id: media.id,
    url: media.url,
    name: media.name,
    mime: media.mime,
  };
}

function mapUploadFile(raw: Record<string, unknown>): RedactionMediaItem {
  const formats = raw.formats as
    | {
        thumbnail?: { url?: string };
        small?: { url?: string };
        medium?: { url?: string };
      }
    | undefined;
  const url = raw.url as string;
  const previewUrl =
    formats?.thumbnail?.url ?? formats?.small?.url ?? formats?.medium?.url ?? url;

  return {
    id: raw.id as number,
    url,
    previewUrl,
    name: (raw.name as string) ?? '',
    alternativeText: raw.alternativeText as string | null | undefined,
    caption: raw.caption as string | null | undefined,
    mime: (raw.mime as string) ?? '',
    hash: raw.hash as string | undefined,
    createdAt: raw.createdAt as string | undefined,
  };
}

type UploadFilesListPayload =
  | Record<string, unknown>[]
  | {
      data?: Record<string, unknown>[];
      results?: Record<string, unknown>[];
      meta?: {
        pagination?: {
          page?: number;
          pageSize?: number;
          pageCount?: number;
          total?: number;
        };
      };
      pagination?: { total?: number; pageCount?: number };
    };

/** Strapi peut renvoyer toute la médiathèque en tableau plat si la pagination est ignorée. */
function parseUploadFilesList(
  payload: UploadFilesListPayload,
  page: number,
  pageSize: number
): { rows: Record<string, unknown>[]; total: number; pageCount: number } {
  if (Array.isArray(payload)) {
    const total = payload.length;
    const start = (page - 1) * pageSize;
    return {
      rows: payload.slice(start, start + pageSize),
      total,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  const rows = payload.data ?? payload.results ?? [];
  const pagination = payload.meta?.pagination ?? payload.pagination;
  const pageCount =
    pagination?.pageCount ??
    (rows.length < pageSize ? page : page + 1);
  const total = pagination?.total ?? rows.length;

  return { rows, total, pageCount };
}

async function fetchUploadFilesPage(query: string): Promise<Response> {
  const base = getStrapiUrl();
  const headers = apiTokenHeaders();

  const paginated = await fetch(`${base}/api/upload/files/page?${query}`, {
    headers,
    next: { revalidate: 0 },
  });

  if (paginated.ok) {
    return paginated;
  }

  if (paginated.status === 404) {
    return fetch(`${base}/api/upload/files?${query}`, {
      headers,
      next: { revalidate: 0 },
    });
  }

  return paginated;
}

export async function findEditorMediaByHash(hash: string): Promise<RedactionMediaItem | null> {
  const query = qs.stringify(
    {
      filters: {
        $and: [{ mime: { $startsWith: 'image' } }, { hash: { $eq: hash } }],
      },
      sort: ['createdAt:desc'],
      pagination: { pageSize: 1 },
    },
    { encodeValuesOnly: true }
  );

  const res = await fetch(`${getStrapiUrl()}/api/upload/files?${query}`, {
    headers: apiTokenHeaders(),
    cache: 'no-store',
  });

  if (!res.ok) return null;

  const data = (await res.json()) as
    | Record<string, unknown>[]
    | { results?: Record<string, unknown>[] };

  const row = Array.isArray(data) ? data[0] : data.results?.[0];
  return row ? mapUploadFile(row) : null;
}

export async function deleteEditorMedia(id: number): Promise<void> {
  if (!STRAPI_TOKEN) {
    throw new Error('STRAPI_API_TOKEN manquant');
  }

  const res = await fetch(`${getStrapiUrl()}/api/upload/files/${id}`, {
    method: 'DELETE',
    headers: apiTokenHeaders(),
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Suppression impossible (${res.status}): ${text.slice(0, 120)}`);
  }
}

export async function listEditorMedia(options?: {
  page?: number;
  pageSize?: number;
  search?: string;
  withCount?: boolean;
}): Promise<{ items: RedactionMediaItem[]; total: number; pageCount: number }> {
  const page = options?.page ?? 1;
  const pageSize = options?.pageSize ?? 12;
  const withCount = options?.withCount ?? page === 1;
  const search = options?.search?.trim();

  const filters: Record<string, unknown> = search
    ? {
        $and: [
          { mime: { $startsWith: 'image' } },
          {
            $or: [
              { name: { $containsi: search } },
              { alternativeText: { $containsi: search } },
              { caption: { $containsi: search } },
            ],
          },
        ],
      }
    : { mime: { $startsWith: 'image' } };

  const query = qs.stringify(
    {
      filters,
      sort: ['createdAt:desc'],
      pagination: { page, pageSize, withCount },
      fields: ['name', 'url', 'formats', 'hash', 'mime', 'alternativeText', 'caption', 'createdAt'],
    },
    { encodeValuesOnly: true }
  );

  const res = await fetchUploadFilesPage(query);

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Médiathèque indisponible (${res.status}): ${text.slice(0, 120)}`);
  }

  const payload = (await res.json()) as UploadFilesListPayload;
  const { rows, total, pageCount } = parseUploadFilesList(payload, page, pageSize);

  return {
    items: rows.map((item) => mapUploadFile(item)),
    total,
    pageCount,
  };
}

export async function updateEditorMedia(
  id: number,
  payload: { alternativeText?: string; caption?: string }
): Promise<RedactionMediaItem> {
  if (!STRAPI_TOKEN) {
    throw new Error('STRAPI_API_TOKEN manquant');
  }

  const form = new FormData();
  form.append('fileInfo', JSON.stringify(payload));

  const res = await fetch(`${getStrapiUrl()}/api/upload?id=${id}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${STRAPI_TOKEN}` },
    body: form,
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Mise à jour média échouée (${res.status})`);
  }

  const data = (await res.json()) as Record<string, unknown>[] | Record<string, unknown>;
  const file = Array.isArray(data) ? data[0] : data;
  if (!file?.id) throw new Error('Réponse média invalide');
  return mapUploadFile(file);
}

async function loginUsersPermissionsUser(
  identifier: string,
  password: string
): Promise<{ jwt: string; user: RedactionUser } | null> {
  const res = await fetch(`${getStrapiUrl()}/api/auth/local`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: identifier.trim(), password }),
    cache: 'no-store',
  });

  const data = (await res.json()) as {
    jwt?: string;
    user?: { id: number; email: string; username: string };
  };

  if (!res.ok || !data.jwt || !data.user?.email) return null;

  const user = await resolveRedactionUserAfterAuth(data.user, data.jwt);

  return {
    jwt: data.jwt,
    user,
  };
}

async function loginAdminUser(
  email: string,
  password: string
): Promise<{ jwt: string; user: RedactionUser }> {
  const res = await fetch(`${getStrapiUrl()}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.toLowerCase(), password }),
    cache: 'no-store',
  });

  const data = (await res.json()) as {
    data?: { token?: string };
    error?: { message?: string };
  };

  if (!res.ok || !data.data?.token) {
    throw new RedactionAuthError('Identifiants incorrects');
  }

  const user = await verifyAdminUser(data.data.token);
  if (!user) {
    throw new RedactionAuthError('Identifiants incorrects');
  }

  return { jwt: data.data.token, user };
}

export async function loginRedactionUser(
  identifier: string,
  password: string
): Promise<{ jwt: string; user: RedactionUser }> {
  const trimmed = identifier.trim();
  if (!trimmed || !password) {
    throw new RedactionAuthError('Identifiants requis');
  }

  const fromUsers = await loginUsersPermissionsUser(trimmed, password);
  if (fromUsers) return fromUsers;

  const email = trimmed.toLowerCase();
  if (EMAIL_PATTERN.test(email)) {
    return loginAdminUser(email, password);
  }

  throw new RedactionAuthError('Identifiants incorrects');
}

/**
 * Émet une session Strapi Users & Permissions pour un compte RH déjà vérifié par OTP WhatsApp.
 */
export async function loginRedactionUserByAccount(
  accountId: number,
  email: string
): Promise<{ jwt: string; user: RedactionUser }> {
  const secret =
    process.env.REVALIDATION_SECRET?.trim() || process.env.PUSH_SECRET?.trim() || '';
  if (!secret) {
    throw new RedactionAuthError('Service de connexion WhatsApp non configuré');
  }

  const res = await fetch(`${getStrapiUrl()}/auth/redaction-whatsapp-jwt`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-revalidation-secret': secret,
    },
    body: JSON.stringify({ accountId, email: email.trim().toLowerCase() }),
    cache: 'no-store',
  });

  const data = (await res.json().catch(() => ({}))) as {
    jwt?: string;
    user?: { id: number; email?: string; username?: string };
    error?: string;
  };

  if (!res.ok || !data.jwt || !data.user?.email) {
    throw new RedactionAuthError(
      data.error === 'Account unavailable'
        ? 'Compte utilisateur introuvable ou bloqué dans le CMS'
        : 'Impossible d’ouvrir la session après validation WhatsApp'
    );
  }

  const resolvedUser = await resolveRedactionUserAfterAuth(
    {
      id: data.user.id,
      email: data.user.email,
      username: data.user.username || data.user.email.split('@')[0] || 'user',
    },
    data.jwt
  );

  return { jwt: data.jwt, user: resolvedUser };
}

function isGoogleEmailAllowed(email: string): boolean {
  const domains = (process.env.REDACTION_GOOGLE_ALLOWED_DOMAINS || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  if (domains.length === 0) {
    // Sécurité : en prod, exiger une allowlist de domaines.
    return process.env.NODE_ENV !== 'production';
  }

  const domain = email.split('@')[1]?.toLowerCase();
  return Boolean(domain && domains.includes(domain));
}

/**
 * Échange le access_token renvoyé par `/api/connect/google` contre un JWT rédaction.
 */
export async function loginRedactionUserWithGoogleAccessToken(
  accessToken: string
): Promise<{ jwt: string; user: RedactionUser }> {
  const token = accessToken.trim();
  if (!token) {
    throw new RedactionAuthError('Jeton Google manquant');
  }

  const res = await fetch(
    `${getStrapiUrl()}/api/auth/google/callback?access_token=${encodeURIComponent(token)}`,
    { cache: 'no-store', redirect: 'manual' }
  );

  if (res.status >= 300 && res.status < 400) {
    throw new RedactionAuthError(
      'Le CMS a redirigé au lieu de renvoyer un JWT — vérifiez redirect-google-auth (ne pas intercepter /api/auth/google/callback)'
    );
  }

  let data: {
    jwt?: string;
    user?: { id: number; email?: string; username?: string };
    error?: { message?: string };
  };
  try {
    data = (await res.json()) as typeof data;
  } catch {
    throw new RedactionAuthError('Réponse CMS invalide lors de la connexion Google');
  }

  if (!res.ok || !data.jwt || !data.user?.email) {
    throw new RedactionAuthError(
      data.error?.message || 'Connexion Google refusée ou compte inconnu'
    );
  }

  const email = data.user.email.toLowerCase();
  if (!isGoogleEmailAllowed(email)) {
    throw new RedactionAuthError(
      'Ce compte Google n’est pas autorisé pour l’espace rédaction'
    );
  }

  const user = await resolveRedactionUserAfterAuth(
    {
      id: data.user.id,
      email,
      username: data.user.username || email.split('@')[0] || 'user',
    },
    data.jwt
  );

  return { jwt: data.jwt, user };
}

function mapComment(entity: StrapiEntity): RedactionComment {
  const article = entity.article as StrapiEntity | null | undefined;
  const category = article?.category as StrapiEntity | null | undefined;

  return {
    documentId: entity.documentId,
    content: entity.content as string,
    authorName: entity.authorName as string,
    authorEmail: entity.authorEmail as string,
    status: entity.status as RedactionComment['status'],
    createdAt: entity.createdAt as string,
    article: article
      ? {
          documentId: article.documentId,
          title: article.title as string,
          slug: article.slug as string,
          category: category ? { slug: category.slug as string } : undefined,
        }
      : undefined,
  };
}

export async function listEditorComments(
  status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending'
): Promise<RedactionComment[]> {
  const filters: Record<string, unknown> = {};
  if (status !== 'all') {
    filters.status = { $eq: status };
  }

  const response = await strapiFetch<{ data: StrapiEntity[] }>('/comments', {
    filters,
    populate: { article: { populate: { category: true } } },
    sort: ['createdAt:desc'],
    pagination: { pageSize: 100 },
  });

  return response.data.map(mapComment);
}

export async function countPendingComments(): Promise<number> {
  return unstable_cache(
    async () => {
      const response = await strapiFetch<{ meta: { pagination: { total: number } } }>('/comments', {
        filters: { status: { $eq: 'pending' } },
        pagination: { pageSize: 1 },
      });
      return response.meta.pagination.total;
    },
    ['redaction-pending-comments'],
    { revalidate: 30, tags: ['redaction-comments'] }
  )();
}

/** Brouillons importés (agrégation) en attente de validation. */
export async function countImportedDrafts(user: RedactionUser): Promise<number> {
  const authorFilter = await buildListAuthorFilter(user);
  try {
    const response = await strapiFetch<StrapiListResponse>('/articles', {
      filters: {
        ...authorFilter,
        isImported: { $eq: true },
        status: { $eq: 'draft' },
      },
      pagination: { page: 1, pageSize: 1 },
      status: 'draft',
      fields: ['documentId'],
    });
    return response.meta?.pagination?.total ?? 0;
  } catch {
    return 0;
  }
}

export async function moderateEditorComment(
  documentId: string,
  status: 'approved' | 'rejected'
): Promise<RedactionComment> {
  const response = await strapiFetch<{ data: StrapiEntity }>(`/comments/${documentId}`, undefined, {
    method: 'PUT',
    body: JSON.stringify({ data: { status } }),
  });
  return mapComment(response.data);
}

export async function createPublicComment(payload: {
  content: string;
  authorName: string;
  authorEmail: string;
  articleDocumentId: string;
}): Promise<RedactionComment> {
  const response = await strapiFetch<{ data: StrapiEntity }>('/comments', undefined, {
    method: 'POST',
    body: JSON.stringify({
      data: {
        content: payload.content.trim().slice(0, 2000),
        authorName: payload.authorName.trim().slice(0, 100),
        authorEmail: payload.authorEmail.trim().toLowerCase(),
        status: 'pending',
        article: payload.articleDocumentId,
      },
    }),
  });
  return mapComment(response.data);
}

export type { FcmSubscriptionPayload };
