import fs from 'node:fs';
const lines = fs.readFileSync('apps/redaction/src/app/api/redaction/rh/rapports-mensuels/route.ts','utf8').split(/\r?\n/);
const start = lines.findIndex(l=>l.includes('let result: Awaited'));
for(let i=start;i<start+16;i++) console.log(i+1, JSON.stringify(lines[i]));
