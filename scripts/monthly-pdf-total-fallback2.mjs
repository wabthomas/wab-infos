import fs from 'node:fs';
const file = 'apps/redaction/src/lib/redaction/rh/monthly-report-pdf.ts';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
let lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
lines[0] = lines[0].replace("import { minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, reportGrid, type MonthlyReportRecord } from './monthly-report';", "import { minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, reportGrid, totalForGrid, type MonthlyReportRecord } from './monthly-report';\nimport { amountForScore } from './score-grids';");
const start = lines.findIndex(line => line.includes('const totalMax = report.analysis.evaluation.totalMax'));
if (start < 0) { console.log('MISS'); process.exit(1); }
let end = start;
while (end < lines.length && !lines[end].includes('Rémunération variable : montant à arrêter')) end += 1;
if (end >= lines.length) { console.log('MISS_END'); process.exit(1); }
lines.splice(start, end - start + 1,
  '  const totalMax = report.analysis.evaluation.totalMax;',
  "  // Un brouillon n'a pas encore de colonne total : le calculer à partir des notes saisies.",
  '  const effectiveTotal = report.total ?? totalForGrid(grid, report.scores ?? null);',
  "  const effectiveAmount = report.amountMinor ?? (report.analysis.cadrage.baremeApplicable && effectiveTotal !== null ? amountForScore(grid, effectiveTotal) : null);",
  '  paragraph(`Note totale : ${effectiveTotal !== null ? `${effectiveTotal} / ${totalMax}` : \'non arrêtée\'}`, { size: 10.5, bold: true, gap: 1.5 });',
  '  if (effectiveAmount !== null) {',
  "    paragraph(`${grid.rate.kind === 'cap' ? 'Rémunération mensuelle selon le plafond contractuel' : 'Rémunération variable selon le barème contractuel'} : ${minorToDecimal(effectiveAmount).replace('.', ',')} ${grid.currency}`, { size: 10.5, bold: true, gap: 1.5 });",
  '  } else {',
);
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log('OK');
