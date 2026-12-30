import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import {
  enrichExistingJobsWithAi,
  importFromCustomRssUrl,
  importFromOfficialSource,
  OFFICIAL_EMPLOI_SOURCES,
  type OfficialEmploiSourceId,
} from '@/lib/redaction/rh/emploi-ingest';

const VALID_SOURCES = new Set<string>([
  'all',
  'remote',
  'onem',
  'enabel',
  'icrc',
  'mediacongo',
  'himalayas',
  'weworkremotely',
  'remoteok',
  'remotive',
  'jobicy',
  'rss',
]);

function authorizedByInternalSecret(request: Request): boolean {
  const secret = request.headers.get('x-revalidation-secret')?.trim();
  const expected = process.env.REVALIDATION_SECRET?.trim();
  return Boolean(secret && expected && secret === expected);
}

export async function GET() {
  try {
    await requireRhPermission('team_read');
    return json({ sources: OFFICIAL_EMPLOI_SOURCES });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  const hasInternalSecret = authorizedByInternalSecret(request);
  if (!hasInternalSecret && !validOrigin(request)) {
    return json({ error: 'Origine refusée.' }, 403);
  }
  try {
    let actorEmail = 'ai-cron@wab-infos.com';
    if (!hasInternalSecret) {
      const user = await requireRhPermission('hr_manage');
      actorEmail = user.email || user.username || 'rh';
    }

    const body = (await readBody(request, 8_192).catch(() => ({}))) as {
      action?: string;
      source?: string;
      limit?: number;
      onlyIncomplete?: boolean;
      jobId?: string;
      rssUrl?: string;
      sourceName?: string;
    };

    if (body.action === 'enrich-existing') {
      const summary = await enrichExistingJobsWithAi(actorEmail, {
        limit: body.limit ?? 40,
        onlyIncomplete: Boolean(body.onlyIncomplete),
        jobId: body.jobId?.trim() || undefined,
      });
      return json({ action: 'enrich-existing', ...summary });
    }

    const source = body.source || 'all';
    if (!VALID_SOURCES.has(source)) {
      return json({ error: 'Source d’import inconnue.' }, 400);
    }

    if (source === 'rss') {
      if (!body.rssUrl?.trim()) {
        return json({ error: 'Indiquez l’URL du flux RSS ou Atom officiel.' }, 400);
      }
      const res = await importFromCustomRssUrl(
        body.rssUrl.trim(),
        body.sourceName?.trim() || '',
        actorEmail,
        body.limit ?? 15,
      );
      return json({
        results: [res],
        totalImported: res.imported,
        totalSkipped: res.skipped,
      });
    }

    const summary = await importFromOfficialSource(
      source as OfficialEmploiSourceId | 'all' | 'remote',
      actorEmail,
      { limit: body.limit ?? 10 },
    );
    return json(summary);
  } catch (error) {
    if (error instanceof Error && (error.message.includes('URL') || error.message.includes('HTTP'))) {
      return json({ error: error.message }, 400);
    }
    return handleError(error);
  }
}
