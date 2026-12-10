import fs from 'node:fs';
// 1) Utilitaire de suppression de la section IA « À vérifier ou à compléter ».
{
  const file = 'apps/redaction/src/lib/redaction/rh/monthly-report.ts';
  let text = fs.readFileSync(file, 'utf8');
  if (!text.includes('stripReportCaveats')) {
    text += `\n/** Retire la section de fin « À vérifier ou à compléter » des rapports IA destinés au collaborateur. */\nexport function stripReportCaveats(value: string): string {\n  const lines = value.split(/\\r?\\n/);\n  const index = lines.findIndex((line) => {\n    const normalized = line.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[.:]+$/, '');\n    return normalized === 'a verifier ou a completer';\n  });\n  return (index >= 0 ? lines.slice(0, index) : lines).join('\\n').trimEnd();\n}\n`;
  }
  fs.writeFileSync(file, text, 'utf8');
  console.log('STRIP', text.includes('stripReportCaveats') ? 'OK' : 'MISS');
}
// 2) PDF : retirer la section IA et calculer le montant sur les notes, même en brouillon.
{
  const file = 'apps/redaction/src/lib/redaction/rh/monthly-report-pdf.ts';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace("reportGrid, totalForGrid, type MonthlyReportRecord", "reportGrid, stripReportCaveats, totalForGrid, type MonthlyReportRecord");
  text = text.replace('for (const block of report.reportText.split(/\\n+/)) {', 'for (const block of stripReportCaveats(report.reportText).split(/\\n+/)) {');
  text = text.replace("const effectiveAmount = report.amountMinor ?? (report.analysis.cadrage.baremeApplicable && effectiveTotal !== null ? amountForScore(grid, effectiveTotal) : null);", "const effectiveAmount = report.amountMinor ?? (effectiveTotal !== null ? amountForScore(grid, effectiveTotal) : null);");
  text = text.replace("paragraph(`Rémunération variable : montant à arrêter par la Direction. ${report.analysis.cadrage.motifs.join(' ')}`, { size: 9.5, gap: 1.5 });", "paragraph('Rémunération variable : montant à arrêter par la Direction.', { size: 9.5, gap: 1.5 });");
  fs.writeFileSync(file, text, 'utf8');
  console.log('PDF', text.includes('stripReportCaveats') && text.includes('amountForScore(grid, effectiveTotal)') ? 'OK' : 'MISS');
}
// 3) UI : masquer la section IA et calculer le montant sans condition de cadrage.
{
  const file = 'apps/redaction/src/components/redaction/rh/monthly-reports.tsx';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace("minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, previousMonth, reportGrid, totalForGrid", "minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, previousMonth, reportGrid, stripReportCaveats, totalForGrid");
  text = text.replace("setReportText(next?.reportText ?? ''); setInternalNote(next?.internalNote ?? '');", "setReportText(next ? stripReportCaveats(next.reportText) : ''); setInternalNote(next?.internalNote ?? '');");
  text = text.replace("const liveAmount = analysis?.cadrage.baremeApplicable && grid && liveTotal !== null ? amountForScore(grid, liveTotal) : null;", "const liveAmount = grid && liveTotal !== null ? amountForScore(grid, liveTotal) : null;");
  fs.writeFileSync(file, text, 'utf8');
  console.log('UI', text.includes('stripReportCaveats') && text.includes('grid && liveTotal !== null ? amountForScore') ? 'OK' : 'MISS');
}
