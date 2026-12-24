import { isAuditCategory, type AuditCategory } from './audit-labels';

export const AUDIT_PAGE_SIZE = 20;
export const AUDIT_MAX_PAGE = 100_000;
const MAX_BIGINT = BigInt('9223372036854775807');
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AuditPageQuery = { page: number; snapshot: string | null; offset: number };

export type AuditFilters = {
  q: string | null;
  category: AuditCategory | null;
  actor: string | null;
  collaboratorId: string | null;
  from: string | null;
  to: string | null;
  pageSize: number;
};

/** The initial request fixes a high-water mark so new events do not shift later pages. */
export function parseAuditPage(params: URLSearchParams): AuditPageQuery | null {
  const rawPage = params.get('page') ?? '1';
  if (!/^[1-9]\d*$/.test(rawPage)) return null;
  const page = Number(rawPage);
  if (!Number.isSafeInteger(page) || page > AUDIT_MAX_PAGE) return null;
  const rawSnapshot = params.get('snapshot');
  if (rawSnapshot !== null && (rawSnapshot.length > 19 || !/^(0|[1-9]\d*)$/.test(rawSnapshot) || BigInt(rawSnapshot) > MAX_BIGINT)) return null;
  return { page, snapshot: rawSnapshot, offset: (page - 1) * AUDIT_PAGE_SIZE };
}

export function parseAuditFilters(params: URLSearchParams): AuditFilters | null {
  const rawQ = params.get('q')?.trim() ?? '';
  const q = rawQ.length > 0 ? rawQ.slice(0, 120) : null;

  const rawCategory = params.get('category')?.trim() || null;
  if (rawCategory && !isAuditCategory(rawCategory)) return null;

  const rawActor = params.get('actor')?.trim() ?? '';
  const actor = rawActor.length > 0 ? rawActor.slice(0, 320) : null;

  const rawCollaborator = params.get('collaboratorId')?.trim() || null;
  if (rawCollaborator && !UUID_RE.test(rawCollaborator)) return null;

  const rawFrom = params.get('from')?.trim() || null;
  if (rawFrom && !ISO_DATE_RE.test(rawFrom)) return null;

  const rawTo = params.get('to')?.trim() || null;
  if (rawTo && !ISO_DATE_RE.test(rawTo)) return null;

  const rawSize = params.get('pageSize');
  let pageSize = AUDIT_PAGE_SIZE;
  if (rawSize !== null) {
    if (!/^[1-9]\d*$/.test(rawSize)) return null;
    const parsedSize = Number(rawSize);
    if (!Number.isSafeInteger(parsedSize) || parsedSize < 10 || parsedSize > 100) return null;
    pageSize = parsedSize;
  }

  return {
    q,
    category: rawCategory as AuditCategory | null,
    actor,
    collaboratorId: rawCollaborator,
    from: rawFrom,
    to: rawTo,
    pageSize,
  };
}
