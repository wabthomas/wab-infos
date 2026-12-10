import fs from 'node:fs';
let pkg = fs.readFileSync('package.json', 'utf8');
pkg = pkg.replace('"build:redaction": "npm run pwa:fcm --workspace=apps/redaction && npm run build --workspace=apps/redaction"', '"build:redaction": "npm run pwa:fcm --workspace=apps/redaction && npm run build --workspace=apps/redaction && node scripts/prepare-redaction-externals.mjs"');
fs.writeFileSync('package.json', pkg, 'utf8');
let cfg = fs.readFileSync('apps/redaction/next.config.ts', 'utf8');
cfg = cfg.replace("serverExternalPackages: ['sharp', 'firebase-admin'],", "serverExternalPackages: ['sharp', 'pg', 'firebase-admin'],");
fs.writeFileSync('apps/redaction/next.config.ts', cfg, 'utf8');
console.log(pkg.includes('prepare-redaction-externals') && cfg.includes("'pg'") ? 'OK' : 'MISS');
