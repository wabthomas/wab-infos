import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/rh/cv-workspace.tsx';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
let lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
const idx = lines.findIndex(line => line.includes('try { data = JSON.parse(raw)'));
if (idx < 0) { console.log('MISS'); process.exit(1); }
lines[idx] = "      try { data = JSON.parse(raw) as typeof data; } catch { setError(`Chargement impossible (${response.status}, ${response.headers.get('content-type') || 'sans type'}, ${raw.length} octets : ${raw.slice(0, 120)}).`); setWorkspace(null); return; }";
const idx2 = lines.findIndex(line => line.includes('if (!response.ok || !data.workspace)'));
lines[idx2] = "      if (!response.ok || !data.workspace) { setError(`${data.error ?? 'Réponse sans espace de travail'} (${response.status}, ${raw.length} octets : ${raw.slice(0, 120)})`); setWorkspace(null); return; }";
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log('OK');
