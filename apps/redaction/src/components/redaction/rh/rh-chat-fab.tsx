'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { rhScreenInfo } from '@/lib/redaction/rh/rh-screens';
import { RH_GRADIENT_BUTTON } from '@/lib/redaction/rh/brand';

/**
 * Bulle flottante d'accès au Chat RH. Elle s'affiche dès que le compte a un
 * accès au chat — collaborateur lié à une fiche ou super-admin qui bascule sur
 * un gestionnaire RH — et porte le nombre de messages non lus.
 */
export function RhChatFab({ enabled = true, stacked = false }: { enabled?: boolean; stacked?: boolean }) {
  const pathname = usePathname();
  const screen = rhScreenInfo(pathname);
  const raised = screen?.showBar ?? true;
  const [count, setCount] = useState(0);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!enabled) { setAvailable(false); return; }
    let active = true;
    const update = async () => {
      try {
        const response = await fetchRedaction('/api/redaction/rh/mon-espace/chat/non-lus', { cache: 'no-store' });
        if (!active) return;
        if (!response.ok) { setAvailable(false); return; }
        const data = await response.json();
        if (!active) return;
        setAvailable(true);
        setCount(typeof data.count === 'number' ? Math.max(0, data.count) : 0);
      } catch { if (active) setAvailable(false); }
    };
    void update();
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void update(); }, 15_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void update(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; window.clearInterval(interval); document.removeEventListener('visibilitychange', onVisible); };
  }, [enabled]);
  if (!available || screen?.showFab === false) return null;
  // Hors des espaces RH, « Wab Ai » et « Rédiger » occupent déjà le coin bas-droit :
  // la bulle du chat se place au-dessus pour ne jamais les masquer.
  const position = stacked
    ? 'bottom-[calc(14.75rem+env(safe-area-inset-bottom))] right-5 lg:bottom-24 lg:right-6'
    : `${raised ? 'bottom-[calc(6.25rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'} right-4 lg:bottom-6 lg:right-6`;
  const fromRh = pathname === '/rh' || pathname.startsWith('/rh/');
  const targetHref = fromRh ? '/mon-rh/chat?from=rh' : '/mon-rh/chat';
  return <Link href={targetHref} aria-label={count ? `Chat RH, ${count >= 100 ? 'plus de 99' : count} message${count > 1 ? 's' : ''} non lu${count > 1 ? 's' : ''}` : 'Ouvrir le Chat RH'} className={`fixed ${position} z-50 grid h-14 w-14 place-items-center rounded-full ${RH_GRADIENT_BUTTON} text-white shadow-lg shadow-[#c41e3a]/30 ring-2 ring-white/80 dark:ring-white/20 transition-transform active:scale-95`}>
    <MessageCircle className="h-6 w-6" aria-hidden="true" />
    {count > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 grid min-h-6 min-w-6 place-items-center rounded-full border-2 border-background bg-red-600 px-1 text-[10px] font-bold text-white">{count >= 100 ? '99+' : count}</span>}
  </Link>;
}
