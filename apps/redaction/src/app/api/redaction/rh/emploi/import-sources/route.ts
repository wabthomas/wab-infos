import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import {
  importFromCustomRssUrl,
  importFromOfficialSource,
  OFFICIAL_EMPLOI_SOURCES,
  type OfficialEmploiSourceId,
} from '@/lib/redaction/rh/emploi-ingest';

const VALID_SOURCES = new Set<string>(['all', 'onem', 'enabel', 'icrc', 'mediacongo', 'rss']);

export async function GET() {
  try {
    await requireRhPermission('team_read');
    return json({ sources: OFFICIAL_EMPLOI_SOURCES });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  if (!validOrigin(request)) return json({ error: 'Origine refusée.' }, 403);
  try {
    const user = await requireRhPermission('hr_manage');
    const actorEmail = user.email || user.username || 'rh';
    const body = (await readBody(request, 8_192).catch(() => ({}))) as {
      source?: string;
      limit?: number;
      rssUrl?: string;
      sourceName?: string;
    };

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
      source as OfficialEmploiSourceId | 'all',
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
