'use client';

import { useEffect, useState } from 'react';
import { seasonalWishForDate, smartGreetingText } from '@/lib/redaction/rh/brand';

/**
 * Salutation contextuelle selon la date (vœux pour Noël, Nouvel An, Pâques…) et l’heure locale
 * de l’appareil. Réévaluée chaque minute si l’application reste ouverte.
 */
export function RhGreeting({ firstName, className = '' }: { firstName?: string | null; className?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const update = () => setNow(new Date());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const text = now ? smartGreetingText(now, firstName) : '';
  const isFestive = now ? Boolean(seasonalWishForDate(now)) : false;

  return (
    <h1
      className={`${className} ${now === null ? 'invisible' : ''} ${isFestive ? 'text-primary' : ''}`}
      aria-live="off"
    >
      {text || 'Bonjour'}
    </h1>
  );
}
