import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/rapports-mensuels/route.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace('      maxTokens: 5000,', '      maxTokens: 4000,');
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes('maxTokens: 4000') ? 'OK' : 'MISS');
