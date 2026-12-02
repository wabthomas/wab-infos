import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { parsePreferencesInput, visibleCategories } from '@/lib/redaction/rh/notification-preferences';
import { getNotificationPreferences, saveNotificationPreferences } from '@/lib/redaction/rh/notification-preferences-db';

export const dynamic = 'force-dynamic';

/** Gestionnaire RH ou finances : reçoit la catégorie « Nouvelles demandes à traiter ». */
async function isManager(): Promise<boolean> {
  try {
    const capabilities = await getRhCapabilities();
    return capabilities.hrManage || capabilities.financeManage;
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    const principal = await requireRhPrincipal();
    const [preferences, manager] = await Promise.all([getNotificationPreferences(principal.email), isManager()]);
    return json({ manager, categories: visibleCategories(manager).map((info) => ({ ...info, enabled: preferences[info.key] })) });
  } catch (error) { return handleError(error); }
}

export async function PUT(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try { body = await readBody(request); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const preferences = parsePreferencesInput(body, await isManager());
    if (!preferences) return json({ error: 'Réglages invalides.' }, 400);
    const person = await getMyCollaborator(principal).catch(() => null);
    await saveNotificationPreferences(principal.email, person?.id ?? null, preferences);
    return json({ ok: true });
  } catch (error) { return handleError(error); }
}
