'use client';

import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { subscribeArticleViewCount } from '@/lib/track-client';
import { cn } from '@/lib/utils';

function formatViewCount(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace('.0', '')} M vues`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1).replace('.0', '')} k vues`;
  }
  return `${count} vues`;
}

interface ArticleViewCounterProps {
  documentId: string;
  slug: string;
  categorySlug: string;
  initialCount: number;
  className?: string;
  /** Séparateur clair (hero desktop overlay) */
  onDark?: boolean;
}

export function ArticleViewCounter({
  documentId,
  initialCount,
  className,
  onDark = false,
}: ArticleViewCounterProps) {
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    setCount(initialCount);
  }, [initialCount]);

  useEffect(() => {
    if (!documentId || documentId.startsWith('mock-')) return;
    return subscribeArticleViewCount(documentId, (updated) => {
      setCount((current) => (updated > current ? updated : current));
    });
  }, [documentId]);

  if (count <= 0) return null;

  return (
    <>
      <span aria-hidden className={onDark ? 'text-white/40' : 'text-muted-foreground/40'}>
        |
      </span>
      <span className={cn('inline-flex items-center gap-1.5', className)}>
        <Eye className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
        {formatViewCount(count)}
      </span>
    </>
  );
}
