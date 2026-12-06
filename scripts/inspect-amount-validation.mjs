import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/rapports-mensuels/[id]/route.ts';
const lines = fs.readFileSync(file,'utf8').split(/\r?\n/);
lines.forEach((l,i)=>{ if(l.includes('applicable')||l.includes('amountMinor:')||l.includes("action: 'validate'")) console.log(i+1, JSON.stringify(l)); });
