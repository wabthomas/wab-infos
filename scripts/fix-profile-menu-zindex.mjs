import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/redaction-shell.tsx';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
const idx = lines.findIndex(line => line.includes('redaction-desktop-topbar'));
if (idx < 0) { console.log('MISS'); process.exit(1); }
lines[idx] = lines[idx].replace('className="redaction-desktop-topbar hidden', 'className="redaction-desktop-topbar relative z-40 hidden');
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log('OK');
