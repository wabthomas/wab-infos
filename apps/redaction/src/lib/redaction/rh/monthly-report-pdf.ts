import { loadRhBranding } from './record-sheet-pdf';
import { RH_PALETTE, RH_FONTS, hexToRgb } from './rh-charte';
import { minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, PDF_PROOF_PREFIX, reportContentHash, reportDocumentHash, reportGrid, stripReportCaveats, totalForGrid, type MonthlyReportRecord } from './monthly-report';
import { amountForScore } from './score-grids';

const SECTION_TITLES = new Set([
  'synthèse',
  'activités du mois',
  'présence et absences',
  'performances numériques',
  'évaluation du mois',
  'appréciation du mois',
  'à vérifier ou à compléter',
  'objet',
]);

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
const shown = (value: number | string | null) => value === null ? 'Non comm.' : String(value);

/**
 * Le sceau est apposé sur tout rapport validé ou envoyé dont le contenu correspond
 * à la preuve enregistrée (ou lors du premier envoi avant scellement initial).
 */
export function reportPdfProof(report: MonthlyReportRecord): { sha256: string; sealed: boolean } {
  const expected = reportDocumentHash(report);
  const stored = report.documentProof;
  const official = report.status === 'validated' || report.status === 'sent';
  const matchesStored = !stored || !stored.contentSha256 || stored.contentSha256 === reportContentHash(report);
  return { sha256: expected, sealed: official && matchesStored };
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
  const width = 210, margin = 15, usable = width - margin * 2, bottom = 264;
  const { settings, header, footer, seal, signature } = brand;
  const official = report.status === 'validated' || report.status === 'sent';
  const shortRef = `#${report.id.slice(0, 8).toUpperCase()}`;

  function image(img: { data: string; width: number; height: number } | null | undefined, x: number, y: number, maxW: number, maxH: number) {
    if (!img) return;
    const ratio = Math.min(maxW / img.width, maxH / img.height);
    pdf.addImage(img.data, img.data.startsWith('data:image/png') ? 'PNG' : 'JPEG', x, y, img.width * ratio, img.height * ratio, undefined, 'FAST');
  }
  function frame() {
    pdf.setFillColor(255, 255, 255); pdf.rect(0, 0, width, 28, 'F');
    pdf.setFillColor(...hexToRgb(RH_PALETTE.red)); pdf.rect(0, 27, width, 1, 'F');
    image(header, margin, 5.5, 42, 16);
    const headingX = header ? 62 : margin;
    pdf.setTextColor(...hexToRgb(RH_PALETTE.ink));
    pdf.setFont(RH_FONTS.pdfDisplay, 'bold'); pdf.setFontSize(11);
    pdf.text(pdf.splitTextToSize(pdfText(settings.companyName || 'Wab-infos'), width - headingX - margin - 42).slice(0, 1), headingX, 13.5);
    pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(7.5);
    pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
    pdf.text(pdf.splitTextToSize(pdfText(settings.documentHeader || 'Ressources humaines · Rapport mensuel'), width - headingX - margin - 42).slice(0, 1), headingX, 19.5);
    pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(...hexToRgb(RH_PALETTE.navy));
    pdf.text(pdfText(`${monthLabel(report.month).toUpperCase()} · ${shortRef}`), width - margin, 13.5, { align: 'right' });
    pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(7); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
    pdf.text(official ? 'Document officiel RH' : 'Brouillon interne', width - margin, 19.5, { align: 'right' });

    pdf.setDrawColor(...hexToRgb(RH_PALETTE.line)); pdf.line(margin, 270, width - margin, 270);
    image(footer, margin, 272.5, 40, 9.5);
    const footX = footer ? 59 : margin;
    pdf.setTextColor(...hexToRgb(RH_PALETTE.muted)); pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(6.8);
    pdf.text(pdf.splitTextToSize(pdfText(settings.documentFooter || 'Document émis par Wab-infos.'), width - margin - footX).slice(0, 1), footX, 276.5);
    pdf.text(pdf.splitTextToSize(pdfText([settings.companyAddress, settings.companyPhone, settings.companyEmail].filter(Boolean).join(' · ')), width - margin - footX).slice(0, 1), footX, 281.5);
    if (!official) {
      pdf.setFillColor(...hexToRgb(RH_PALETTE.amberWash)); pdf.setDrawColor(...hexToRgb(RH_PALETTE.amberLine));
      pdf.roundedRect(width - margin - 58, 31.5, 58, 6.2, 1.4, 1.4, 'FD');
      pdf.setTextColor(...hexToRgb(RH_PALETTE.amberText)); pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(6.3);
      pdf.text('BROUILLON · NE PAS TRANSMETTRE', width - margin - 29, 35.7, { align: 'center' });
    }
  }
  let y = 39;
  function ensure(height: number): boolean {
    if (y + height > bottom) { pdf.addPage(); frame(); y = 39; return true; }
    return false;
  }
  function heading(title: string) {
    y += 2;
    ensure(12);
    pdf.setFont(RH_FONTS.pdfDisplay, 'bold'); pdf.setFontSize(11.5);
    pdf.setTextColor(...hexToRgb(RH_PALETTE.navy));
    pdf.text(pdfText(title), margin, y);
    y += 1.6;
    pdf.setDrawColor(...hexToRgb(RH_PALETTE.line)); pdf.line(margin, y, margin + 28, y);
    y += 4.2;
  }
  function paragraph(text: string, options: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number; indent?: number; serif?: boolean } = {}) {
    const size = options.size ?? 10;
    pdf.setFont(options.serif ? RH_FONTS.pdfDisplay : RH_FONTS.pdfText, options.bold ? 'bold' : 'normal'); pdf.setFontSize(size);
    pdf.setTextColor(...(options.color ?? hexToRgb(RH_PALETTE.body)));
    const lines = pdf.splitTextToSize(pdfText(text), usable - (options.indent ?? 0)) as string[];
    const lineHeight = size * 0.44;
    for (const line of lines) { ensure(lineHeight); pdf.text(line, margin + (options.indent ?? 0), y); y += lineHeight; }
    y += options.gap ?? 2;
  }

  frame();
  const person = report.collaborator;
  pdf.setTextColor(...hexToRgb(RH_PALETTE.ink)); pdf.setFont(RH_FONTS.pdfDisplay, 'bold'); pdf.setFontSize(15);
  pdf.text('Rapport d’activité mensuel', margin, y); y += 4;
  pdf.setFillColor(...hexToRgb(RH_PALETTE.red)); pdf.rect(margin, y, 14, 1, 'F'); y += 6;
  paragraph(`${monthLabel(report.month).replace(/^./, (c) => c.toUpperCase())} · ${person.firstName} ${person.lastName}`, { size: 11, bold: true, color: hexToRgb(RH_PALETTE.navy), gap: 1, serif: true });
  paragraph(`${person.jobTitle} · ${person.team} · ${official ? `${MONTHLY_REPORT_STATUS_LABELS[report.status]} le ${frDate(report.validatedAt)}` : 'Brouillon en cours de revue'}`, { size: 9, color: hexToRgb(RH_PALETTE.muted), gap: 4 });

  const facts = report.analysis.faits;
  const tiles: Array<[string, string]> = [
    ['Jours attendus', shown(facts.joursAttendus)],
    ['Prestations réalisées', shown(facts.prestationsEffectuees)],
    ['Déclarations validées', shown(facts.declarationsValidees)],
    ['Pointages complets', shown(facts.pointagesComplets)],
    ['Absences approuvées', shown(facts.absencesApprouvees)],
    report.analysis.grille?.youtube === false
      ? ['Vidéos à vérifier', shown(facts.youtube.contributionsEnAttente)]
      : ['Vidéos YouTube validées', shown(facts.youtube.contributionsValidees)],
  ];
  if (!report.analysis.grille) tiles[5] = ['Vidéos à vérifier', shown(facts.youtube.contributionsEnAttente)];
  ensure(26);
  const gapX = 2.5;
  const tileW = (usable - gapX * 2) / 3;
  tiles.forEach(([label, value], index) => {
    const colIdx = index % 3;
    const rowIdx = Math.floor(index / 3);
    const x = margin + colIdx * (tileW + gapX);
    const top = y + rowIdx * 12;
    pdf.setDrawColor(...hexToRgb(RH_PALETTE.line)); pdf.setFillColor(...hexToRgb(RH_PALETTE.wash));
    pdf.roundedRect(x, top, tileW, 10.5, 1.5, 1.5, 'FD');
    pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(6.6); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
    pdf.text(pdfText(label).toUpperCase(), x + 2.5, top + 3.8);
    pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(10); pdf.setTextColor(...hexToRgb(RH_PALETTE.ink));
    pdf.text(pdfText(value), x + 2.5, top + 8.5);
  });
  y += 27;

  for (const block of stripReportCaveats(report.reportText).split(/\n+/)) {
    const line = block.trim();
    if (!line) continue;
    if (SECTION_TITLES.has(line.toLocaleLowerCase('fr').replace(/[:.]$/, ''))) {
      heading(line);
    } else {
      paragraph(line, { size: 9.8, gap: 2.2 });
    }
  }

  const grid = reportGrid(report);
  if (!grid) {
    heading('Appréciation et rémunération');
    paragraph('La rémunération de ce mois ne relève pas d’une grille chiffrée : elle est arrêtée par la Direction et réglée par le service Finance.', { size: 9.5, gap: 2.5 });
  } else {
    y += 1.5;
    ensure(24);
    heading('Évaluation mensuelle');
    const col = [54, 22, usable - 76];
    const headerRow = ['Composante', 'Note', 'Justification'];
    const drawTableHeader = () => {
      pdf.setFillColor(...hexToRgb(RH_PALETTE.navy)); pdf.rect(margin, y, usable, 7.5, 'F');
      pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(8.2); pdf.setTextColor(255);
      headerRow.forEach((label, index) => pdf.text(label, margin + col.slice(0, index).reduce((a, b) => a + b, 0) + 2.5, y + 5));
      y += 7.5;
    };
    drawTableHeader();
    grid.components.forEach(({ key, label }, rowIndex) => {
      const component = report.analysis.evaluation.composantes.find((item) => item.cle === key);
      const max = component?.pointsMax ?? 0;
      const score = report.scores?.[key];
      const cells = [label, typeof score === 'number' ? `${score} / ${max}` : `— / ${max}`, report.scoreNotes?.[key] || 'Non renseignée.'];
      pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(8.6);
      const wrapped = cells.map((cell, index) => (pdf.splitTextToSize(pdfText(cell), col[index] - 5) as string[]).slice(0, 20));
      const rowH = Math.max(8, ...wrapped.map((lines) => lines.length * 3.8 + 3.2));
      if (ensure(rowH)) drawTableHeader();
      let x = margin;
      wrapped.forEach((lines, index) => {
        pdf.setDrawColor(...hexToRgb(RH_PALETTE.line));
        pdf.setFillColor(...(rowIndex % 2 === 1 ? hexToRgb(RH_PALETTE.wash) : [255, 255, 255] as [number, number, number]));
        pdf.rect(x, y, col[index], rowH, 'FD');
        pdf.setTextColor(...hexToRgb(index === 1 ? RH_PALETTE.red : RH_PALETTE.body));
        pdf.setFont(RH_FONTS.pdfText, index === 1 || index === 0 ? 'bold' : 'normal');
        pdf.text(lines, x + 2.5, y + 4.8);
        x += col[index];
      });
      y += rowH;
    });
    y += 4;
    const totalMax = report.analysis.evaluation.totalMax;
    const effectiveTotal = report.total ?? totalForGrid(grid, report.scores ?? null);
    const effectiveAmount = report.amountMinor ?? (effectiveTotal !== null ? amountForScore(grid, effectiveTotal) : null);
    const payLabel = grid.rate.kind === 'cap' ? 'Plafond contractuel' : 'Barème contractuel';
    const payValue = effectiveAmount !== null
      ? `${minorToDecimal(effectiveAmount).replace('.', ',')} ${report.currency ?? grid.currency}`
      : 'À arrêter par la Direction';
    ensure(25);
    pdf.setFillColor(...hexToRgb(RH_PALETTE.wash)); pdf.setDrawColor(...hexToRgb(RH_PALETTE.line));
    pdf.roundedRect(margin, y, usable, 21, 2, 2, 'FD');
    pdf.setFillColor(...hexToRgb(RH_PALETTE.red)); pdf.rect(margin, y, 1.5, 21, 'F');
    const half = usable / 2;
    pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
    pdf.text('NOTE TOTALE', margin + 6, y + 5.5);
    pdf.text('RÉMUNÉRATION RETENUE', margin + half + 5, y + 5.5);
    pdf.setFont(RH_FONTS.pdfDisplay, 'bold'); pdf.setFontSize(15); pdf.setTextColor(...hexToRgb(RH_PALETTE.ink));
    pdf.text(effectiveTotal !== null ? `${effectiveTotal} / ${totalMax}` : 'Non arrêtée', margin + 6, y + 13);
    pdf.setTextColor(...hexToRgb(RH_PALETTE.red));
    pdf.text(pdfText(payValue), margin + half + 5, y + 13);
    pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
    pdf.text(payLabel, margin + half + 5, y + 17.8);
    if (effectiveAmount === null) pdf.text('Montant à arrêter par la Direction.', margin + 6, y + 17.8);
    y += 24;
  }

  if (official) {
    ensure(40);
    const boxW = 84;
    const blockX = width - margin - boxW;
    pdf.setDrawColor(...hexToRgb(RH_PALETTE.line)); pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(blockX, y, boxW, 35, 2, 2, 'FD');
    pdf.setFont(RH_FONTS.pdfText, 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(...hexToRgb(RH_PALETTE.navy));
    pdf.text('Pour la Direction', blockX + 4, y + 5);
    if (settings.directorName) {
      pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setFontSize(7.2); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted));
      pdf.text(pdfText(settings.directorName), blockX + 4, y + 9.2);
    }
    if (seal) image(seal, blockX + 4, y + 11, 34, 21);
    if (signature) image(signature, blockX + 42, y + 12, 38, 20);
    y += 38;
  }

  const { sha256, sealed } = reportPdfProof(report);
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page); pdf.setFont(RH_FONTS.pdfText, 'normal'); pdf.setTextColor(...hexToRgb(RH_PALETTE.muted)); pdf.setFontSize(6.8);
    pdf.text(`Page ${page}/${pages}`, width - margin, 289, { align: 'right' });
    if (sealed) {
      pdf.setTextColor(150); pdf.setFontSize(5.5);
      pdf.text(`${PDF_PROOF_PREFIX}${sha256}`, margin, 289);
    }
  }
  return pdf.output('blob');
}
