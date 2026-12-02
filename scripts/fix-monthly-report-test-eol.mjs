import fs from 'node:fs';
const file = 'tests/rh-monthly-report.test.mjs';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("  const md = await readFile(new URL('../docs/rh-prompt-rapport-mensuel.md', import.meta.url), 'utf8');", "  const md = (await readFile(new URL('../docs/rh-prompt-rapport-mensuel.md', import.meta.url), 'utf8')).replace(/\\r\\n/g, '\\n');");
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes(".replace(/\\r\\n/g, '\\n')") ? 'OK' : 'MISS');
