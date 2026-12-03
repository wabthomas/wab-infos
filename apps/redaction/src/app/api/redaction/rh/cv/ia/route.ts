import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { completeJson } from '@/lib/ai/complete-json';
import { getRedactionAiConfig } from '@/lib/ai/config';
import { buildCvAiSystemPrompt, sanitizeCvAiProposition, validateCvAiRequest } from '@/lib/redaction/rh/cv-ai-prompt';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Disponibilité de l'assistant : les boutons sont grisés si l'IA est coupée, l'édition manuelle reste possible. */
export async function GET() {
  try {
    await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    const ai = await getRedactionAiConfig();
    return json({ enabled: ai.enabled });
  } catch (error) { return handleError(error); }
}

// Protection de courtoisie par instance ; les limites du fournisseur demeurent applicables.
const usage = new Map<string, { count: number; expires: number }>();
const HOURLY_LIMIT = 30;

/**
 * Aide à la rédaction : Améliorer, Corriger, Raccourcir, Traduire FR↔EN.
 * On envoie seulement le texte de l'entrée — jamais le dossier RH, la signature, la photo ou le téléphone.
 * La proposition s'affiche à côté de l'original ; aucun remplacement automatique.
 */
export async function POST(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let raw: unknown;
    try { raw = await readBody(request, 32_000); } catch { return json({ error: 'Texte trop long (4 000 caractères maximum).' }, 400); }
    const input = validateCvAiRequest(raw);
    if (!input) return json({ error: 'Action ou texte invalide.' }, 400);

    const ai = await getRedactionAiConfig();
    if (!ai.enabled) return json({ error: 'Assistant IA désactivé dans les paramètres de rédaction.' }, 503);

    const now = Date.now();
    if (usage.size > 1000) for (const [key, value] of usage) if (value.expires <= now) usage.delete(key);
    const current = usage.get(principal.email);
    if (current && current.expires > now && current.count >= HOURLY_LIMIT) return json({ error: 'Limite temporaire atteinte : réessayez dans une heure.' }, 429);
    usage.set(principal.email, { count: current && current.expires > now ? current.count + 1 : 1, expires: current && current.expires > now ? current.expires : now + 3_600_000 });

    const result = await completeJson<{ proposition?: string }>({
      system: buildCvAiSystemPrompt(input.action, input.cible),
      user: JSON.stringify({ action: input.action, cible: input.cible, texte: input.texte }),
      temperature: input.action === 'traduire' ? 0.1 : 0.3,
      maxTokens: 3000,
      timeoutMs: Math.max(ai.timeoutMs ?? 0, 90_000),
    });
    const proposition = sanitizeCvAiProposition(result.data);
    if (!proposition) return json({ error: 'Proposition illisible : réessayez ou rédigez manuellement.' }, 502);
    return json({ proposition });
  } catch (error) {
    // Ne pas exposer les messages fournisseur (peuvent contenir des données ou des clés).
    if (error instanceof Error && /Limite temporaire/.test(error.message)) return json({ error: error.message }, 429);
    console.warn('[rh] cv ia : échec', error instanceof Error ? error.name : 'erreur');
    return json({ error: 'Assistant IA momentanément indisponible. Réessayez dans quelques minutes ou rédigez manuellement.' }, 503);
  }
}