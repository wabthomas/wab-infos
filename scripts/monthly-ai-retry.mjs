import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/rapports-mensuels/route.ts';
let text = fs.readFileSync(file, 'utf8');
const old = `    let result: Awaited<ReturnType<typeof completeJson<unknown>>>;
    try {
      result = await completeJson<unknown>({
        system: MONTHLY_REPORT_SYSTEM_PROMPT,
        user: JSON.stringify(input),
        temperature: 0.2,
        maxTokens: 4000,
        timeoutMs: Math.max(ai.timeoutMs ?? 0, 90_000),
      });
    } catch {
      // Ne pas exposer les messages fournisseur (peuvent contenir des données ou des clés).
      return json({ error: 'Assistant IA indisponible. Réessayez dans quelques instants.' }, 503);
    }`;
const next = `    let result: Awaited<ReturnType<typeof completeJson<unknown>>>;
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
      // Une nouvelle tentative après une courte pause absorbe les timeouts/429 transitoires.
      await new Promise((resolve) => setTimeout(resolve, 1_200));
      try {
        result = await completeJson<unknown>(aiRequest);
      } catch (secondError) {
        console.warn('[rh] rapport mensuel IA : second essai échoué', secondError instanceof Error ? secondError.message.slice(0, 500) : 'erreur');
        return json({ error: 'Assistant IA momentanément indisponible. Réessayez dans quelques minutes.' }, 503);
      }
    }`;
if (!text.includes(old)) { console.log('MISS'); process.exit(1); }
text = text.replace(old, next);
fs.writeFileSync(file, text, 'utf8');
console.log('OK');
