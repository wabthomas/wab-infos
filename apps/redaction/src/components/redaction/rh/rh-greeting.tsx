'use client';

import { useEffect, useState } from 'react';
import { greetingText } from '@/lib/redaction/rh/brand';

/**
 * Salutation selon l’heure **de l’appareil** (révision 4, C). Calculée après affichage pour éviter tout
 * décalage serveur / fuseau ; réévaluée chaque minute si l’application reste ouverte.
 */
export function RhGreeting({ firstName, className = '' }: { firstName?: string | null; className?: string }) {
  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setHour(new Date().getHours());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <h1 className={`${className} ${hour === null ? 'invisible' : ''}`} aria-live="off">
      {greetingText(hour ?? 9, firstName)}
    </h1>
  );
}
