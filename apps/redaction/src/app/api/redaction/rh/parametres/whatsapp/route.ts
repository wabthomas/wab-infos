import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { checkWhatsAppAccount, getWhatsAppSettingsView, listWhatsAppTemplates, saveWhatsAppSettings, validateWhatsAppSettings } from '@/lib/redaction/rh/whatsapp-settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireRhPermission('access_manage');
    const settings = await getWhatsAppSettingsView();
    const check = new URL(request.url).searchParams.get('check') === '1';
    if (!check) return json({ settings });
    const [account, templates] = await Promise.all([checkWhatsAppAccount(), listWhatsAppTemplates()]);
    return json({ settings, account, templates: templates.templates, templatesError: templates.error ?? null });
  } catch (error) { return handleError(error); }
}

export async function PUT(request: Request) {
  try {
    const user = await requireRhPermission('access_manage');
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try { body = await readBody(request); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const input = validateWhatsAppSettings(body);
    if (!input) return json({ error: 'Vérifiez le fournisseur, l’identifiant du numéro et le jeton d’accès.' }, 400);
    return json({ settings: await saveWhatsAppSettings(input, user.email) });
  } catch (error) { return handleError(error); }
}
