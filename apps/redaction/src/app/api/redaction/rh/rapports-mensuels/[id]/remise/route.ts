import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { recordMonthlyReportDelivery } from '@/lib/redaction/rh/monthly-report-db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Trace la génération d'un PDF dans le navigateur (aperçu ou téléchargement), sans envoyer d'e-mail. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRhPermission('access_manage');
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { id } = await params;
    if (!UUID.test(id)) return json({ error: 'Rapport invalide.' }, 400);
    let body: unknown;
    try { body = await readBody(request, 4_000); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const v = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    if (!Number.isSafeInteger(v.version) || typeof v.fileName !== 'string' || !v.fileName
      || !Number.isSafeInteger(v.byteSize) || (v.byteSize as number) < 100 || (v.byteSize as number) > 5_242_880) {
      return json({ error: 'Demande invalide.' }, 400);
    }
    const delivery = await recordMonthlyReportDelivery({
      reportId: id, channel: 'download', recipient: '', status: 'ready', error: '',
      fileName: v.fileName.slice(0, 160), byteSize: v.byteSize as number, reportVersion: v.version as number,
      amountMinor: null, currency: null, total: null,
    }, actor.email);
    return delivery ? json({ delivery }, 201) : json({ error: 'Rapport introuvable.' }, 404);
  } catch (error) { return handleError(error); }
}
