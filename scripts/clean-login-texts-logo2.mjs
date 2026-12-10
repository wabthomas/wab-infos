import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/redaction-login-form.tsx';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
// Logo + suppression des lignes marketing (Rédaction, h1, tagline)
const logo = lines.findIndex(line => line.includes('<SiteLogo variant="mono"'));
if (logo < 0) { console.log('MISS_LOGO'); process.exit(1); }
let end = logo;
while (end < lines.length && !lines[end].trim().startsWith('Rédigez')) end += 1;
// fin du paragraphe Rédigez = prochaine ligne </p>, puis laisser </div>
let tagEnd = end;
while (tagEnd < lines.length && !lines[tagEnd].trim().startsWith('</p>')) tagEnd += 1;
lines.splice(logo, tagEnd - logo + 1,
  '            <div className="rounded-2xl bg-white p-3 shadow-lg shadow-black/20">',
  '              <SiteLogo variant="color" className="h-16 w-auto sm:h-[4.5rem]" priority />',
  '            </div>',
  '            <h1 className="sr-only">Connexion à l’espace rédaction</h1>',
);
// Titres de la carte
const h2 = lines.findIndex(line => line.includes('>Connexion</h2>'));
if (h2 >= 0) lines.splice(h2, 2);
// « Connexion sécurisée »
const secure = lines.findIndex(line => line.trim() === 'Connexion sécurisée');
if (secure >= 0) {
  let start = secure;
  while (start > 0 && lines[start].trim() !== '<span className="inline-flex items-center gap-1.5">') start -= 1;
  let stop = secure;
  while (stop < lines.length && lines[stop].trim() !== '</span>') stop += 1;
  lines.splice(start, stop - start + 1);
}
const shield = lines.findIndex(line => line.trim() === 'ShieldCheck,');
if (shield >= 0) lines.splice(shield, 1);
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log('OK');
