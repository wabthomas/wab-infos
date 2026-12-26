'use client';

type ViewListener = (viewCount: number) => void;

const listenersByDoc = new Map<string, Set<ViewListener>>();
const trackedPaths = new Set<string>();
const inFlightByDoc = new Map<string, Promise<number | null>>();
const SESSION_COOLDOWN_MS = 5 * 60 * 1000;
const ATTR_STORAGE_KEY = 'wab_acq_attr_v1';

interface AcquisitionMeta {
  referrer: string;
  utmSource: string;
  utmMedium: string;
  query: string;
}

function readAcquisitionMeta(): AcquisitionMeta {
  if (typeof window === 'undefined') {
    return { referrer: '', utmSource: '', utmMedium: '', query: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const utmSource = params.get('utm_source') || '';
  const utmMedium = params.get('utm_medium') || '';
  const hasClickId = params.has('fbclid') || params.has('gclid') || params.has('igshid');
  const query = hasClickId || utmSource ? window.location.search.slice(0, 200) : '';
  const docRef = document.referrer || '';

  let stored: AcquisitionMeta | null = null;
  try {
    const raw = window.sessionStorage.getItem(ATTR_STORAGE_KEY);
    if (raw) stored = JSON.parse(raw) as AcquisitionMeta;
  } catch {
    // ignore storage errors
  }

  let isExternalRef = false;
  if (docRef) {
    try {
      const host = new URL(docRef).hostname.toLowerCase();
      isExternalRef = !host.endsWith('wab-infos.com') && host !== 'localhost' && host !== '127.0.0.1';
    } catch {
      isExternalRef = false;
    }
  }

  if (isExternalRef || utmSource || hasClickId) {
    const fresh: AcquisitionMeta = {
      referrer: isExternalRef ? docRef.slice(0, 320) : '',
      utmSource: utmSource.slice(0, 80),
      utmMedium: utmMedium.slice(0, 80),
      query,
    };
    try {
      window.sessionStorage.setItem(ATTR_STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
    return fresh;
  }

  if (stored) return stored;

  const fallback: AcquisitionMeta = { referrer: '', utmSource: '', utmMedium: '', query: '' };
  try {
    window.sessionStorage.setItem(ATTR_STORAGE_KEY, JSON.stringify(fallback));
  } catch {
    // ignore
  }
  return fallback;
}

export function subscribeArticleViewCount(documentId: string, listener: ViewListener): () => void {
  let set = listenersByDoc.get(documentId);
  if (!set) {
    set = new Set();
    listenersByDoc.set(documentId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) listenersByDoc.delete(documentId);
  };
}

function publishArticleViewCount(documentId: string, viewCount: number) {
  const set = listenersByDoc.get(documentId);
  if (!set) return;
  set.forEach((cb) => cb(viewCount));
}

export function trackArticleViewOnce(params: {
  documentId: string;
  slug: string;
  categorySlug: string;
  title?: string;
}): void {
  if (typeof window === 'undefined') return;
  if (!params.documentId || params.documentId.startsWith('mock-')) return;

  const key = `wab-view:${params.documentId}`;
  try {
    const rawLast = Number(window.sessionStorage.getItem(key) || '0');
    if (rawLast > 0 && Date.now() - rawLast < SESSION_COOLDOWN_MS) return;
  } catch {
    // ignore storage restrictions
  }

  if (inFlightByDoc.has(params.documentId)) return;

  const attr = readAcquisitionMeta();
  const payload = JSON.stringify({
    slug: params.slug,
    category: params.categorySlug,
    path: window.location.pathname,
    title: params.title || document.title || params.slug,
    referrer: attr.referrer,
    utmSource: attr.utmSource,
    utmMedium: attr.utmMedium,
    query: attr.query,
  });

  const promise = fetch(`/api/articles/${params.documentId}/views`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as { viewCount?: number };
      if (typeof data.viewCount === 'number') {
        publishArticleViewCount(params.documentId, data.viewCount);
        try {
          window.sessionStorage.setItem(key, String(Date.now()));
        } catch {
          // ignore
        }
        return data.viewCount;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inFlightByDoc.delete(params.documentId);
    });

  inFlightByDoc.set(params.documentId, promise);
}

const NON_ARTICLE_TWO_SEGMENT_PREFIXES = new Set(['tv', 'tag', 'auteur', 'newsletter']);

export function isArticleRoutePath(pathname: string): boolean {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length !== 2) return false;
  return !NON_ARTICLE_TWO_SEGMENT_PREFIXES.has(parts[0]!);
}

export function trackPageVisitOnce(pathname: string): void {
  if (typeof window === 'undefined' || !pathname) return;
  if (isArticleRoutePath(pathname)) return;
  const dedupeKey = `${pathname}`;
  if (trackedPaths.has(dedupeKey)) return;
  trackedPaths.add(dedupeKey);
  window.setTimeout(() => trackedPaths.delete(dedupeKey), 30_000);

  const attr = readAcquisitionMeta();
  const body = JSON.stringify({
    path: pathname,
    title: document.title || pathname,
    referrer: attr.referrer,
    utmSource: attr.utmSource,
    utmMedium: attr.utmMedium,
    query: attr.query,
  });

  if (typeof navigator.sendBeacon === 'function') {
    const sent = navigator.sendBeacon(
      '/api/traffic',
      new Blob([body], { type: 'application/json' })
    );
    if (sent) return;
  }

  void fetch('/api/traffic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined);
}
