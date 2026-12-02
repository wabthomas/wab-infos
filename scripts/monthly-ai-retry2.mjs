import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/rapports-mensuels/route.ts';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
const start = lines.findIndex(line => line.includes('let result: Awaited'));
if (start < 0) { console.log('MISS'); process.exit(1); }
lines.splice(start, 13,
  '    let result: Awaited<ReturnType<typeof completeJson<unknown>>>;',
  '    const aiRequest = {',
  '      system: MONTHLY_REPORT_SYSTEM_PROMPT,',
  '      user: JSON.stringify(input),',
  '      temperature: 0.2,',
  '      maxTokens: 5000,',
  '      timeoutMs: Math.max(ai.timeoutMs ?? 0, 120_000),',
  '    };',
  '    try {',
  '      result = await completeJson<unknown>(aiRequest);',
  '    } catch (firstError) {',
  "      console.warn('[rh] rapport mensuel IA : premier essai échoué', firstError instanceof Error ? firstError.message.slice(0, 500) : 'erreur');",
  '      await new Promise((resolve) => setTimeout(resolve, 1_200));',
  '      try {',
  '        result = await completeJson<unknown>(aiRequest);',
  '      } catch (secondError) {',
  "        console.warn('[rh] rapport mensuel IA : second essai échoué', secondError instanceof Error ? secondError.message.slice(0, 500) : 'erreur');",
  "        return json({ error: 'Assistant IA momentanément indisponible. Réessayez dans quelques minutes.' }, 503);",
  '      }',
  '    }',
);
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log('OK');
