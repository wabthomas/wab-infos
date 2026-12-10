import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { validateContractEvaluation } from '@/lib/redaction/rh/contract-score';
import { cleanText, parseHumanDraft, reportGrid, validReportText, type ScoreKey } from '@/lib/redaction/rh/monthly-report';
import { getMonthlyReport, updateMonthlyReport, type ReportUpdate } from '@/lib/redaction/rh/monthly-report-db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRhPermission('access_manage');
    const { id } = await params;
    if (!UUID.test(id)) return json({ error: 'Rapport invalide.' }, 400);
    const report = await getMonthlyReport(id);
    return report ? json({ report }) : json({ error: 'Rapport introuvable.' }, 404);
  } catch (error) { return handleError(error); }
}

/**
 * save : brouillon (texte, note interne, notes facultatives)
 * validate : quatre notes entières et justifiées + confirmation explicite ; total et montant recalculés ici
 * reopen : repasse un rapport validé (non envoyé) en brouillon
 * cancel : annule (le rapport reste consultable et journalisé)
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRhPermission('access_manage');
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { id } = await params;
    if (!UUID.test(id)) return json({ error: 'Rapport invalide.' }, 400);
    let body: unknown;
    try { body = await readBody(request, 65_536); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const v = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    if (!Number.isSafeInteger(v.version) || (v.version as number) < 1) return json({ error: 'Version invalide.' }, 400);
    const version = v.version as number;

    let update: ReportUpdate;
    if (v.action === 'reopen' || v.action === 'cancel') {
      update = { action: v.action };
    } else if (v.action === 'save' || v.action === 'validate') {
      const current = await getMonthlyReport(id);
      if (!current) return json({ error: 'Rapport introuvable.' }, 404);
      const grid = reportGrid(current);
      const reportText = validReportText(v.reportText);
      if (!reportText) return json({ error: 'Le rapport destiné au collaborateur doit contenir entre 80 et 8 000 caractères.' }, 400);
      if (v.internalNote !== undefined && (typeof v.internalNote !== 'string' || v.internalNote.length > 4000)) return json({ error: 'Note interne trop longue (4 000 caractères maximum).' }, 400);
      const internalNote = cleanText(v.internalNote ?? '', 4000, true);
      const keys = grid?.components.map(({ key }) => key) ?? [];
      const draft = parseHumanDraft({ scores: v.scores, notes: v.notes }, {
        components: grid?.components ?? [],
        maxima: grid?.maxima ?? {},
        totalMax: grid?.totalMax ?? 0,
      } as never);
      if (!draft) return json({ error: 'Notes invalides : nombres entiers, plafonnés au maximum de chaque composante.' }, 400);
      const scores = Object.fromEntries(keys.map((key) => [key, draft.scores[key] ?? null])) as Partial<Record<ScoreKey, number | null>>;
      const notes = Object.fromEntries(keys.map((key) => [key, draft.notes[key] ?? ''])) as Partial<Record<ScoreKey, string>>;
      if (v.action === 'save') {
        update = { action: 'save', reportText, internalNote, scores, notes };
      } else {
        if (v.confirm !== true) return json({ error: 'Confirmez avoir relu le rapport, les preuves et les notes avant validation.' }, 400);
        if (!grid) return json({ error: 'Aucune grille approuvée ne couvre cette fonction : ce rapport ne comporte ni note ni montant.' }, 400);
        const evaluation = validateContractEvaluation({ scores, notes }, grid);
        if (!evaluation) return json({ error: `Pour valider, saisissez les ${grid.components.length} notes et une justification pour chacune.` }, 400);
        // Le barème ne s’applique que si le cadrage serveur l’autorise (contrat approuvé, mois complet et terminé).
        // Le montant est calculé à partir des notes et du barème du contrat ; la Direction garde la décision de paiement.
        update = {
          action: 'validate', reportText, internalNote, scores: evaluation.scores, notes: evaluation.notes, total: evaluation.total,
          amountMinor: evaluation.amountMinor, currency: evaluation.currency,
        };
      }
    } else {
      return json({ error: 'Action invalide.' }, 400);
    }

    const report = await updateMonthlyReport(id, version, update, actor.email);
    if (!report) return json({ error: 'Le rapport a été modifié entre-temps ou cette action n’est plus possible. Rechargez-le.' }, 409);
    return json({ report });
  } catch (error) { return handleError(error); }
}
