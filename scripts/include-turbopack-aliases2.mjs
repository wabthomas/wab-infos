import fs from 'node:fs';
const file = 'scripts/pack-redaction-build.mjs';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
const idx = lines.findIndex(line => line.trim() === "'.next/node_modules',");
if (idx < 0) { console.log('MISS'); process.exit(1); }
lines.splice(idx, 1);
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log('OK');
