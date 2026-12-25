import { db } from '@/lib/redaction/rh/database';
import { describeAuditAction, type AuditCategory } from './audit-labels';
import type { RhCapabilities } from './permissions';

export interface DashboardDailyMetric {
  date: string;
  label: string;
  pointages: number;
  declarations: number;
  releves: number;
}

export interface DashboardTeamSlice {
  label: string;
  value: number;
}

export interface DashboardMonthlyFinance {
  month: string;
  label: string;
  remunerationsUsd: number;
  retraitsUsd: number;
  remunerationsCdf: number;
  retraitsCdf: number;
}

export interface DashboardRecentActivity {
  id: string;
  label: string;
  code: string;
  category: AuditCategory;
  categoryLabel: string;
  badgeClass: string;
  dotClass: string;
  actorEmail: string;
  collaboratorName: string;
  createdAt: string;
}

export interface DashboardAnalytics {
  dailyActivity: DashboardDailyMetric[];
  teamDistribution: DashboardTeamSlice[];
  monthlyFinance: DashboardMonthlyFinance[];
  recentActivities: DashboardRecentActivity[];
  todayAttendanceCount: number;
}

const SHORT_DAY_FMT = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Kinshasa',
  day: '2-digit',
  month: 'short',
});

const MONTH_FMT = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  month: 'short',
  year: '2-digit',
});

function formatShortDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return SHORT_DAY_FMT.format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0))).replace('.', '');
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return MONTH_FMT.format(new Date(Date.UTC(y, m - 1, 1, 12, 0, 0))).replace('.', '');
}

export async function getRhDashboardAnalytics(
  capabilities: RhCapabilities,
): Promise<DashboardAnalytics> {
  const client = await db().connect();
  try {
    const canAudit = capabilities.hrManage || capabilities.accessManage;
    const canFinance = capabilities.financeRead;

    const [dailyRes, teamsRes, todayAttendanceRes, auditRes, financeRes] = await Promise.all([
      client
        .query<{
          day: string;
          pointages: number;
          declarations: number;
          releves: number;
        }>(`
          WITH days AS (
            SELECT generate_series(
              (now() AT TIME ZONE 'Africa/Kinshasa')::date - 13,
              (now() AT TIME ZONE 'Africa/Kinshasa')::date,
              interval '1 day'
            )::date AS day
          ),
          att AS (
            SELECT work_date AS day, COUNT(*)::int AS total
            FROM redaction_rh.attendance
            WHERE work_date >= (now() AT TIME ZONE 'Africa/Kinshasa')::date - 13
              AND check_in IS NOT NULL
            GROUP BY work_date
          ),
          sub AS (
            SELECT activity_date AS day, COUNT(*)::int AS total
            FROM redaction_rh.activity_submissions
            WHERE activity_date >= (now() AT TIME ZONE 'Africa/Kinshasa')::date - 13
              AND status <> 'cancelled'
            GROUP BY activity_date
          ),
          rel AS (
            SELECT activity_date AS day, COUNT(*)::int AS total
            FROM redaction_rh.daily_activities
            WHERE activity_date >= (now() AT TIME ZONE 'Africa/Kinshasa')::date - 13
            GROUP BY activity_date
          )
          SELECT
            to_char(days.day, 'YYYY-MM-DD') AS day,
            COALESCE(att.total, 0)::int AS pointages,
            COALESCE(sub.total, 0)::int AS declarations,
            COALESCE(rel.total, 0)::int AS releves
          FROM days
          LEFT JOIN att ON att.day = days.day
          LEFT JOIN sub ON sub.day = days.day
          LEFT JOIN rel ON rel.day = days.day
          ORDER BY days.day ASC
        `)
        .catch(() => ({ rows: [] })),

      client
        .query<{ team: string; total: number }>(`
          SELECT COALESCE(NULLIF(TRIM(team), ''), 'Non assigné') AS team, COUNT(*)::int AS total
          FROM redaction_rh.collaborators
          WHERE archived = false
          GROUP BY COALESCE(NULLIF(TRIM(team), ''), 'Non assigné')
          ORDER BY total DESC, team ASC
          LIMIT 7
        `)
        .catch(() => ({ rows: [] })),

      client
        .query<{ total: number }>(`
          SELECT COUNT(*)::int AS total
          FROM redaction_rh.attendance
          WHERE work_date = (now() AT TIME ZONE 'Africa/Kinshasa')::date
            AND check_in IS NOT NULL
        `)
        .catch(() => ({ rows: [{ total: 0 }] })),

      canAudit
        ? client
            .query<{
              id: string;
              action: string;
              actorEmail: string;
              collaboratorName: string | null;
              createdAt: string | Date;
            }>(`
              SELECT
                a.id::text AS id,
                a.action,
                a.actor_email AS "actorEmail",
                NULLIF(TRIM(COALESCE(c.first_name, '') || ' ' || COALESCE(c.last_name, '')), '') AS "collaboratorName",
                a.created_at AS "createdAt"
              FROM redaction_rh.audit_log a
              LEFT JOIN redaction_rh.collaborators c ON c.id = a.collaborator_id
              ORDER BY a.id DESC
              LIMIT 8
            `)
            .catch(() => ({ rows: [] }))
        : Promise.resolve({ rows: [] }),

      canFinance
        ? client
            .query<{
              ym: string;
              remUsdMinor: string;
              retUsdMinor: string;
              remCdfMinor: string;
              retCdfMinor: string;
            }>(`
              WITH months AS (
                SELECT date_trunc('month', (now() AT TIME ZONE 'Africa/Kinshasa')::date) - (n || ' months')::interval AS m
                FROM generate_series(0, 5) AS n
              ),
              rem AS (
                SELECT
                  to_char(COALESCE(validated_at, created_at) AT TIME ZONE 'Africa/Kinshasa', 'YYYY-MM') AS ym,
                  SUM(amount_minor) FILTER (WHERE currency = 'USD')::text AS usd,
                  SUM(amount_minor) FILTER (WHERE currency = 'CDF')::text AS cdf
                FROM redaction_rh.remunerations
                WHERE status = 'validated'
                  AND COALESCE(validated_at, created_at) >= date_trunc('month', now()) - interval '5 months'
                GROUP BY 1
              ),
              ret AS (
                SELECT
                  to_char(COALESCE(payment_date::timestamptz, created_at) AT TIME ZONE 'Africa/Kinshasa', 'YYYY-MM') AS ym,
                  SUM(amount_minor) FILTER (WHERE currency = 'USD')::text AS usd,
                  SUM(amount_minor) FILTER (WHERE currency = 'CDF')::text AS cdf
                FROM redaction_rh.withdrawals
                WHERE status = 'paid'
                  AND COALESCE(payment_date::timestamptz, created_at) >= date_trunc('month', now()) - interval '5 months'
                GROUP BY 1
              )
              SELECT
                to_char(months.m, 'YYYY-MM') AS ym,
                COALESCE(rem.usd, '0') AS "remUsdMinor",
                COALESCE(ret.usd, '0') AS "retUsdMinor",
                COALESCE(rem.cdf, '0') AS "remCdfMinor",
                COALESCE(ret.cdf, '0') AS "retCdfMinor"
              FROM months
              LEFT JOIN rem ON rem.ym = to_char(months.m, 'YYYY-MM')
              LEFT JOIN ret ON ret.ym = to_char(months.m, 'YYYY-MM')
              ORDER BY ym ASC
            `)
            .catch(() => ({ rows: [] }))
        : Promise.resolve({ rows: [] }),
    ]);

    return {
      dailyActivity: dailyRes.rows.map((row: {
        day: string;
        pointages: number;
        declarations: number;
        releves: number;
      }) => ({
        date: row.day,
        label: formatShortDay(row.day),
        pointages: Number(row.pointages),
        declarations: Number(row.declarations),
        releves: Number(row.releves),
      })),
      teamDistribution: teamsRes.rows.map((row: { team: string; total: number }) => ({
        label: row.team,
        value: Number(row.total),
      })),
      todayAttendanceCount: Number(todayAttendanceRes.rows[0]?.total ?? 0),
      recentActivities: auditRes.rows.map((row: {
        id: string;
        action: string;
        actorEmail: string;
        collaboratorName: string | null;
        createdAt: string | Date;
      }) => {
        const meta = describeAuditAction(row.action);
        return {
          id: row.id,
          label: meta.label,
          code: row.action,
          category: meta.category,
          categoryLabel: meta.categoryLabel,
          badgeClass: meta.badgeClass,
          dotClass: meta.dotClass,
          actorEmail: row.actorEmail,
          collaboratorName: row.collaboratorName || 'Système',
          createdAt:
            row.createdAt instanceof Date
              ? row.createdAt.toISOString()
              : String(row.createdAt),
        };
      }),
      monthlyFinance: financeRes.rows.map((row: {
        ym: string;
        remUsdMinor: string;
        retUsdMinor: string;
        remCdfMinor: string;
        retCdfMinor: string;
      }) => ({
        month: row.ym,
        label: formatMonthLabel(row.ym),
        remunerationsUsd: Math.round(Number(row.remUsdMinor) / 100),
        retraitsUsd: Math.round(Number(row.retUsdMinor) / 100),
        remunerationsCdf: Math.round(Number(row.remCdfMinor) / 100),
        retraitsCdf: Math.round(Number(row.retCdfMinor) / 100),
      })),
    };
  } finally {
    client.release();
  }
}

export interface MyDashboardAnalytics {
  dailyActivity: DashboardDailyMetric[];
  prestationBreakdown: DashboardTeamSlice[];
  monthlyFinance: DashboardMonthlyFinance[];
}

export async function getMyRhDashboardAnalytics(
  collaboratorId: string,
  canFinance: boolean,
): Promise<MyDashboardAnalytics> {
  const client = await db().connect();
  try {
    const [dailyRes, statusRes, financeRes] = await Promise.all([
      client
        .query<{
          day: string;
          pointages: number;
          declarations: number;
          releves: number;
        }>(
          `
          WITH days AS (
            SELECT generate_series(
              (now() AT TIME ZONE 'Africa/Kinshasa')::date - 13,
              (now() AT TIME ZONE 'Africa/Kinshasa')::date,
              interval '1 day'
            )::date AS day
          ),
          att AS (
            SELECT work_date AS day, COUNT(*)::int AS total
            FROM redaction_rh.attendance
            WHERE collaborator_id = $1
              AND work_date >= (now() AT TIME ZONE 'Africa/Kinshasa')::date - 13
              AND check_in IS NOT NULL
            GROUP BY work_date
          ),
          sub AS (
            SELECT activity_date AS day, COUNT(*)::int AS total
            FROM redaction_rh.activity_submissions
            WHERE collaborator_id = $1
              AND activity_date >= (now() AT TIME ZONE 'Africa/Kinshasa')::date - 13
              AND status <> 'cancelled'
            GROUP BY activity_date
          ),
          rel AS (
            SELECT activity_date AS day, COUNT(*)::int AS total
            FROM redaction_rh.daily_activities
            WHERE collaborator_id = $1
              AND activity_date >= (now() AT TIME ZONE 'Africa/Kinshasa')::date - 13
            GROUP BY activity_date
          )
          SELECT
            to_char(days.day, 'YYYY-MM-DD') AS day,
            COALESCE(att.total, 0)::int AS pointages,
            COALESCE(sub.total, 0)::int AS declarations,
            COALESCE(rel.total, 0)::int AS releves
          FROM days
          LEFT JOIN att ON att.day = days.day
          LEFT JOIN sub ON sub.day = days.day
          LEFT JOIN rel ON rel.day = days.day
          ORDER BY days.day ASC
          `,
          [collaboratorId],
        )
        .catch(() => ({ rows: [] })),

      client
        .query<{ status: string; total: number }>(
          `
          SELECT status, COUNT(*)::int AS total
          FROM redaction_rh.activity_submissions
          WHERE collaborator_id = $1
            AND status <> 'cancelled'
          GROUP BY status
          ORDER BY total DESC
          `,
          [collaboratorId],
        )
        .catch(() => ({ rows: [] })),

      canFinance
        ? client
            .query<{
              ym: string;
              remUsdMinor: string;
              retUsdMinor: string;
              remCdfMinor: string;
              retCdfMinor: string;
            }>(
              `
              WITH months AS (
                SELECT date_trunc('month', (now() AT TIME ZONE 'Africa/Kinshasa')::date) - (n || ' months')::interval AS m
                FROM generate_series(0, 5) AS n
              ),
              rem AS (
                SELECT
                  to_char(COALESCE(validated_at, created_at) AT TIME ZONE 'Africa/Kinshasa', 'YYYY-MM') AS ym,
                  SUM(amount_minor) FILTER (WHERE currency = 'USD')::text AS usd,
                  SUM(amount_minor) FILTER (WHERE currency = 'CDF')::text AS cdf
                FROM redaction_rh.remunerations
                WHERE collaborator_id = $1
                  AND status = 'validated'
                  AND COALESCE(validated_at, created_at) >= date_trunc('month', now()) - interval '5 months'
                GROUP BY 1
              ),
              ret AS (
                SELECT
                  to_char(COALESCE(payment_date::timestamptz, created_at) AT TIME ZONE 'Africa/Kinshasa', 'YYYY-MM') AS ym,
                  SUM(amount_minor) FILTER (WHERE currency = 'USD')::text AS usd,
                  SUM(amount_minor) FILTER (WHERE currency = 'CDF')::text AS cdf
                FROM redaction_rh.withdrawals
                WHERE collaborator_id = $1
                  AND status = 'paid'
                  AND COALESCE(payment_date::timestamptz, created_at) >= date_trunc('month', now()) - interval '5 months'
                GROUP BY 1
              )
              SELECT
                to_char(months.m, 'YYYY-MM') AS ym,
                COALESCE(rem.usd, '0') AS "remUsdMinor",
                COALESCE(ret.usd, '0') AS "retUsdMinor",
                COALESCE(rem.cdf, '0') AS "remCdfMinor",
                COALESCE(ret.cdf, '0') AS "retCdfMinor"
              FROM months
              LEFT JOIN rem ON rem.ym = to_char(months.m, 'YYYY-MM')
              LEFT JOIN ret ON ret.ym = to_char(months.m, 'YYYY-MM')
              ORDER BY ym ASC
              `,
              [collaboratorId],
            )
            .catch(() => ({ rows: [] }))
        : Promise.resolve({ rows: [] }),
    ]);

    const STATUS_NAMES: Record<string, string> = {
      approved: 'Validées',
      pending: 'En attente',
      rejected: 'Refusées',
    };

    return {
      dailyActivity: dailyRes.rows.map((row) => ({
        date: row.day,
        label: formatShortDay(row.day),
        pointages: Number(row.pointages),
        declarations: Number(row.declarations),
        releves: Number(row.releves),
      })),
      prestationBreakdown: statusRes.rows.map((row) => ({
        label: STATUS_NAMES[row.status] ?? row.status,
        value: Number(row.total),
      })),
      monthlyFinance: financeRes.rows.map((row) => ({
        month: row.ym,
        label: formatMonthLabel(row.ym),
        remunerationsUsd: Math.round(Number(row.remUsdMinor) / 100),
        retraitsUsd: Math.round(Number(row.retUsdMinor) / 100),
        remunerationsCdf: Math.round(Number(row.remCdfMinor) / 100),
        retraitsCdf: Math.round(Number(row.retCdfMinor) / 100),
      })),
    };
  } finally {
    client.release();
  }
}
