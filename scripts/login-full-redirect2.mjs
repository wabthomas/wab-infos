import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/redaction-login-form.tsx';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
let lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
lines = lines.map(line => line.trim() === "router.replace('/');" ? "      window.location.assign('/');" : line);
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log((lines.filter(line => line.includes("window.location.assign('/')")).length));
