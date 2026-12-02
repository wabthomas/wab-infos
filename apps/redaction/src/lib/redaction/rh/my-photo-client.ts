'use client';

import { useEffect, useState } from 'react';
import { fetchRedaction } from '@/lib/redaction/public-path';

let cached: { value: string; at: number } | null = null;
let inflight: Promise<string> | null = null;
const TTL = 60_000;

/** Photo de la fiche RH liée au compte (data URL) ; chaîne vide si aucune fiche ou aucune photo. */
export function loadMyRhPhoto(): Promise<string> {
  if (cached && Date.now() - cached.at < TTL) return Promise.resolve(cached.value);
  if (inflight) return inflight;
  inflight = fetchRedaction('/api/redaction/rh/mon-espace/fiche', { cache: 'no-store' })
    .then(async (response) => (response.ok ? ((await response.json()) as { profile?: { photo?: string | null } }).profile?.photo ?? '' : ''))
    .catch(() => '')
    .then((value) => { cached = { value, at: Date.now() }; return value; })
    .finally(() => { inflight = null; });
  return inflight;
}

export function invalidateMyRhPhoto() { cached = null; }

export function useMyRhPhoto(enabled = true): string {
  const [photo, setPhoto] = useState(cached?.value ?? '');
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void loadMyRhPhoto().then((value) => { if (active) setPhoto(value); });
    return () => { active = false; };
  }, [enabled]);
  return photo;
}
