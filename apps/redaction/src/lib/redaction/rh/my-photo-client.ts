'use client';

import { useEffect, useState } from 'react';
import { fetchRedaction } from '@/lib/redaction/public-path';

let cached: { value: string; at: number } | null = null;
let inflight: Promise<string> | null = null;
const TTL = 60_000;
const listeners = new Set<(value: string) => void>();

function publish(value: string) {
  cached = { value, at: Date.now() };
  listeners.forEach((listener) => listener(value));
}

/** Photo de la fiche RH liée au compte (data URL) ; chaîne vide si aucune fiche ou aucune photo. */
export function loadMyRhPhoto(): Promise<string> {
  if (cached && Date.now() - cached.at < TTL) return Promise.resolve(cached.value);
  if (inflight) return inflight;
  inflight = fetchRedaction('/api/redaction/rh/mon-espace/fiche', { cache: 'no-store' })
    .then(async (response) => (response.ok ? ((await response.json()) as { profile?: { photo?: string | null } }).profile?.photo ?? '' : ''))
    .catch(() => '')
    .then((value) => { publish(value); return value; })
    .finally(() => { inflight = null; });
  return inflight;
}

/**
 * Signale un changement de photo : avec la nouvelle valeur, tous les affichages (barre basse, menu du haut,
 * page « Vous ») se mettent à jour immédiatement ; sans valeur, la photo est rechargée depuis la fiche.
 */
export function invalidateMyRhPhoto(value?: string) {
  if (typeof value === 'string') { publish(value); return; }
  cached = null;
  if (listeners.size) void loadMyRhPhoto();
}

export function useMyRhPhoto(enabled = true): string {
  const [photo, setPhoto] = useState(cached?.value ?? '');
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const listener = (value: string) => { if (active) setPhoto(value); };
    listeners.add(listener);
    void loadMyRhPhoto().then(listener);
    return () => { active = false; listeners.delete(listener); };
  }, [enabled]);
  return photo;
}
