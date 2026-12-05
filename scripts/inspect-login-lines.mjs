import fs from 'node:fs';
const lines = fs.readFileSync('apps/redaction/src/components/redaction/redaction-login-form.tsx','utf8').split(/\r?\n/);
for (let i=333;i<355;i++) console.log(i+1, JSON.stringify(lines[i]));
console.log('--- footer ---');
for (let i=450;i<464;i++) console.log(i+1, JSON.stringify(lines[i]));
