'use client';

import { useEffect } from 'react';
import { trackArticleViewOnce } from '@/lib/track-client';

export function ArticleViewTracker({
  documentId,
  slug,
  categorySlug,
  title,
}: {
  documentId: string;
  slug: string;
  categorySlug: string;
  title?: string;
}) {
  useEffect(() => {
    trackArticleViewOnce({ documentId, slug, categorySlug, title });
  }, [documentId, slug, categorySlug, title]);

  return null;
}
