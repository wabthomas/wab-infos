import type { ArticleSeoMeta } from '@wab-infos/shared';

export type { ArticleSeoMeta };

export type RedactionUserRole = 'author' | 'editor' | 'admin';

export interface RedactionUser {
  id: number;
  email: string;
  username: string;
  role: RedactionUserRole;
  /** Nom du rôle Strapi (users-permissions ou admin panel) */
  strapiRoleName?: string;
}

export type AdminStatsRange = 7 | 30 | 90 | 365;

export interface AdminAnalyticsPoint {
  date: string;
  value: number;
}

export interface AdminAnalyticsNamedValue {
  name: string;
  value: number;
}

export interface AdminAnalyticsSummary {
  views: number;
  /** Visiteurs uniques sur la période (suivi interne temps réel) */
  visitors: number;
  /** Vues de pages enregistrées sur la période */
  siteViews?: number;
  articles: number;
  /** Articles publiés dans la période sélectionnée */
  published: number;
  /** Total articles publiés (toutes périodes) */
  publishedTotal: number;
  comments: number;
  subscribers: number;
  pushSubscribers: number;
  pendingComments: number;
  /** En attente de modération — toutes périodes, hors filtre de dates */
}

export interface AdminAnalytics {
  range: { days: AdminStatsRange; from: string; to: string };
  summary: AdminAnalyticsSummary;
  traffic: AdminAnalyticsPoint[];
  trends: {
    views: AdminAnalyticsPoint[];
    articles: AdminAnalyticsPoint[];
    comments: AdminAnalyticsPoint[];
  };
  subscribers: {
    active: number;
    unsubscribed: number;
    growth: AdminAnalyticsPoint[];
    sources: AdminAnalyticsNamedValue[];
  };
  referrers: AdminAnalyticsNamedValue[];
  trafficSources?: Array<{ name: string; views: number; uniques: number }>;
  topPages?: Array<{ path: string; title: string; views: number }>;
  countries: AdminAnalyticsNamedValue[];
  topArticles: {
    documentId: string;
    title: string;
    views: number;
    category?: string;
    publishedAt?: string;
  }[];
  topCategories: AdminAnalyticsNamedValue[];
  comments: {
    pending: number;
    approved: number;
    rejected: number;
    timeline: AdminAnalyticsPoint[];
  };
  dataSources: {
    viewsEstimated: boolean;
    geoEstimated: boolean;
  };
}

export interface RedactionAuthor {
  documentId: string;
  name: string;
  slug: string;
  email?: string;
  bio?: string;
  role?: string;
  twitter?: string;
  avatar?: { id: number; url: string };
}

export interface EditorAuthorProfilePayload {
  name?: string;
  /** Nom d’utilisateur public (@handle) — stocké comme slug auteur */
  username?: string;
  bio?: string | null;
  role?: string | null;
  twitter?: string | null;
  /** null = retirer la photo */
  avatarId?: number | null;
}

export interface RedactionCategory {
  documentId: string;
  name: string;
  slug: string;
  color?: string;
}

export interface RedactionArticle {
  documentId: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  seoTitle?: string;
  seoDescription?: string;
  canonicalUrl?: string;
  seoMeta?: ArticleSeoMeta;
  status: 'draft' | 'published' | 'scheduled' | 'archived';
  isBreaking: boolean;
  isFeatured: boolean;
  viewCount: number;
  readingTime: number;
  /** Score SEO 0–100 (calculé à la volée pour les listes). */
  seoScore?: number;
  /** Article issu de l’agrégation (revue de presse), pas de rédaction maison. */
  isImported?: boolean;
  /** Reformulé / rédigé avec l’assistant IA. */
  aiAssisted?: boolean;
  aiProcessedAt?: string;
  sourceName?: string;
  sourceUrl?: string;
  publishedAt?: string;
  wpPublishedAt?: string;
  scheduledAt?: string;
  updatedAt: string;
  category?: RedactionCategory;
  secondaryCategories?: RedactionCategory[];
  tagNames?: string[];
  featuredImage?: {
    id: number;
    url: string;
    alternativeText?: string;
    caption?: string;
  };
  author?: RedactionAuthor;
}

export interface RedactionStats {
  totalArticles: number;
  publishedCount: number;
  draftCount: number;
  scheduledCount: number;
  totalViews: number;
  breakingCount: number;
  /** Abonnés notifications push (lecteurs, site public). */
  pushSubscriberCount: number;
}

export interface RedactionComment {
  documentId: string;
  content: string;
  authorName: string;
  authorEmail: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  article?: {
    documentId: string;
    title: string;
    slug: string;
    category?: { slug: string };
  };
}

export interface ArticleEditorPayload {
  title: string;
  excerpt: string;
  content: string;
  categoryDocumentIds: string[];
  tagNames?: string[];
  seoTitle?: string;
  seoDescription?: string;
  canonicalUrl?: string;
  seoMeta?: ArticleSeoMeta;
  featuredImageId?: number | null;
  isBreaking?: boolean;
  publish?: boolean;
  scheduledAt?: string | null;
  /** Sauvegarde automatique — ne jamais publier ni planifier */
  draftOnly?: boolean;
  /**
   * Brouillon manuel : dépublie l’article s’il est en ligne.
   * (L’autosave ne doit pas envoyer ce flag — la version publiée reste visible.)
   */
  unpublishIfLive?: boolean;
  /** Publication — attribuer à un autre rédacteur (admin uniquement) */
  authorDocumentId?: string | null;
}

export type ArticleListSort =
  | 'updatedAt:desc'
  | 'updatedAt:asc'
  | 'publishedAt:desc'
  | 'views:desc'
  | 'views:asc'
  | 'seo:desc'
  | 'seo:asc'
  | 'title:asc'
  | 'category:asc'
  | 'author:asc';

export interface ListEditorArticlesOptions {
  omitContent?: boolean;
  page?: number;
  pageSize?: number;
  /** Filtre par rédacteur (super admin uniquement). */
  authorDocumentId?: string;
  /** Filtre par rubrique (documentId Strapi). */
  categoryDocumentId?: string;
  /** Uniquement les articles importés (agrégation). */
  importedOnly?: boolean;
  /** Recherche titre / chapô / slug. */
  search?: string;
  /** Tri liste rédaction. */
  sort?: ArticleListSort;
  /** Si false, retourne tous les articles (stats, export). */
  paginate?: boolean;
}

export interface ListEditorArticlesResult {
  articles: RedactionArticle[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    pageCount: number;
  };
}

export interface FcmSubscriptionPayload {
  fcmToken: string;
}

export interface RedactionMediaItem {
  id: number;
  url: string;
  previewUrl?: string;
  name: string;
  alternativeText?: string | null;
  caption?: string | null;
  width?: number;
  height?: number;
  mime: string;
  hash?: string;
  size?: number;
  createdAt?: string;
}
