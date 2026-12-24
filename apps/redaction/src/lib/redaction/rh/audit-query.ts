import { buildAuditCategoryCondition, matchingActionsForSearch } from './audit-labels';
import type { AuditFilters } from './audit-pagination';

// Keep the same cutoff for the count and each page. IDs are monotonic and
// provide a deterministic tie-breaker even when timestamps are identical.
export const auditCountSql = `SELECT COUNT(*)::text AS total
  FROM redaction_rh.audit_log a WHERE a.id <= $1::bigint`;

export const auditPageSql = `SELECT a.id::text AS id, a.actor_email AS "actorEmail",
    a.action, a.collaborator_id AS "collaboratorId",
    a.created_at AS "createdAt", c.first_name AS "firstName", c.last_name AS "lastName"
  FROM redaction_rh.audit_log a
  LEFT JOIN redaction_rh.collaborators c ON c.id = a.collaborator_id
  WHERE a.id <= $1::bigint
  ORDER BY a.id DESC
  LIMIT $2 OFFSET $3`;

function buildFilterWhereClause(snapshot: string, filters: AuditFilters): {
  whereSql: string;
  params: unknown[];
} {
  const conditions: string[] = ['a.id <= $1::bigint'];
  const params: unknown[] = [snapshot];

  if (filters.q) {
    const idx = params.length + 1;
    const matchedCodes = matchingActionsForSearch(filters.q);
    const codeCond =
      matchedCodes.length > 0
        ? ` OR LOWER(a.action) = ANY($${idx + 1}::text[])`
        : '';
    conditions.push(`(
      a.action ILIKE $${idx}
      OR a.actor_email ILIKE $${idx}
      OR COALESCE(c.first_name, '') ILIKE $${idx}
      OR COALESCE(c.last_name, '') ILIKE $${idx}
      OR TRIM(COALESCE(c.first_name, '') || ' ' || COALESCE(c.last_name, '')) ILIKE $${idx}
      OR COALESCE(c.team, '') ILIKE $${idx}${codeCond}
    )`);
    params.push(`%${filters.q}%`);
    if (matchedCodes.length > 0) params.push(matchedCodes);
  }

  if (filters.category) {
    const categoryCond = buildAuditCategoryCondition(filters.category, params.length + 1);
    conditions.push(categoryCond.clause);
    params.push(...categoryCond.values);
  }

  if (filters.actor) {
    const idx = params.length + 1;
    conditions.push(`LOWER(a.actor_email) = LOWER($${idx})`);
    params.push(filters.actor);
  }

  if (filters.collaboratorId) {
    const idx = params.length + 1;
    conditions.push(`a.collaborator_id = $${idx}::uuid`);
    params.push(filters.collaboratorId);
  }

  if (filters.from) {
    const idx = params.length + 1;
    conditions.push(`a.created_at >= ($${idx}::date AT TIME ZONE 'Africa/Kinshasa')`);
    params.push(filters.from);
  }

  if (filters.to) {
    const idx = params.length + 1;
    conditions.push(`a.created_at < (($${idx}::date + 1) AT TIME ZONE 'Africa/Kinshasa')`);
    params.push(filters.to);
  }

  return { whereSql: conditions.join(' AND '), params };
}

export function buildAuditFilteredQueries(
  snapshot: string,
  filters: AuditFilters,
  limit: number,
  offset: number,
) {
  const { whereSql, params } = buildFilterWhereClause(snapshot, filters);
  const limitIdx = params.length + 1;
  const offsetIdx = params.length + 2;

  const summarySql = `SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (
        WHERE (a.created_at AT TIME ZONE 'Africa/Kinshasa')::date = (now() AT TIME ZONE 'Africa/Kinshasa')::date
      )::int AS "todayCount",
      COUNT(*) FILTER (
        WHERE a.created_at >= now() - interval '7 days'
      )::int AS "last7DaysCount",
      COUNT(DISTINCT LOWER(a.actor_email))::int AS "uniqueActors"
    FROM redaction_rh.audit_log a
    LEFT JOIN redaction_rh.collaborators c ON c.id = a.collaborator_id
    WHERE ${whereSql}`;

  const rowsSql = `SELECT
      a.id::text AS id,
      a.actor_email AS "actorEmail",
      a.action,
      a.collaborator_id AS "collaboratorId",
      a.created_at AS "createdAt",
      c.first_name AS "firstName",
      c.last_name AS "lastName",
      c.team AS "team",
      c.job_title AS "jobTitle"
    FROM redaction_rh.audit_log a
    LEFT JOIN redaction_rh.collaborators c ON c.id = a.collaborator_id
    WHERE ${whereSql}
    ORDER BY a.id DESC
    LIMIT $${limitIdx} OFFSET $${offsetIdx}`;

  const actorsSql = `SELECT DISTINCT LOWER(a.actor_email) AS email, COUNT(*)::int AS total
    FROM redaction_rh.audit_log a
    WHERE a.id <= $1::bigint
    GROUP BY LOWER(a.actor_email)
    ORDER BY total DESC, email ASC
    LIMIT 60`;

  const collaboratorsSql = `SELECT DISTINCT a.collaborator_id::text AS id,
      COALESCE(NULLIF(TRIM(COALESCE(c.first_name, '') || ' ' || COALESCE(c.last_name, '')), ''), a.collaborator_id::text) AS name
    FROM redaction_rh.audit_log a
    LEFT JOIN redaction_rh.collaborators c ON c.id = a.collaborator_id
    WHERE a.id <= $1::bigint AND a.collaborator_id IS NOT NULL
    ORDER BY name ASC
    LIMIT 150`;

  const actionsSql = `SELECT LOWER(a.action) AS action, COUNT(*)::int AS total
    FROM redaction_rh.audit_log a
    WHERE a.id <= $1::bigint
    GROUP BY LOWER(a.action)`;

  return {
    summarySql,
    summaryParams: params,
    rowsSql,
    rowsParams: [...params, limit, offset],
    actorsSql,
    collaboratorsSql,
    actionsSql,
    snapshotParams: [snapshot],
  };
}
