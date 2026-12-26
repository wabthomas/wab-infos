'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { trackPageVisitOnce } from '@/lib/track-client';

export function WebTrafficTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    trackPageVisitOnce(pathname);
  }, [pathname]);

  return null;
}
