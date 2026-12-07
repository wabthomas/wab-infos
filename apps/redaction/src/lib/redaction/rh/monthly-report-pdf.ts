import { loadRhBranding } from './record-sheet-pdf';
import { RH_PALETTE, RH_FONTS, hexToRgb } from './rh-charte';
import { minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, PDF_PROOF_PREFIX, reportContentHash, reportDocumentHash, reportGrid, stripReportCaveats, totalForGrid, type MonthlyReportRecord } from './monthly-report';
import { amountForScore } from './score-grids';

const SECTION_TITLES = new Set(['synthèse', 'activités du mois', 'présence et absences', 'performances numériques', 'appréciation du mois', 'à vérifier ou à compléter', 'objet']);

function pdfText(value: string): string {
  return value
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/\u2026/g, '...')
    .replace(/[^\n\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u20ac\u2022]/g, '');
}

function frDate(value: string | null): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'long' }).format(new Date(value));
}
const shown = (value: number | string | null) => value === null ? 'non communiqué' : String(value);

/**
 * Le sceau n'est apposé que si le contenu affiché correspond exactement à la dernière version validée.
 * Toute retouche du texte ou des notes après validation rend donc le PDF inutilisable pour l'envoi.
 */
export function reportPdfProof(report: MonthlyReportRecord): { sha256: string; sealed: boolean } {
  const expected = reportDocumentHash(report);
  const stored = report.documentProof;
  const sealed = !!stored && !!stored.contentSha256 && stored.contentSha256 === reportContentHash(report);
  return { sha256: expected, sealed };
}

let memo: { key: string; blob: Blob } | null = null;

export async function buildMonthlyReportPdf(report: MonthlyReportRecord): Promise<Blob> {
  const key = `${report.id}:${report.version}:${reportDocumentHash(report)}`;
  if (memo?.key === key) return memo.blob;
  const blob = await renderMonthlyReportPdf(report);
  memo = { key, blob };
  return blob;
}

async function renderMonthlyReportPdf(report: MonthlyReportRecord): Promise<Blob> {
  const [{ jsPDF }, brand] = await Promise.all([import('jspdf'), loadRhBranding()]);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const width = 210, margin = 16, usable = width - margin * 2, bottom = 262;
  const { settings, header, footer, seal, signature } = brand;
  const official = report.status === 'validated' || report.status === 'sent';

  function image(img: { data: string; width: number; height: number } | null | undefined, x: number, y: number, maxW: number, maxH: number) {
    if (!img) return;
    const ratio = Math.min(maxW / img.width, maxH / img.height);
    pdf.addImage(img.data, img.data.startsWith('data:image/png') ? 'PNG' : 'JPEG', x, y, img.width * ratio, img.height * ratio, undefined, 'FAST');
  }
  function frame() {
    // En-tête blanc, sobre, avec un fin trait de la charte.
    pdf.setFillColor(255, 255, 255); pdf.rect(0, 0, width, 31, 'F');
    pdf.setFillColor(...hexToRgb(RH_PALETTE.red)); pdf.rect(0, 30, width, 1.2, 'F');
    image(header, margin, 6, 46, 17);
    const headingX = header ? 68 : margin;
    pdf.setTextColor(...hexToRgb(RH_PALETTE.ink));
    pdf.setFont(RH_FONTS.pdfDisplay, 'bold'); pdf.setFontSize(12);
    pdf.text(pdf.splitTextToSize(pdfText(settings.companyName || 'Wab-infos'), width - headingX - margin).slice(0, 1), headingX, 15);
    pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(7.5);
    pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
    pdf.text(pdf.splitTextToSize(pdfText(settings.documentHeader || 'Ressources humaines'), width - headingX - margin).slice(0, 1), headingX, 21.5);
    pdf.setDrawColor(...hexToRgb(RH_PALETTE.line)); pdf.line(margin, 268, width - margin, 268);
    image(footer, margin, 271, 42, 10);
    const footX = footer ? 62 : margin;
    pdf.setTextColor(...hexToRgb(RH_PALETTE.muted)); pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(6.8);
    pdf.text(pdf.splitTextToSize(pdfText(settings.documentFooter || 'Document émis par Wab-infos.'), width - margin - footX).slice(0, 1), footX, 275);
    pdf.text(pdf.splitTextToSize(pdfText([settings.companyAddress, settings.companyPhone, settings.companyEmail].filter(Boolean).join(' · ')), width - margin - footX).slice(0, 1), footX, 280.5);
    if (!official) {
      pdf.setFillColor(...hexToRgb(RH_PALETTE.amberWash)); pdf.setDrawColor(...hexToRgb(RH_PALETTE.amberLine));
      pdf.roundedRect(width - margin - 62, 35, 62, 7, 1.6, 1.6, 'FD');
      pdf.setTextColor(...hexToRgb(RH_PALETTE.amberText)); pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(6.5);
      pdf.text('BROUILLON · NE PAS TRANSMETTRE', width - margin - 31, 39.6, { align: 'center' });
    }
  }
  let y = 46;
  function ensure(height: number) { if (y + height > bottom) { pdf.addPage(); frame(); y = 46; } }
  function paragraph(text: string, options: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number; indent?: number; serif?: boolean } = {}) {
    const size = options.size ?? 9.5;
    pdf.setFont(options.serif ? RH_FONTS.pdfDisplay : RH_FONTS.pdfText, options.bold ? 'bold' : 'normal'); pdf.setFontSize(size);
    pdf.setTextColor(...(options.color ?? [35, 39, 48]));
    const lines = pdf.splitTextToSize(pdfText(text), usable - (options.indent ?? 0)) as string[];
    const lineHeight = size * 0.45;
    for (const line of lines) { ensure(lineHeight); pdf.text(line, margin + (options.indent ?? 0), y); y += lineHeight; }
    y += options.gap ?? 2;
  }

  frame();
  const person = report.collaborator;
  pdf.setTextColor(...hexToRgb(RH_PALETTE.ink)); pdf.setFont(RH_FONTS.pdfDisplay, 'bold'); pdf.setFontSize(17);
  pdf.text('Rapport d’activité mensuel', margin, y); y += 6;
  pdf.setFillColor(...hexToRgb(RH_PALETTE.red)); pdf.rect(margin, y, 16, 1.1, 'F'); y += 9;
  paragraph(`${monthLabel(report.month).replace(/^./, (c) => c.toUpperCase())} · ${person.firstName} ${person.lastName}`, { size: 12, bold: true, color: hexToRgb(RH_PALETTE.navy), gap: 1.2, serif: true });
  paragraph(`${person.jobTitle} · ${person.team}`, { size: 8.6, color: hexToRgb(RH_PALETTE.muted), gap: 1 });
  paragraph(official
    ? `${MONTHLY_REPORT_STATUS_LABELS[report.status]} par la Direction le ${frDate(report.validatedAt)}`
    : 'Brouillon en cours de revue', { size: 8.2, color: hexToRgb(RH_PALETTE.muted), gap: 4 });

  const facts = report.analysis.faits;
  const tiles: Array<[string, string]> = [
    ['Jours attendus (indicatif)', shown(facts.joursAttendus)],
    ['Prestations effectuées', shown(facts.prestationsEffectuees)],
    ['Déclarations validées', shown(facts.declarationsValidees)],
    ['Pointages complets', shown(facts.pointagesComplets)],
    ['Absences approuvées', shown(facts.absencesApprouvees)],
    report.analysis.grille?.youtube === false
      ? ['Vidéos en attente de validation', shown(facts.youtube.contributionsEnAttente)]
      : ['Vidéos YouTube validées', shown(facts.youtube.contributionsValidees)],
  ];
  if (!report.analysis.grille) tiles[5] = ['Vidéos en attente de validation', shown(facts.youtube.contributionsEnAttente)];
  ensure(24);
  const tileW = usable / 3;
  tiles.forEach(([label, value], index) => {
    const x = margin + (index % 3) * tileW; const top = y + Math.floor(index / 3) * 11;
    pdf.setDrawColor(...hexToRgb(RH_PALETTE.line)); pdf.setFillColor(...hexToRgb(RH_PALETTE.wash)); pdf.rect(x, top, tileW - 2, 9.5, 'FD');
    pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(6.2); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
    pdf.text(pdfText(label).toUpperCase(), x + 2, top + 3.6);
    pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(9.5); pdf.setTextColor(...hexToRgb(RH_PALETTE.ink));
    pdf.text(pdfText(value), x + 2, top + 8);
  });
  y += 30;

  for (const block of stripReportCaveats(report.reportText).split(/\n+/)) {
    const line = block.trim();
    if (!line) continue;
    if (SECTION_TITLES.has(line.toLocaleLowerCase('fr').replace(/[:.]$/, ''))) { y += 3.2; ensure(14); paragraph(line, { size: 12.5, bold: true, color: hexToRgb(RH_PALETTE.navy), gap: 1.8, serif: true }); }
    else paragraph(line, { gap: 2.2 });
  }

  const grid = reportGrid(report);
  if (!grid) {
    y += 3; ensure(20);
    paragraph('Appréciation du mois', { size: 11.5, bold: true, color: hexToRgb(RH_PALETTE.navy), gap: 2, serif: true });
    paragraph('La rémunération de ce mois ne fait pas l’objet d’une grille chiffrée : elle est arrêtée par la Direction et le paiement est traité séparément par le service Finance.', { size: 9, gap: 2 });
  } else {
  y += 3; ensure(30);
  paragraph('Évaluation mensuelle', { size: 11.5, bold: true, color: hexToRgb(RH_PALETTE.navy), gap: 2, serif: true });
  const col = [62, 22, usable - 84];
  const headerRow = ['Composante', 'Note', 'Justification'];
  pdf.setFillColor(...hexToRgb(RH_PALETTE.navy)); pdf.rect(margin, y, usable, 7, 'F');
  pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(7.6); pdf.setTextColor(255);
  headerRow.forEach((label, index) => pdf.text(label, margin + col.slice(0, index).reduce((a, b) => a + b, 0) + 2, y + 4.8));
  y += 7;
  for (const { key, label } of grid.components) {
    const component = report.analysis.evaluation.composantes.find((item) => item.cle === key);
    const max = component?.pointsMax ?? 0;
    const score = report.scores?.[key];
    const cells = [label, typeof score === 'number' ? `${score} / ${max}` : `— / ${max}`, report.scoreNotes?.[key] || 'Non renseignée.'];
    pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(8);
    const wrapped = cells.map((cell, index) => (pdf.splitTextToSize(pdfText(cell), col[index] - 4) as string[]).slice(0, 8));
    const rowH = Math.max(7, ...wrapped.map((lines) => lines.length * 3.6 + 3));
    ensure(rowH);
    let x = margin;
    wrapped.forEach((lines, index) => {
      pdf.setDrawColor(...hexToRgb(RH_PALETTE.line)); pdf.setFillColor(255, 255, 255); pdf.rect(x, y, col[index], rowH, 'FD');
      pdf.setTextColor(...hexToRgb(index === 1 ? RH_PALETTE.red : RH_PALETTE.body)); pdf.setFont(RH_FONTS.pdfText, index === 1 ? 'bold' : 'normal');
      pdf.text(lines, x + 2, y + 4.5);
      x += col[index];
    });
    y += rowH;
  }
  y += 5;
  const totalMax = report.analysis.evaluation.totalMax;
  // Un brouillon n'a pas encore de colonne total : le calculer à partir des notes saisies.
  const effectiveTotal = report.total ?? totalForGrid(grid, report.scores ?? null);
  const effectiveAmount = report.amountMinor ?? (effectiveTotal !== null ? amountForScore(grid, effectiveTotal) : null);
  const payLabel = grid.rate.kind === 'cap' ? 'Plafond contractuel' : 'Barème contractuel';
  const payValue = effectiveAmount !== null
    ? `${minorToDecimal(effectiveAmount).replace('.', ',')} ${report.currency ?? grid.currency}`
    : 'à arrêter par la Direction';
  ensure(26);
  pdf.setFillColor(...hexToRgb(RH_PALETTE.wash)); pdf.setDrawColor(...hexToRgb(RH_PALETTE.line));
  pdf.roundedRect(margin, y, usable, 19, 2, 2, 'FD');
  pdf.setFillColor(...hexToRgb(RH_PALETTE.red)); pdf.rect(margin, y, 1.4, 19, 'F');
  const half = usable / 2;
  pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(6.2); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
  pdf.text('NOTE TOTALE', margin + 6, y + 5.5);
  pdf.text('RÉMUNÉRATION', margin + half + 4, y + 5.5);
  pdf.setFont(RH_FONTS.pdfDisplay, 'bold'); pdf.setFontSize(15); pdf.setTextColor(...hexToRgb(RH_PALETTE.ink));
  pdf.text(effectiveTotal !== null ? `${effectiveTotal} / ${totalMax}` : 'Non arrêtée', margin + 6, y + 12.5);
  pdf.setTextColor(...hexToRgb(RH_PALETTE.red));
  pdf.text(pdfText(payValue), margin + half + 4, y + 12.5);
  pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(6.4); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
  pdf.text(payLabel, margin + half + 4, y + 16.5);
  if (effectiveAmount === null) pdf.text('Montant à arrêter par la Direction.', margin + 6, y + 16.5);
  y += 24;
  }
  if (official && (seal || signature)) {
    ensure(34);
    const signX = width - margin - 82;
    if (seal) image(seal, signX + 34, y - 1, 38, 22);
    if (signature) image(signature, signX + 6, y + 6, 42, 12);
    pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(6.4); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
    pdf.text('Signature et sceau de l’entreprise', signX + 6, y + 29);
    y += 34;
  }
  y += 2;
  paragraph('Le paiement est traité séparément par le service Finance. En cas d’erreur ou d’omission, la contestation se fait dans l’espace RH, rubrique Contestations, dans les cinq jours ouvrables suivant la remise.', { size: 7.8, color: hexToRgb(RH_PALETTE.muted) });

  const { sha256, sealed } = reportPdfProof(report);
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page); pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted)); pdf.setFontSize(6.8);
    pdf.text(`Page ${page}/${pages}`, width - margin, 291, { align: 'right' });
    if (sealed) {
      pdf.setTextColor(150); pdf.setFontSize(5.5);
      pdf.text(`${PDF_PROOF_PREFIX}${sha256}`, margin, 291);
    }
  }
  return pdf.output('blob');
}
