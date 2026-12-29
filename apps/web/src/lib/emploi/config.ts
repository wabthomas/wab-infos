const DEFAULT_REDACTION_ORIGIN = 'https://app.wab-infos.com';
const SAFE_SEGMENT = /^[a-zA-Z0-9._%-]+$/;

/**
 * URL de base de l'API Emploi intégrée au module RH (`apps/redaction`).
 */
export function getEmploiApiBaseUrl(): string {
  const explicit = process.env.EMPLOI_API_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');

  const redactionOrigin = (
    process.env.REDACTION_URL?.trim() ||
    process.env.NEXT_PUBLIC_REDACTION_URL?.trim() ||
    DEFAULT_REDACTION_ORIGIN
  ).replace(/\/+$/, '');

  return `${redactionOrigin}/api/redaction/public/emploi`;
}

/** Lien interne Wab-infos pour publier / soumettre une offre d'emploi. */
export function getPublishJobHref(): string {
  return '/contact?sujet=emploi';
}

function isSafeSegment(segment: string): boolean {
  if (!segment || segment.length > 200) return false;
  if (segment === '.' || segment === '..' || segment.includes('..')) return false;
  return SAFE_SEGMENT.test(segment);
}

/**
 * Liste blanche stricte des endpoints publics exposés par le proxy `/api/emploi/*`.
 * Aucune route privée/admin/auth n'est relayée.
 */
export function isAllowedEmploiProxyPath(method: string, segments: string[]): boolean {
  const upperMethod = method.toUpperCase();
  if (!Array.isArray(segments) || segments.length === 0 || segments.length > 4) {
    return false;
  }
  if (!segments.every(isSafeSegment)) {
    return false;
  }

  if (upperMethod === 'GET') {
    if (segments.length === 1 && segments[0] === 'jobs') return true;
    if (segments.length === 2 && segments[0] === 'media') return true;
    if (segments.length === 2 && segments[0] === 'jobs') {
      if (segments[1] === 'saved') return false;
      return true; // categories | salary-index | :slug
    }
    if (segments.length === 3 && segments[0] === 'jobs' && segments[2] === 'similar') {
      return segments[1] !== 'saved';
    }
    if (
      segments.length === 3 &&
      segments[0] === 'job-applications' &&
      segments[1] === 'track'
    ) {
      return true;
    }
    if (
      segments.length === 3 &&
      segments[0] === 'job-alerts' &&
      segments[1] === 'unsubscribe'
    ) {
      return true;
    }
    if (
      segments.length === 3 &&
      segments[0] === 'jobs-seo' &&
      (segments[1] === 'availability' || segments[1] === 'companies')
    ) {
      return true;
    }
    if (
      segments.length === 4 &&
      segments[0] === 'jobs-seo' &&
      segments[1] === 'places'
    ) {
      return true;
    }
    return false;
  }

  if (upperMethod === 'POST') {
    if (
      segments.length === 3 &&
      segments[0] === 'jobs' &&
      (segments[2] === 'view' || segments[2] === 'report' || segments[2] === 'apply')
    ) {
      return segments[1] !== 'saved';
    }
    if (segments.length === 1 && segments[0] === 'job-alerts') return true;
    if (
      segments.length === 2 &&
      segments[0] === 'jobs-ai' &&
      segments[1] === 'salary-estimate'
    ) {
      return true;
    }
    return false;
  }

  return false;
}
