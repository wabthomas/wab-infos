import fs from 'node:fs';
const file = 'apps/redaction/next.config.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("serverExternalPackages: ['sharp', 'pg', 'firebase-admin'],", "serverExternalPackages: ['sharp', 'firebase-admin'],");
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes("serverExternalPackages: ['sharp', 'firebase-admin']") ? 'OK' : 'MISS');
