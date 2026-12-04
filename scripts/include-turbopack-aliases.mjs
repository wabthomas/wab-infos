import fs from 'node:fs';
const file = 'scripts/pack-redaction-build.mjs';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("  // Copies Turbopack locales â€” inutiles en prod Passenger et gonflent le tar.\n  '.next/node_modules',\n", "  // Les alias externes Turbopack (pg-<hash>, sharp-<hash>...) sont volontairement inclus :\n  // ils évitent les erreurs « Cannot find package pg-<hash> » au démarrage.\n");
fs.writeFileSync(file, text, 'utf8');
console.log(!text.includes("'.next/node_modules'") ? 'OK' : 'MISS');
