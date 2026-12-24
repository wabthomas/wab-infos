import type { NextRequest } from 'next/server';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { db } from '@/lib/redaction/rh/database';
import { handleError, json } from '@/lib/redaction/rh/api';
import {
  AUDIT_CATEGORIES,
  describeAuditAction,
  type AuditCategory,
} from '@/lib/redaction/rh/audit-labels';
import {
  parseAuditFilters,
  parseAuditPage,
} from '@/lib/redaction/rh/audit-pagination';
import { buildAuditFilteredQueries } from '@/lib/redaction/rh/audit-query';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type RawAuditRow = {
  id: string;
  actorEmail: string;
  action: string;
  collaboratorId: string | null;
  createdAt: string | Date;
  firstName: string | null;
  lastName: string | null;
  team: string | null;
  jobTitle: string | null;
};

function escapeCsvCell(value: unknown): string {
  const text = String(value ?? '');
  if (/[;"\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function formatIsoDate(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export async function GET(request: NextRequest) {
  try {
    await requireRhPermission('hr_manage');
    const url = request.nextUrl;
    const query = parseAuditPage(url.searchParams);
    const filters = parseAuditFilters(url.searchParams);
    if (!query || !filters) {
      return json({ error: 'Paramètres de journal invalides.' }, 400);
    }

    const format = url.searchParams.get('format');
    const isCsv = format === 'csv';
    const includeFacets = url.searchParams.get('facets') !== '0' && !isCsv;
    const effectiveLimit = isCsv ? 2000 : filters.pageSize;
    const effectiveOffset = isCsv ? 0 : (query.page - 1) * filters.pageSize;

    const client = await db().connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const snapshot =
        query.snapshot ??
        String((await client.query('SELECT COALESCE(MAX(id), 0) AS id FROM redaction_rh.audit_log')).rows[0].id);

      const queries = buildAuditFilteredQueries(snapshot, filters, effectiveLimit, effectiveOffset);
      const [summaryRes, rowsRes] = await Promise.all([
        client.query<{
          total: number;
          todayCount: number;
          last7DaysCount: number;
          uniqueActors: number;
        }>(queries.summarySql, queries.summaryParams),
        client.query<RawAuditRow>(queries.rowsSql, queries.rowsParams),
      ]);

      if (isCsv) {
        await client.query('COMMIT');
        const header = ['ID', 'Date (Kinshasa)', 'Catégorie', 'Libellé', 'Code action', 'Acteur', 'Collaborateur', 'Équipe'];
        const csvLines = [header.map(escapeCsvCell).join(';')];
        for (const row of rowsRes.rows) {
          const meta = describeAuditAction(row.action);
          const collab =
            row.firstName || row.lastName
              ? `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim()
              : row.collaboratorId ?? '—';
          const kinDate = new Date(row.createdAt).toLocaleString('fr-FR', {
            timeZone: 'Africa/Kinshasa',
            dateStyle: 'short',
            timeStyle: 'medium',
          });
          csvLines.push(
            [row.id, kinDate, meta.categoryLabel, meta.label, row.action, row.actorEmail, collab, row.team ?? '']
              .map(escapeCsvCell)
              .join(';'),
          );
        }
        return new Response(`\uFEFF${csvLines.join('\r\n')}`, {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="journal-audit-rh-${snapshot}.csv"`,
            'Cache-Control': 'no-store',
          },
        });
      }

      let facets: {
        actors: { email: string; total: number }[];
        collaborators: { id: string; name: string }[];
        categories: Record<AuditCategory, number>;
      } | undefined;

      if (includeFacets) {
        const [actorsRes, collabRes, actionsRes] = await Promise.all([
          client.query<{ email: string; total: number }>(queries.actorsSql, queries.snapshotParams),
          client.query<{ id: string; name: string }>(queries.collaboratorsSql, queries.snapshotParams),
          client.query<{ action: string; total: number }>(queries.actionsSql, queries.snapshotParams),
        ]);
        const categories = Object.fromEntries(
          AUDIT_CATEGORIES.map((item) => [item.value, 0]),
        ) as Record<AuditCategory, number>;
        for (const item of actionsRes.rows) {
          const meta = describeAuditAction(item.action);
          categories[meta.category] = (categories[meta.category] ?? 0) + Number(item.total);
        }
        facets = {
          actors: actorsRes.rows,
          collaborators: collabRes.rows,
          categories,
        };
      }

      await client.query('COMMIT');

      const summaryRow = summaryRes.rows[0] ?? {
        total: 0,
        todayCount: 0,
        last7DaysCount: 0,
        uniqueActors: 0,
      };
      const rows = rowsRes.rows.map((row: RawAuditRow) => ({
        ...row,
        createdAt: formatIsoDate(row.createdAt),
      }));

      return json({
        rows,
        page: query.page,
        pageSize: filters.pageSize,
        total: Number(summaryRow.total),
        snapshot,
        summary: {
          total: Number(summaryRow.total),
          todayCount: Number(summaryRow.todayCount),
          last7DaysCount: Number(summaryRow.last7DaysCount),
          uniqueActors: Number(summaryRow.uniqueActors),
        },
        ...(facets ? { facets } : {}),
      });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    return handleError(error);
  }
}
