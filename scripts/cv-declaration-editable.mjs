import fs from 'node:fs';
const file = 'apps/redaction/src/lib/redaction/rh/cv.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("declaration: { entries: false },", "declaration: { text: true, entries: true },");
text = text.replace("entries: kind === 'declaration' ? [] : [emptyEntry(newId())],", "entries: [emptyEntry(newId())],");
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes("declaration: { text: true, entries: true }") ? 'OK' : 'MISS');
