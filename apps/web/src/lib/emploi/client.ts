import type {
  ApplyToJobPayload,
  ApplyToJobResult,
  JobAiSalaryEstimate,
  JobAlertPayload,
  JobAlertRecord,
  JobCard,
  JobCategoryInfo,
  JobDetailPayload,
  JobReportPayload,
  JobSearchFilters,
  JobSearchResult,
  ObservedSalaryIndex,
  TrackedApplication,
} from '@/lib/emploi/types';

export class EmploiApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'EmploiApiError';
    this.status = status;
  }
}

export function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const record = payload as Record<string, unknown>;
  const msg = record.message;
  if (typeof msg === 'string' && msg.trim()) return msg.trim();
  if (Array.isArray(msg)) {
    const joined = msg.filter((item): item is string => typeof item === 'string').join(' · ');
    if (joined) return joined;
  }
  const err = record.error;
  if (typeof err === 'string' && err.trim()) return err.trim();
  return fallback;
}

const CLIENT_CACHE_TTL_MS = 60_000;
const CLIENT_CACHE_MAX_ENTRIES = 80;
const clientGetCache = new Map<string, { value: unknown; expiresAt: number }>();
const clientInFlight = new Map<string, Promise<unknown>>();

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  fallbackError = 'Erreur du service emploi.'
): Promise<T> {
  const response = await fetch(`/api/emploi${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body && !(init.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(init.headers ?? {}),
    },
  });

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw new EmploiApiError(
      extractErrorMessage(data, fallbackError),
      response.status
    );
  }
  return data as T;
}

function cachedGetJson<T>(
  path: string,
  fallbackError: string,
  ttlMs = CLIENT_CACHE_TTL_MS
): Promise<T> {
  const now = Date.now();
  const cached = clientGetCache.get(path);
  if (cached && cached.expiresAt > now) {
    return Promise.resolve(cached.value as T);
  }
  if (cached) clientGetCache.delete(path);

  const pending = clientInFlight.get(path);
  if (pending) return pending as Promise<T>;

  const req = requestJson<T>(path, { method: 'GET' }, fallbackError)
    .then((data) => {
      if (clientGetCache.size >= CLIENT_CACHE_MAX_ENTRIES) {
        const oldest = clientGetCache.keys().next().value;
        if (oldest !== undefined) clientGetCache.delete(oldest);
      }
      clientGetCache.set(path, { value: data, expiresAt: Date.now() + ttlMs });
      return data;
    })
    .finally(() => {
      clientInFlight.delete(path);
    });

  clientInFlight.set(path, req);
  return req;
}

export function buildSearchQueryString(filters: JobSearchFilters = {}): string {
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(filters)) {
    if (raw === undefined || raw === null || raw === '') continue;
    if (key === 'remote') {
      params.set('remote', raw ? '1' : '0');
    } else {
      params.set(key, String(raw));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const emploiClient = {
  searchJobs(filters: JobSearchFilters = {}): Promise<JobSearchResult> {
    return cachedGetJson<JobSearchResult>(
      `/jobs${buildSearchQueryString(filters)}`,
      'Impossible de charger les offres.'
    );
  },

  getJobCategories(): Promise<JobCategoryInfo[]> {
    return cachedGetJson<JobCategoryInfo[]>(
      '/jobs/categories',
      'Impossible de charger les catégories.',
      300_000
    );
  },

  getSalaryIndex(params: { countryCode?: string; category?: string } = {}): Promise<ObservedSalaryIndex> {
    const qs = buildSearchQueryString(params as JobSearchFilters);
    return cachedGetJson<ObservedSalaryIndex>(
      `/jobs/salary-index${qs}`,
      "Impossible de charger l'indice des salaires.",
      180_000
    );
  },

  getJob(slug: string): Promise<JobDetailPayload> {
    return cachedGetJson<JobDetailPayload>(
      `/jobs/${encodeURIComponent(slug)}`,
      "Impossible de charger l'offre."
    );
  },

  getSimilarJobs(slug: string): Promise<JobCard[]> {
    return cachedGetJson<JobCard[]>(
      `/jobs/${encodeURIComponent(slug)}/similar`,
      'Impossible de charger les offres similaires.'
    );
  },

  recordJobView(slug: string): Promise<{ counted: boolean }> {
    return requestJson<{ counted: boolean }>(
      `/jobs/${encodeURIComponent(slug)}/view`,
      { method: 'POST', body: JSON.stringify({}) },
      'Erreur comptage vue.'
    );
  },

  reportJob(slug: string, payload: JobReportPayload): Promise<{ received: boolean }> {
    return requestJson<{ received: boolean }>(
      `/jobs/${encodeURIComponent(slug)}/report`,
      { method: 'POST', body: JSON.stringify(payload) },
      'Signalement impossible pour le moment.'
    );
  },

  applyToJob(
    slug: string,
    payload: ApplyToJobPayload,
    file?: File | null
  ): Promise<ApplyToJobResult> {
    const form = new FormData();
    form.append('consent', payload.consent ? 'true' : 'false');
    for (const key of [
      'phone',
      'city',
      'coverLetter',
      'linkedInUrl',
      'portfolioUrl',
      'guestEmail',
      'guestName',
    ] as const) {
      const value = payload[key];
      if (value) form.append(key, value);
    }
    if (payload.answers) {
      form.append('answers', JSON.stringify(payload.answers));
    }
    if (file) {
      form.append('file', file);
    }
    return requestJson<ApplyToJobResult>(
      `/jobs/${encodeURIComponent(slug)}/apply`,
      { method: 'POST', body: form },
      'Candidature non envoyée. Réessayez.'
    );
  },

  trackApplication(token: string): Promise<TrackedApplication> {
    return requestJson<TrackedApplication>(
      `/job-applications/track/${encodeURIComponent(token)}`,
      { method: 'GET' },
      'Lien de suivi invalide ou expiré.'
    );
  },

  createJobAlert(
    payload: JobAlertPayload
  ): Promise<{ alert: JobAlertRecord; unsubscribeToken: string }> {
    return requestJson<{ alert: JobAlertRecord; unsubscribeToken: string }>(
      '/job-alerts',
      { method: 'POST', body: JSON.stringify(payload) },
      "Impossible de créer l'alerte pour le moment."
    );
  },

  estimateSalary(payload: {
    categorySlug?: string;
    title?: string;
    city?: string;
    countryCode?: string;
    period?: string;
    seniority?: string;
    experienceYears?: number;
  }): Promise<JobAiSalaryEstimate> {
    return requestJson<JobAiSalaryEstimate>(
      '/jobs-ai/salary-estimate',
      { method: 'POST', body: JSON.stringify(payload) },
      'Indice indisponible pour le moment.'
    );
  },
};
