import { handleComptaError, json, readComptaBody, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { createFiscalYear, getActiveEntity, listFiscalYears, validateFiscalYearInput } from '@/lib/redaction/compta/settings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    await requireComptaPermission('compta_settings');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    return json({ ok: true, fiscalYears: await listFiscalYears(entity.id) });
  } catch (error) {
    return handleComptaError(error);
  }
}

export async function POST(request: Request) {
  if (!validComptaOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
  try {
    const user = await requireComptaPermission('compta_settings');
    const entity = await getActiveEntity();
    if (!entity) return json({ error: 'Aucune entité comptable active.' }, 404);
    const input = validateFiscalYearInput(await readComptaBody(request));
    if (!input) return json({ error: 'Exercice invalide : code, dates et durée maximale de 24 mois.' }, 400);
    const result = await createFiscalYear(entity.id, input, { id: user.id, email: user.email });
    return json({ ...result }, 201);
  } catch (error) {
    return handleComptaError(error);
  }
}
