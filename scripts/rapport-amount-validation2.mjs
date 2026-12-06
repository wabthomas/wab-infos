import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/rapports-mensuels/[id]/route.ts';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
const idx = lines.findIndex(line => line.includes('const applicable = current.analysis'));
if (idx < 0) { console.log('MISS'); process.exit(1); }
lines[idx] = '        // Le montant est calculé à partir des notes et du barème du contrat ; la Direction garde la décision de paiement.';
const amount = lines.findIndex(line => line.includes('amountMinor: applicable ?'));
lines[amount] = '          amountMinor: evaluation.amountMinor, currency: evaluation.currency,';
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log('OK');
