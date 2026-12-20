import { fetchSiteInternal } from '@/lib/redaction/site-internal-fetch';
import { triggerSiteArticleRevalidation } from '@/lib/redaction/trigger-site-revalidation';

/**
 * Déclenche l'envoi push lecteur via l'API web (fallback si le lifecycle Strapi CMS échoue).
 */
export async function triggerReaderPushOnPublish(slug: string): Promise<void> {
  if (process.env.PUSH_SEND_ON_PUBLISH !== 'true') return;

  const secret = process.env.PUSH_SECRET || process.env.REVALIDATION_SECRET;
  const normalizedSlug = slug.trim();

  if (!secret || !normalizedSlug) return;

  try {
    const response = await fetchSiteInternal('/api/push/publish-article', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-push-secret': secret,
        ...(process.env.REVALIDATION_SECRET
          ? { 'x-revalidation-secret': process.env.REVALIDATION_SECRET }
          : {}),
      },
      body: JSON.stringify({ slug: normalizedSlug }),
      timeoutMs: 12_000,
    });

    if (!response.ok) {
      console.warn('[push/trigger]', response.status, await response.text());
    }
  } catch (error) {
    console.warn('[push/trigger]', error);
  }
}

/**
 * Déclenche l'auto-publication réseaux sociaux (Facebook / X) via l'API web.
 */
export async function triggerSocialPublishOnPublish(slug: string): Promise<void> {
  const secret = process.env.SOCIAL_SECRET || process.env.REVALIDATION_SECRET;
  const normalizedSlug = slug.trim();

  if (!secret || !normalizedSlug) return;

  try {
    const response = await fetchSiteInternal('/api/social/publish-article', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-social-secret': secret,
        ...(process.env.REVALIDATION_SECRET
          ? { 'x-revalidation-secret': process.env.REVALIDATION_SECRET }
          : {}),
      },
      body: JSON.stringify({ slug: normalizedSlug }),
      timeoutMs: 12_000,
    });

    if (!response.ok) {
      console.warn('[social/trigger]', response.status, await response.text());
    }
  } catch (error) {
    console.warn('[social/trigger]', error);
  }
}

/** Relais complet côté rédaction après publication d'un article (revalidation, push, réseaux). */
export async function triggerArticlePublishSideEffects(input: {
  slug?: string | null;
  categorySlug?: string | null;
}): Promise<void> {
  const slug = input.slug?.trim();
  if (!slug) return;

  await Promise.allSettled([
    triggerSiteArticleRevalidation({ slug, categorySlug: input.categorySlug }),
    triggerReaderPushOnPublish(slug),
    triggerSocialPublishOnPublish(slug),
  ]);
}
