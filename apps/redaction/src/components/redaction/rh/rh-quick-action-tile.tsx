'use client';

import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

export function RhQuickActionTile({
  href,
  label,
  icon: Icon,
  badge,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number | null;
}) {
  const count = typeof badge === 'number' && Number.isFinite(badge) && badge > 0 ? Math.trunc(badge) : 0;
  const formatted = count > 99 ? '99+' : String(count);

  return (
    <Link
      href={href}
      aria-label={count > 0 ? `${label} (${formatted})` : label}
      className="flex flex-col items-center gap-1.5 rounded-xl p-2 text-center transition hover:bg-card"
    >
      <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-card text-primary shadow-sm">
        <Icon className="h-5 w-5" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c41e3a] px-1 text-[10px] font-bold leading-none text-white shadow-sm ring-2 ring-background tabular-nums"
          >
            {formatted}
          </span>
        )}
      </span>
      <span className="text-[11px] font-medium leading-tight text-foreground">
        {label}
        {count > 0 && (
          <span className="ml-0.5 font-bold text-[#c41e3a] dark:text-rose-400 tabular-nums">
            ({formatted})
          </span>
        )}
      </span>
    </Link>
  );
}
