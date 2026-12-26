import { Suspense } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { ArticleHero } from '@/components/articles/article-hero';
import { ArticleViewTracker } from '@/components/articles/article-view-tracker';
import {
  ArticleCommentsAsync,
  ArticleCommentsSkeleton,
  ArticleRelatedAsync,
  ArticleRelatedSkeleton,
  ArticleSidebarAsync,
  ArticleSidebarSkeleton,
} from '@/components/articles/article-page-async';
import {
  ArticleBottomAd,
  ArticleTopAd,
} from '@/components/ads/adsense';
import { ArticleBodyWithAds } from '@/components/articles/article-body-with-ads';
import { ArticleCommentsVisibility } from '@/components/comments/article-comments-visibility';
import { siteConfig, resolveArticleCategorySlug, resolveCategoryMeta, isValidCategorySlug, canonicalizeCategorySlug } from '@/config/site';
import { findMockArticleBySlug } from '@/lib/mock-data';
import {
  generateArticleJsonLd,
  generateArticleMetadata,
  generateBreadcrumbJsonLd,
} from '@/lib/seo';
import { getArticleBySlug, getRelatedArticles } from '@/lib/strapi';
import { getSiteSettings } from '@/lib/site-settings.server';
import { formatArticleContent, cn } from '@/lib/utils';
import { GoogleSwgBasicScripts } from '@/components/google/swg-basic-scripts';
import { MobileArticleBottomBar } from '@/components/layout/mobile-article-bottom-bar';
import { pickRelatedArticles } from '@/lib/pick-related-articles';

interface PageProps {
  params: Promise<{ category: string; slug: string }>;
}

async function loadArticle(slug: string) {
  try {
    return await getArticleBySlug(slug);
  } catch {
    return findMockArticleBySlug(slug);
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug, category } = await params;
  const article = await loadArticle(slug);
  if (!article) {
    // Ne pas appeler notFound() ici : sous Next 16 ça peut forcer HTTP 200.
    // Le 404 réel est déclenché dans la page (comme pour les rubriques invalides).
    return {
      title: { absolute: 'Page non trouvée' },
      robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
    };
  }
  return generateArticleMetadata(article, category);
}

export const revalidate = 300;

/** Sans generateStaticParams, Next 16 rend chaque article à la requête (no-store) : trop lent pour les aperçus WhatsApp/Facebook. */
export async function generateStaticParams() {
  return [];
}

export default async function ArticlePage({ params }: PageProps) {
  const { category, slug } = await params;

  const article = await loadArticle(slug);

  if (!article) notFound();

  const siteSettings = await getSiteSettings();

  const articleCategorySlug = article.category?.slug
    ? canonicalizeCategorySlug(article.category.slug)
    : undefined;
  const urlCategorySlug = canonicalizeCategorySlug(category);

  if (articleCategorySlug && articleCategorySlug !== urlCategorySlug) {
    // Rubrique canonique différente de l’URL (ancien permalien ou lien incorrect)
    permanentRedirect(`/${articleCategorySlug}/${slug}`);
  }

  if (!articleCategorySlug && !isValidCategorySlug(urlCategorySlug)) {
    notFound();
  }

  const categorySlug = resolveArticleCategorySlug(article, urlCategorySlug);
  const cat = resolveCategoryMeta(categorySlug, {
    name: article.category?.name,
    color: article.category?.color,
  });

  const tagSlugs = article.tags?.map((tag) => tag.slug) ?? [];
  let relatedPool: Awaited<ReturnType<typeof getRelatedArticles>> = [];
  try {
    relatedPool = await getRelatedArticles(slug, categorySlug, 10, tagSlugs, article.title);
  } catch {
    relatedPool = [];
  }
  const readAlsoArticles = siteSettings.chrome.articleUi.inArticleReadAlso
    ? pickRelatedArticles(relatedPool, slug, 3)
    : [];
  const showReadAlsoThumbnail = siteSettings.chrome.articleUi.readAlsoThumbnail;

  const articleUrl = `${siteConfig.url}/${categorySlug}/${slug}`;
  const articleJsonLd = generateArticleJsonLd(article, category);
  const breadcrumbJsonLd = generateBreadcrumbJsonLd([
    { name: 'Accueil', url: siteConfig.url },
    { name: cat.name, url: `${siteConfig.url}/${categorySlug}` },
    { name: article.title, url: articleUrl },
  ]);

  return (
    <>
      <GoogleSwgBasicScripts />
      <ArticleViewTracker
        documentId={article.documentId}
        slug={article.slug}
        categorySlug={categorySlug}
        title={article.title}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <article
        className={cn(
          'container mx-auto px-4 py-6',
          !showReadAlsoThumbnail && 'read-also-hide-thumbs'
        )}
      >
        <div className="mb-3 sm:mb-4">
          <Breadcrumbs
            items={[
              { name: cat.name, href: `/${cat.slug}` },
              { name: article.title },
            ]}
          />
        </div>
        <div className="grid items-start gap-8 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">
            <ArticleHero
              article={article}
              categoryName={cat.name}
              categoryColor={cat.color}
              categorySlug={categorySlug}
              articleUrl={articleUrl}
              showViewCounts={siteSettings.showArticleViewCounts}
              showLikeButton={siteSettings.chrome.articleUi.likeButton}
              showLikeCount={siteSettings.chrome.articleUi.likeCount}
              showReadingTime={siteSettings.chrome.articleUi.readingTime}
            />

            <ArticleTopAd />

            <ArticleBodyWithAds
              html={formatArticleContent(article.content)}
              readAlsoArticles={readAlsoArticles}
              showReadAlsoThumbnail={showReadAlsoThumbnail}
            />

            <ArticleBottomAd />

            {article.tags && article.tags.length > 0 && (
              <div className="mt-8 flex flex-wrap gap-2 border-t border-border pt-6">
                {article.tags.map((tag) => (
                  <Link
                    key={tag.slug}
                    href={`/tag/${tag.slug}`}
                    className="rounded-full bg-muted px-3 py-1 text-xs font-medium hover:bg-muted/80"
                  >
                    #{tag.name}
                  </Link>
                ))}
              </div>
            )}

            <Suspense fallback={<ArticleRelatedSkeleton />}>
              <ArticleRelatedAsync
                slug={slug}
                categorySlug={categorySlug}
                categoryName={cat.name}
                tagSlugs={tagSlugs}
                title={article.title}
                excludeSlugs={readAlsoArticles.map((article) => article.slug)}
              />
            </Suspense>

            <Suspense fallback={<ArticleCommentsSkeleton />}>
              <ArticleCommentsVisibility>
                <ArticleCommentsAsync documentId={article.documentId} />
              </ArticleCommentsVisibility>
            </Suspense>
          </div>

          <Suspense fallback={<ArticleSidebarSkeleton />}>
            <div className="min-w-0 h-fit w-full lg:self-start">
              <ArticleSidebarAsync
                slug={slug}
                categorySlug={categorySlug}
                categoryName={cat.name}
                categoryColor={cat.color}
                tagSlugs={tagSlugs}
                title={article.title}
              />
            </div>
          </Suspense>
        </div>
      </article>

      <MobileArticleBottomBar
        documentId={article.documentId}
        slug={slug}
        title={article.title}
        url={articleUrl}
        categorySlug={categorySlug}
        initialLikeCount={article.likeCount}
        showLikeButton={siteSettings.chrome.articleUi.likeButton}
        showLikeCount={siteSettings.chrome.articleUi.likeCount}
      />

    </>
  );
}
