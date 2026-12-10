import fs from 'node:fs';
const lines = fs.readFileSync('apps/redaction/src/app/api/redaction/auth/login/route.ts','utf8').split(/\r?\n/);
const start = lines.findIndex(l=>l.includes('const jar = await cookies()'));
for(let i=start;i<start+10;i++) console.log(i+1, JSON.stringify(lines[i]));
