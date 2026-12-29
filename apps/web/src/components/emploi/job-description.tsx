'use client';

import {
  decodeHtmlEntities,
  looksLikeHtml,
  richTextContentClassName,
  sanitizeRichHtml,
  valueToEditorHtml,
} from '@/lib/emploi/rich-text';
import { cn } from '@/lib/utils';

export function JobDescription({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const raw = (value ?? '').trim();
  if (!raw) return null;

  const hasEntities = /&(?:nbsp|amp|lt|gt|quot|#\d+|#x[0-9a-f]+);/i.test(raw);
  const structured =
    looksLikeHtml(raw) || (hasEntities && /</.test(raw))
      ? sanitizeRichHtml(raw)
      : valueToEditorHtml(raw);

  if (!structured) {
    return (
      <p
        className={cn(
          'mt-2 max-w-full whitespace-pre-line break-words text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]',
          className
        )}
      >
        {decodeHtmlEntities(raw)}
      </p>
    );
  }

  return (
    <div
      className={cn(
        richTextContentClassName,
        'mt-2 max-w-full overflow-x-auto break-words text-sm leading-relaxed text-foreground [overflow-wrap:anywhere] [&_h2]:border-b [&_h2]:border-border/60 [&_h2]:pb-1 [&_img]:max-w-full [&_li]:leading-relaxed [&_p]:text-[0.9375rem] [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto',
        className
      )}
      dangerouslySetInnerHTML={{ __html: structured }}
    />
  );
}

export function JobBulletList({
  items,
  tone = 'primary',
}: {
  items: string[];
  tone?: 'primary' | 'emerald';
}) {
  if (!items.length) return null;
  const dotClass = tone === 'emerald' ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-primary';

  return (
    <ul className="mt-3 space-y-2 text-sm">
      {items.map((item, idx) => (
        <li key={`${idx}-${item.slice(0, 24)}`} className="flex gap-2.5">
          <span className={cn('mt-2 h-1.5 w-1.5 shrink-0 rounded-full', dotClass)} aria-hidden />
          <span className="min-w-0 flex-1 break-words leading-relaxed [overflow-wrap:anywhere]">
            {item}
          </span>
        </li>
      ))}
    </ul>
  );
}
