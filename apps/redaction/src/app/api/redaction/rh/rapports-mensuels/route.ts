import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import { CONTRACT_SCORE_MAXIMA, contractAmountForScore } from '@/lib/redaction/rh/contract-score';
import { computeMonthlyFacts, humanScoresFrom, isReportMonth, validateAiAnalysis } from '@/lib/redaction/rh/monthly-report';
import { MONTHLY_REPORT_SYSTEM_PROMPT } from '@/lib/redaction/rh/monthly-report-prompt';
import { collectMonthlyReportInput, listMonthlyReports, saveGeneratedReport } from '@/lib/redaction/rh/monthly-report-db';
import { completeJson } from '@/lib/ai/complete-json';
import { getRedactionAiConfig } from '@/lib/ai/config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Accès réservé à l’administration (même niveau que les contrats) : le rapport lit les clauses
 * et la rémunération contractuelle.
 */
export async function GET(request: Request) {
  try {
    await requireRhPermission('access_manage');
    const collaboratorId = new URL(request.url).searchParams.get('collaboratorId') ?? '';
    if (!UUID.test(collaboratorId)) return json({ error: 'Collaborateur invalide.' }, 400);
    return json({ reports: await listMonthlyReports(collaboratorId) });
  } catch (error) { return handleError(error); }
}

// Protection de courtoisie par instance ; les limites du fournisseur demeurent applicables.
const usage = new Map<string, { count: number; expires: number }>();
const HOURLY_LIMIT = 15;

export async function POST(request: Request) {
  try {
    const actor = await requireRhPermission('access_manage');
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try { body = await readBody(request); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const { collaboratorId, month, instructions } = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    const today = kinshasaToday();
    if (typeof collaboratorId !== 'string' || !UUID.test(collaboratorId)) return json({ error: 'Collaborateur invalide.' }, 400);
    if (!isReportMonth(month) || month > today.slice(0, 7)) return json({ error: 'Choisissez un mois écoulé ou le mois en cours.' }, 400);
    if (instructions !== undefined && (typeof instructions !== 'string' || instructions.length > 1000)) return json({ error: 'Consignes trop longues (1 000 caractères maximum).' }, 400);

    const ai = await getRedactionAiConfig();
    if (!ai.enabled) return json({ error: 'Assistant IA désactivé dans les paramètres de rédaction.' }, 503);

    const collected = await collectMonthlyReportInput(collaboratorId, month, today, typeof instructions === 'string' ? instructions.trim() : '');
    if (!collected) return json({ error: 'Collaborateur introuvable ou archivé.' }, 404);
    if (collected.activeReport && collected.activeReport.status !== 'draft') {
      return json({ error: 'Un rapport validé ou envoyé existe déjà pour ce mois. Annulez-le ou rouvrez-le avant de relancer l’analyse.', reportId: collected.activeReport.id }, 409);
    }

    const now = Date.now();
    if (usage.size > 1000) for (const [key, value] of usage) if (value.expires <= now) usage.delete(key);
    const current = usage.get(actor.email);
    if (current && current.expires > now && current.count >= HOURLY_LIMIT) return json({ error: 'Limite temporaire atteinte : réessayez dans une heure.' }, 429);
    usage.set(actor.email, { count: current && current.expires > now ? current.count + 1 : 1, expires: current && current.expires > now ? current.expires : now + 3_600_000 });

    const { input, contract } = collected;
    let result: Awaited<ReturnType<typeof completeJson<unknown>>>;
    const aiRequest = {
      system: MONTHLY_REPORT_SYSTEM_PROMPT,
      user: JSON.stringify(input),
      temperature: 0.2,
      maxTokens: 5000,
      timeoutMs: Math.max(ai.timeoutMs ?? 0, 120_000),
    };
    try {
      result = await completeJson<unknown>(aiRequest);
    } catch (firstError) {
      console.warn('[rh] rapport mensuel IA : premier essai échoué', firstError instanceof Error ? firstError.message.slice(0, 500) : 'erreur');
      await new Promise((resolve) => setTimeout(resolve, 1_200));
      try {
        result = await completeJson<unknown>(aiRequest);
      } catch (secondError) {
        console.warn('[rh] rapport mensuel IA : second essai échoué', secondError instanceof Error ? secondError.message.slice(0, 500) : 'erreur');
        return json({ error: 'Assistant IA momentanément indisponible. Réessayez dans quelques minutes.' }, 503);
      }
    }

    const analysis = validateAiAnalysis(result.data, {
      month,
      framing: input.cadrageServeur,
      facts: computeMonthlyFacts(input),
      maxima: CONTRACT_SCORE_MAXIMA,
      amountForScore: contractAmountForScore,
      sourceJoursAttendus: input.calendrier.source,
      humanScores: humanScoresFrom(collected.activeReport ? { scores: collected.activeReport.scores ?? {}, notes: collected.activeReport.scoreNotes ?? {} } : null),
    });
    if (!analysis) return json({ error: 'Réponse IA inexploitable. Relancez l’analyse.' }, 502);

    const saved = await saveGeneratedReport({ collaboratorId, month, contract, analysis, provider: result.provider, model: result.model }, actor.email);
    if (saved.result !== 'ok') {
      return saved.result === 'missing'
        ? json({ error: 'Collaborateur introuvable ou archivé.' }, 404)
        : json({ error: 'Le rapport de ce mois a été validé entre-temps. Rechargez la page.' }, 409);
    }
    return json({ report: saved.report }, 201);
  } catch (error) { return handleError(error); }
}
