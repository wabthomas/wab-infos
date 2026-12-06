import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/rapports-mensuels/[id]/route.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("        // Le barème ne s’applique que si le cadrage serveur l’autorise (contrat approuvé, mois complet et terminé).\n        const applicable = current.analysis?.cadrage?.baremeApplicable === true;\n        update = {\n          action: 'validate', reportText, internalNote, scores: evaluation.scores, notes: evaluation.notes, total: evaluation.total,\n          amountMinor: applicable ? evaluation.amountMinor : null, currency: applicable ? evaluation.currency : null,\n        };", "        // Le montant est calculé à partir des notes et du barème du contrat ; la Direction garde la décision de paiement.\n        update = {\n          action: 'validate', reportText, internalNote, scores: evaluation.scores, notes: evaluation.notes, total: evaluation.total,\n          amountMinor: evaluation.amountMinor, currency: evaluation.currency,\n        };");
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes('amountMinor: evaluation.amountMinor') ? 'OK' : 'MISS');
