import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { sendWhatsAppTest } from '@/lib/redaction/rh/whatsapp-settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    await requireRhPermission('access_manage');
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try { body = await readBody(request); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const value = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    const to = typeof value.to === 'string' ? value.to.trim() : '';
    const template = typeof value.template === 'string' ? value.template.trim() : '';
    if (!to || !template) return json({ error: 'Numéro et modèle requis.' }, 400);
    const result = await sendWhatsAppTest(to, template);
    console.info('[whatsapp-test]', { template, ok: result.ok });
    if (!result.ok) {
      console.error('[whatsapp-test] échec', { template, error: result.error });
      return json({ error: result.error || 'Envoi de test impossible.' }, 502);
    }
    return json({ ok: true, template: result.templateKey });
  } catch (error) { return handleError(error); }
}
