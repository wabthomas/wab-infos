import fs from 'node:fs';
import path from 'node:path';

/**
 * Turbopack externalise certains paquets serveur sous un nom hashé (pg-<hash>).
 * On embarque ces alias dans .next/node_modules afin qu'ils soient livrés avec le build :
 * plus de dépendance à une recréation manuelle après chaque déploiement.
 */
const appDir = path.join(process.cwd(), 'apps', 'redaction');
const serverDir = path.join(appDir, '.next', 'server');
const targetDir = path.join(appDir, '.next', 'node_modules');
const packages = ['pg', 'firebase-admin', 'sharp', 'pdfjs-dist', 'tesseract.js'];

function hashAliases(root, pkg) {
  const found = new Set();
  const pattern = new RegExp(`\\b${pkg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-[a-f0-9]{8,}\\b`, 'g');
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|mjs|cjs|json)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        for (const match of text.matchAll(pattern)) found.add(match[0]);
      }
    }
  };
  if (fs.existsSync(root)) walk(root);
  return [...found];
}

fs.mkdirSync(targetDir, { recursive: true });
let copied = 0;
for (const pkg of packages) {
  const source = path.join(appDir, 'node_modules', pkg);
  if (!fs.existsSync(source)) continue;
  for (const alias of hashAliases(serverDir, pkg)) {
    const destination = path.join(targetDir, alias);
    fs.rmSync(destination, { recursive: true, force: true });
    fs.cpSync(source, destination, { recursive: true });
    copied += 1;
  }
}
console.log(`[redaction] alias externes embarqués : ${copied}`);
