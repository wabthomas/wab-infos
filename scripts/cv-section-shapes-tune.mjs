import fs from 'node:fs';
const file = 'apps/redaction/src/lib/redaction/rh/cv.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("formation: { title: 'diplome', subtitle: true, dates: true, current: true, location: true, text: true, entries: true },", "formation: { title: 'diplome', subtitle: true, dates: true, current: true, location: true, level: true, text: true, entries: true },");
text = text.replace("certificats: { title: 'certificat', subtitle: true, dates: true, location: true, text: true, entries: true },", "certificats: { title: 'certificat', subtitle: true, dates: true, text: true, entries: true },");
fs.writeFileSync(file, text, 'utf8');
console.log('OK');
