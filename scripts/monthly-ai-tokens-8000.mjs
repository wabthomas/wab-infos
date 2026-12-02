import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/rapports-mensuels/route.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace('      maxTokens: 4000,', '      maxTokens: 8000,');
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes('maxTokens: 8000') ? 'OK' : 'MISS');
