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

/** Photo du compte RH (fiche collaborateur si liée, sinon avatar du compte admin). */
export function loadMyRhPhoto(): Promise<string> {
  if (cached && Date.now() - cached.at < TTL) return Promise.resolve(cached.value);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const response = await fetchRedaction('/api/redaction/rh/mon-espace/fiche', { cache: 'no-store' });
      if (response.ok) {
        const photo = ((await response.json()) as { profile?: { photo?: string | null } }).profile?.photo ?? '';
        if (photo) return photo;
      }
    } catch {
      // ignore and fall back to account avatar
    }
    try {
      const profileRes = await fetchRedaction('/api/redaction/rh/mon-espace/profil', { cache: 'no-store' });
      if (profileRes.ok) {
        return ((await profileRes.json()) as { photo?: string | null }).photo ?? '';
      }
    } catch {
      // ignore
    }
    return '';
  })()
    .then((value) => {
      publish(value);
      return value;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/**
 * Signale un changement de photo : avec la nouvelle valeur, tous les affichages (barre basse, menu du haut,
 * page « Vous ») se mettent à jour immédiatement ; sans valeur, la photo est rechargée.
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
