import { loadRhBranding } from './record-sheet-pdf';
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
  const { settings, header, footer } = brand;
  const official = report.status === 'validated' || report.status === 'sent';

  function image(img: { data: string; width: number; height: number } | null | undefined, x: number, y: number, maxW: number, maxH: number) {
    if (!img) return;
    const ratio = Math.min(maxW / img.width, maxH / img.height);
    pdf.addImage(img.data, 'JPEG', x, y, img.width * ratio, img.height * ratio, undefined, 'FAST');
  }
  function frame() {
    pdf.setFillColor(23, 29, 43); pdf.rect(0, 0, width, 34, 'F');
    image(header, margin, 6, 52, 19);
    const headingX = header ? 74 : margin;
    pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10);
    pdf.text(pdf.splitTextToSize(pdfText(settings.companyName || 'Wab-infos'), width - headingX - margin).slice(0, 1), headingX, 15);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8);
    pdf.text(pdf.splitTextToSize(pdfText(settings.documentHeader || 'Ressources humaines'), width - headingX - margin).slice(0, 2), headingX, 22);
    pdf.setDrawColor(215); pdf.line(margin, 270, width - margin, 270);
    image(footer, margin, 273, 46, 11);
    const footX = footer ? 66 : margin;
    pdf.setTextColor(100); pdf.setFontSize(7);
    pdf.text(pdf.splitTextToSize(pdfText(settings.documentFooter || 'Document émis par Wab-infos.'), width - margin - footX).slice(0, 2), footX, 277);
    pdf.text(pdf.splitTextToSize(pdfText([settings.companyAddress, settings.companyPhone, settings.companyEmail].filter(Boolean).join(' · ')), width - margin - footX).slice(0, 1), footX, 286);
    if (!official) {
      pdf.setTextColor(200, 40, 40); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9);
      pdf.text('BROUILLON — NON VALIDÉ, NE PAS TRANSMETTRE', width - margin, 40, { align: 'right' });
    }
  }
  let y = 46;
  function ensure(height: number) { if (y + height > bottom) { pdf.addPage(); frame(); y = 46; } }
  function paragraph(text: string, options: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number; indent?: number } = {}) {
    const size = options.size ?? 9.5;
    pdf.setFont('helvetica', options.bold ? 'bold' : 'normal'); pdf.setFontSize(size);
    pdf.setTextColor(...(options.color ?? [35, 39, 48]));
    const lines = pdf.splitTextToSize(pdfText(text), usable - (options.indent ?? 0)) as string[];
    const lineHeight = size * 0.45;
    for (const line of lines) { ensure(lineHeight); pdf.text(line, margin + (options.indent ?? 0), y); y += lineHeight; }
    y += options.gap ?? 2;
  }

  frame();
  const person = report.collaborator;
  pdf.setTextColor(25, 29, 42); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15);
  pdf.text('RAPPORT D\'ACTIVITÉ MENSUEL', margin, y); y += 7;
  paragraph(`${monthLabel(report.month).replace(/^./, (c) => c.toUpperCase())} · ${person.firstName} ${person.lastName} · ${person.jobTitle} · ${person.team}`, { size: 10.5, bold: true, gap: 1 });
  paragraph(official
    ? `Statut : ${MONTHLY_REPORT_STATUS_LABELS[report.status]} · validé par la Direction le ${frDate(report.validatedAt)}`
    : 'Statut : brouillon en cours de revue', { size: 8.5, color: [100, 100, 110], gap: 4 });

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
    pdf.setDrawColor(225); pdf.setFillColor(247, 248, 250); pdf.rect(x, top, tileW - 2, 9.5, 'FD');
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); pdf.setTextColor(100);
    pdf.text(pdfText(label), x + 2, top + 3.6);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.5); pdf.setTextColor(25, 29, 42);
    pdf.text(pdfText(value), x + 2, top + 8);
  });
  y += 26;

  for (const block of stripReportCaveats(report.reportText).split(/\n+/)) {
    const line = block.trim();
    if (!line) continue;
    if (SECTION_TITLES.has(line.toLocaleLowerCase('fr').replace(/[:.]$/, ''))) { y += 1.5; ensure(12); paragraph(line, { size: 11, bold: true, color: [23, 29, 43], gap: 1.5 }); }
    else paragraph(line, { gap: 2.2 });
  }

  const grid = reportGrid(report);
  if (!grid) {
    y += 3; ensure(20);
    paragraph('Appréciation du mois', { size: 11, bold: true, color: [23, 29, 43], gap: 2 });
    paragraph('La rémunération de ce mois ne fait pas l’objet d’une grille chiffrée : elle est arrêtée par la Direction et le paiement est traité séparément par le service Finance.', { size: 9, gap: 2 });
  } else {
  y += 3; ensure(30);
  paragraph('Évaluation mensuelle', { size: 11, bold: true, color: [23, 29, 43], gap: 2 });
  const col = [62, 22, usable - 84];
  const headerRow = ['Composante', 'Note', 'Justification'];
  pdf.setFillColor(34, 39, 51); pdf.rect(margin, y, usable, 7, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.setTextColor(255);
  headerRow.forEach((label, index) => pdf.text(label, margin + col.slice(0, index).reduce((a, b) => a + b, 0) + 2, y + 4.8));
  y += 7;
  for (const { key, label } of grid.components) {
    const component = report.analysis.evaluation.composantes.find((item) => item.cle === key);
    const max = component?.pointsMax ?? 0;
    const score = report.scores?.[key];
    const cells = [label, typeof score === 'number' ? `${score} / ${max}` : `— / ${max}`, report.scoreNotes?.[key] || 'Non renseignée.'];
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8);
    const wrapped = cells.map((cell, index) => (pdf.splitTextToSize(pdfText(cell), col[index] - 4) as string[]).slice(0, 8));
    const rowH = Math.max(7, ...wrapped.map((lines) => lines.length * 3.6 + 3));
    ensure(rowH);
    let x = margin;
    wrapped.forEach((lines, index) => {
      pdf.setDrawColor(220); pdf.setFillColor(255, 255, 255); pdf.rect(x, y, col[index], rowH, 'FD');
      pdf.setTextColor(35, 39, 48); pdf.setFont('helvetica', index === 1 ? 'bold' : 'normal');
      pdf.text(lines, x + 2, y + 4.5);
      x += col[index];
    });
    y += rowH;
  }
  y += 4;
  const totalMax = report.analysis.evaluation.totalMax;
  // Un brouillon n'a pas encore de colonne total : le calculer à partir des notes saisies.
  const effectiveTotal = report.total ?? totalForGrid(grid, report.scores ?? null);
  const effectiveAmount = report.amountMinor ?? (effectiveTotal !== null ? amountForScore(grid, effectiveTotal) : null);
  paragraph(`Note totale : ${effectiveTotal !== null ? `${effectiveTotal} / ${totalMax}` : 'non arrêtée'}`, { size: 10.5, bold: true, gap: 1.5 });
  if (effectiveAmount !== null) {
    paragraph(`${grid.rate.kind === 'cap' ? 'Rémunération mensuelle selon le plafond contractuel' : 'Rémunération variable selon le barème contractuel'} : ${minorToDecimal(effectiveAmount).replace('.', ',')} ${grid.currency}`, { size: 10.5, bold: true, gap: 1.5 });
  } else {
    paragraph('Rémunération variable : montant à arrêter par la Direction.', { size: 9.5, gap: 1.5 });
  }
  }
  y += 2;
  paragraph('Le paiement est traité séparément par le service Finance. Ce rapport s\'appuie sur les enregistrements de Wab-Redaction ; en cas d\'erreur ou d\'omission, vous pouvez formuler une contestation depuis votre espace RH (rubrique Contestations) dans un délai de cinq jours ouvrables suivant sa remise.', { size: 8, color: [95, 95, 105] });

  const { sha256, sealed } = reportPdfProof(report);
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(130); pdf.setFontSize(7);
    pdf.text(`Rapport ${report.month} · Page ${page}/${pages}`, width - margin, 292, { align: 'right' });
    if (sealed) {
      pdf.setTextColor(150); pdf.setFontSize(5.5);
      pdf.text(`${PDF_PROOF_PREFIX}${sha256}`, margin, 292);
    }
  }
  return pdf.output('blob');
}
