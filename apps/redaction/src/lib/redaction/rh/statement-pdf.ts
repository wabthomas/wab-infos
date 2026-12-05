import type { OrganizationSettings } from './organization';
import { monthName, type StatementMovement, type StatementSnapshot, type StatementWithdrawal, type StatementCurrencyTotal } from './statement';
import { formatMinorUnits } from './money';

export interface StatementBranding {
  settings: OrganizationSettings;
  header?: string | null;
  footer?: string | null;
  logo?: string | null;
  seal?: string | null;
  signature?: string | null;
  signatoryName?: string | null;
  signatoryTitle?: string | null;
}

export interface StatementPerson {
  firstName: string;
  lastName: string;
  jobTitle: string | null;
  team: string | null;
}

export interface StatementDocument {
  person: StatementPerson;
  snapshot: StatementSnapshot;
  branding: StatementBranding;
  reference: string;
}

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 16;
const CONTENT_BOTTOM = 258;

const statusLabels: Record<string, string> = {
  pending: 'En attente',
  approved: 'Approuvée',
  rejected: 'Refusée',
  cancelled: 'Annulée',
  paid: 'Payée',
};

const methodLabels: Record<string, string> = {
  mobile_money: 'Mobile Money',
  virement: 'Virement',
  especes: 'Espèces',
  autre: 'Autre',
};

function plain(value: string): string {
  return value
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/\u2026/g, '...')
    .replace(/[^\n\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u20ac\u2022]/g, '');
}

function money(minor: string, currency: 'USD' | 'CDF'): string {
  return formatMinorUnits(BigInt(minor), currency);
}

function signed(minor: string, currency: 'USD' | 'CDF', direction: 'credit' | 'debit'): string {
  return `${direction === 'credit' ? '+' : '\u2212'} ${money(minor, currency)}`;
}

function frenchDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return `${day === 1 ? '1er' : day} ${monthName(`${value.slice(0, 4)}-${String(month).padStart(2, '0')}`).split(' ')[0]} ${year}`;
}

function fileStamp(value: string): string {
  return value.slice(0, 10).split('-').reverse().join('');
}

function dayBefore(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export async function buildStatementPdf(doc: StatementDocument, today: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const { snapshot, person, branding } = doc;
  const settings = branding.settings;
  const usable = PAGE_WIDTH - MARGIN * 2;

  function image(source: string | null | undefined, x: number, y: number, maxWidth: number, maxHeight: number) {
    if (!source || !source.startsWith('data:image/')) return;
    const format = source.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    try {
      const properties = pdf.getImageProperties(source);
      const ratio = Math.min(maxWidth / properties.width, maxHeight / properties.height);
      pdf.addImage(source, format, x, y, properties.width * ratio, properties.height * ratio, undefined, 'FAST');
    } catch {
      return;
    }
  }

  function frame() {
    pdf.setFillColor(18, 28, 48);
    pdf.rect(0, 0, PAGE_WIDTH, 28, 'F');
    pdf.setFillColor(37, 99, 165);
    pdf.rect(0, 28, PAGE_WIDTH, 1.1, 'F');
    image(branding.header, MARGIN, 4.5, 48, 17);
    if (!branding.header) image(branding.logo, MARGIN, 5, 18, 18);
    const hasMark = Boolean(branding.header || branding.logo);
    const textX = hasMark ? 72 : MARGIN;
    pdf.setTextColor(255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text(pdf.splitTextToSize(plain(settings.companyName || 'Wab-infos'), PAGE_WIDTH - textX - MARGIN).slice(0, 2), textX, 11.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(196, 214, 236);
    pdf.text(pdf.splitTextToSize(plain(settings.documentHeader || 'Ressources humaines'), PAGE_WIDTH - textX - MARGIN).slice(0, 2), textX, 17.5);
    pdf.setTextColor(255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text('RELEVÉ DE COMPTE', PAGE_WIDTH - MARGIN, 11.5, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(196, 214, 236);
    pdf.text(doc.reference, PAGE_WIDTH - MARGIN, 17.5, { align: 'right' });
    if (settings.companyTaxId || settings.companyRegistration) {
      pdf.setFontSize(6.4);
      pdf.text([settings.companyTaxId ? `ID.NAT ${settings.companyTaxId}` : '', settings.companyRegistration ? `RCCM ${settings.companyRegistration}` : ''].filter(Boolean).join(' · '), PAGE_WIDTH - MARGIN, 22.5, { align: 'right' });
    }

    pdf.setDrawColor(219, 225, 234);
    pdf.line(MARGIN, 274, PAGE_WIDTH - MARGIN, 274);
    image(branding.footer, MARGIN, 277, 46, 10);
    if (!branding.footer) image(branding.logo, MARGIN, 277, 12, 10);
    const footX = branding.footer || branding.logo ? 62 : MARGIN;
    pdf.setTextColor(112);
    pdf.setFontSize(6.8);
    pdf.text(
      pdf.splitTextToSize(plain(settings.documentFooter || 'Document émis par Wab-infos. Aucun transfert automatique n\'est effectué par la plateforme.'), PAGE_WIDTH - MARGIN - footX).slice(0, 2),
      footX,
      280,
    );
    const contact = [
      settings.companyAddress,
      [settings.companyPhone, settings.companyEmail, settings.companyWebsite].filter(Boolean).join(' · '),
      [settings.companyTaxId ? `ID fiscal ${settings.companyTaxId}` : '', settings.companyRegistration ? `RCCM ${settings.companyRegistration}` : ''].filter(Boolean).join(' · '),
    ].filter(Boolean).join(' · ');
    pdf.text(pdf.splitTextToSize(plain(contact), PAGE_WIDTH - MARGIN - footX).slice(0, 2), footX, 285);
  }

  let y = 37;

  function ensure(height: number) {
    if (y + height <= CONTENT_BOTTOM) return;
    pdf.addPage();
    frame();
    y = 42;
  }

  function section(title: string, note?: string) {
    ensure(14);
    y += 1;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(22, 32, 52);
    pdf.text(title, MARGIN, y);
    if (note) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.6);
      pdf.setTextColor(118, 128, 142);
      pdf.text(note, MARGIN, y + 4);
      y += 4;
    }
    pdf.setDrawColor(224, 230, 238);
    pdf.line(MARGIN, y + 2.2, PAGE_WIDTH - MARGIN, y + 2.2);
    y += 6.2;
  }

  function emptyRow(text: string) {
    ensure(12);
    pdf.setFillColor(248, 249, 251);
    pdf.roundedRect(MARGIN, y - 3, usable, 10, 1.6, 1.6, 'F');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(120);
    pdf.text(plain(text), MARGIN + 3, y + 2.5);
    y += 12;
  }

  function tableHeader(columns: Array<{ label: string; x: number; align?: 'left' | 'right' }>) {
    ensure(8);
    pdf.setFillColor(235, 240, 247);
    pdf.rect(MARGIN, y - 4, usable, 7, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.9);
    pdf.setTextColor(62, 78, 99);
    for (const column of columns) pdf.text(column.label.toUpperCase(), column.x, y + 0.6, { align: column.align ?? 'left' });
    y += 7;
  }

  frame();

  pdf.setTextColor(18, 28, 48);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13.5);
  pdf.text('Relevé de compte', MARGIN, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(88, 98, 112);
  pdf.text(`Période : ${snapshot.label}  ·  Édité le ${frenchDate(today)}`, MARGIN, y + 6);
  y += 12;

  pdf.setFillColor(246, 248, 251);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(MARGIN, y, usable, 16, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(22, 32, 52);
  pdf.text(plain(`${person.firstName} ${person.lastName}`), MARGIN + 4, y + 6);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.8);
  pdf.setTextColor(96, 106, 120);
  pdf.text(plain([person.jobTitle, person.team].filter(Boolean).join(' · ') || 'Collaborateur'), MARGIN + 4, y + 10.8);
  pdf.text(plain(`Du ${frenchDate(snapshot.range.from)} au ${frenchDate(dayBefore(snapshot.range.to))} inclus`), MARGIN + 4, y + 14.6);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.4);
  pdf.setTextColor(37, 99, 165);
  pdf.text(doc.reference, PAGE_WIDTH - MARGIN - 4, y + 6, { align: 'right' });
  y += 21;

  section('Situation du compte', 'Ouverture, mouvements de la période et clôture, par devise.');
  for (const total of snapshot.totals) {
    ensure(total.opening === null ? 18 : 31);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.6);
    pdf.setTextColor(22, 32, 52);
    pdf.text(total.currency, MARGIN, y + 1);
    y += 5;
    const openingLabel = total.openingThroughMonth
      ? `Solde au 1er ${monthName(total.openingThroughMonth).split(' ')[0]}`
      : 'Solde d’ouverture';
    const rows: Array<[string, string, [number, number, number]]> = total.opening === null
      ? [['Solde d’ouverture', 'non établi · aucun solde initial enregistré', [146, 102, 26]]]
      : [
          [openingLabel, money(total.opening, total.currency), [60, 70, 84]],
          ['Rémunérations validées', `+ ${money(total.remunerationCredits, total.currency)}`, [30, 110, 70]],
          ['Ajustements créditeurs', `+ ${money(total.adjustmentCredits, total.currency)}`, [30, 110, 70]],
          ['Ajustements débiteurs', `− ${money(total.adjustmentDebits, total.currency)}`, [150, 60, 60]],
          ['Retraits payés', `− ${money(total.withdrawnPaid, total.currency)}`, [150, 60, 60]],
          ['Retraits en cours (non débités)', money(total.withdrawnReserved, total.currency), [100, 108, 120]],
          ['Solde de clôture', total.coveredBeyond ? `non établi · mouvement non couvert par l’ouverture` : money(total.closing as string, total.currency), total.coveredBeyond ? [146, 102, 26] : [22, 32, 52]],
        ];
    tableHeader([
      { label: 'Libellé', x: MARGIN + 3 },
      { label: 'Montant', x: PAGE_WIDTH - MARGIN - 3, align: 'right' },
    ]);
    for (const [label, value, color] of rows) {
      ensure(7);
      pdf.setFont('helvetica', label === 'Solde de clôture' || label === 'Solde d’ouverture' ? 'bold' : 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(...color);
      pdf.text(plain(label), MARGIN + 3, y);
      pdf.text(plain(value), PAGE_WIDTH - MARGIN - 3, y, { align: 'right' });
      y += 4.6;
    }
    y += 3;
  }

  section('Mouvements de la période', 'Rémunérations validées et ajustements de solde.');
  if (!snapshot.movements.length) emptyRow('Aucun mouvement enregistré sur la période.');
  else {
    tableHeader([
      { label: 'Date', x: MARGIN + 3 },
      { label: 'Nature', x: MARGIN + 32 },
      { label: 'Libellé', x: MARGIN + 62 },
      { label: 'Montant', x: PAGE_WIDTH - MARGIN - 3, align: 'right' },
    ]);
    for (const movement of snapshot.movements) {
      const label = pdf.splitTextToSize(plain(movement.label), 88).slice(0, 2) as string[];
      const height = Math.max(6.4, 3.7 + label.length * 3.3);
      ensure(height + 1);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.6);
      pdf.setTextColor(70, 80, 94);
      pdf.text(frenchDate(movement.date), MARGIN + 3, y);
      pdf.setTextColor(100, 110, 124);
      pdf.setFontSize(7);
      const nature = movement.kind === 'remuneration' ? `Rémunération ${monthName(movement.date.slice(0, 7))}` : 'Ajustement';
      pdf.text(pdf.splitTextToSize(plain(nature), 28).slice(0, 2) as string[], MARGIN + 32, y);
      pdf.setFontSize(7.6);
      pdf.setTextColor(36, 46, 60);
      pdf.text(label, MARGIN + 62, y);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(movement.direction === 'credit' ? 30 : 150, movement.direction === 'credit' ? 110 : 60, movement.direction === 'credit' ? 70 : 60);
      pdf.text(signed(movement.amountMinor, movement.currency, movement.direction), PAGE_WIDTH - MARGIN - 3, y, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.6);
      pdf.setTextColor(150);
      pdf.text(plain(movement.reference), MARGIN + 3, y + 3.4);
      pdf.setDrawColor(238, 242, 247);
      pdf.line(MARGIN, y + height - 1.5, PAGE_WIDTH - MARGIN, y + height - 1.5);
      y += height;
    }
    y += 2;
  }

  section('Retraits de la période', 'Demandes datées, y compris celles non encore payées.');
  if (!snapshot.withdrawals.length) emptyRow('Aucun retrait sur la période.');
  else {
    tableHeader([
      { label: 'Date', x: MARGIN + 3 },
      { label: 'Moyen', x: MARGIN + 32 },
      { label: 'Statut', x: MARGIN + 74 },
      { label: 'Montant', x: PAGE_WIDTH - MARGIN - 3, align: 'right' },
    ]);
    for (const withdrawal of snapshot.withdrawals) {
      ensure(10);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.6);
      pdf.setTextColor(70, 80, 94);
      pdf.text(frenchDate(withdrawal.date), MARGIN + 3, y);
      pdf.setTextColor(36, 46, 60);
      pdf.text(plain(methodLabels[withdrawal.method] ?? withdrawal.method), MARGIN + 32, y);
      pdf.setTextColor(100, 110, 124);
      pdf.text(plain(statusLabels[withdrawal.status] ?? withdrawal.status), MARGIN + 74, y);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(22, 32, 52);
      pdf.text(money(withdrawal.amountMinor, withdrawal.currency), PAGE_WIDTH - MARGIN - 3, y, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.6);
      pdf.setTextColor(150);
      pdf.text(plain(withdrawal.reference), MARGIN + 3, y + 3.4);
      pdf.setDrawColor(238, 242, 247);
      pdf.line(MARGIN, y + 4.8, PAGE_WIDTH - MARGIN, y + 4.8);
      y += 8.4;
    }
    y += 1.5;
  }

  const blockHeight = 38;
  if (y + blockHeight > CONTENT_BOTTOM) {
    pdf.addPage();
    frame();
    y = CONTENT_BOTTOM - blockHeight;
  }
  const blockTop = y;
  pdf.setFillColor(246, 249, 253);
  pdf.setDrawColor(206, 220, 236);
  pdf.roundedRect(MARGIN, blockTop, usable, blockHeight, 2, 2, 'FD');
  pdf.setDrawColor(206, 220, 236);
  pdf.line(MARGIN + 86, blockTop + 4, MARGIN + 86, blockTop + blockHeight - 4);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(37, 99, 165);
  pdf.text('ARRÊTÉ DU COMPTE', MARGIN + 4, blockTop + 6);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(88, 100, 116);
  pdf.text(
    pdf.splitTextToSize(
      plain('Seuls les montants validés figurent ici. Les retraits en attente ne réduisent pas le solde. Une rémunération n’est comptée qu’une fois.'),
      74,
    ).slice(0, 3) as string[],
    MARGIN + 4,
    blockTop + 10,
  );
  let totalLine = blockTop + 22;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.6);
  for (const total of snapshot.totals) {
    pdf.setTextColor(22, 32, 52);
    pdf.text(total.currency, MARGIN + 4, totalLine);
    pdf.setTextColor(total.closing === null ? 146 : 22, total.closing === null ? 102 : 32, total.closing === null ? 26 : 52);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.text(plain(total.closing === null ? 'clôture non établie' : money(total.closing, total.currency)), MARGIN + 40, totalLine, { align: 'right' });
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.6);
    totalLine += 4.6;
  }

  const signX = MARGIN + 90;
  const signWidth = usable - 94;
  image(branding.seal, signX + 14, blockTop + 1.5, 40, 22);
  image(branding.signature, signX + 6, blockTop + 10, 44, 13);
  pdf.setDrawColor(180, 192, 208);
  pdf.line(signX + 4, blockTop + 24, signX + signWidth, blockTop + 24);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.8);
  pdf.setTextColor(50, 62, 78);
  pdf.text(plain(branding.signatoryName || settings.directorName || 'Direction générale'), signX + 4, blockTop + 27.4);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.4);
  pdf.setTextColor(110, 122, 138);
  pdf.text(plain(branding.signatoryTitle || settings.directorTitle || 'Direction générale'), signX + 4, blockTop + 30.6);
  pdf.text('Signature et sceau de l’entreprise', signX + 4, blockTop + 33.8);
  pdf.text(`Édité le ${frenchDate(today)} · ${doc.reference}`, signX + 4, blockTop + 36.6);

  y = blockTop + blockHeight;

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(132);
    pdf.text(`Relevé ${snapshot.label} · ${doc.reference} · page ${page}/${pages}`, PAGE_WIDTH - MARGIN, 292, { align: 'right' });
  }
  return pdf.output('blob');
}

export function statementReference(snapshot: StatementSnapshot, collaboratorId: string): string {
  return `REL-${snapshot.period === 'month' ? snapshot.value.replace('-', '') : snapshot.value}-${collaboratorId.slice(0, 4).toUpperCase()}-${fileStamp(snapshot.generatedAt)}`;
}

export function statementCurrencyLine(total: StatementCurrencyTotal): string {
  return total.closing === null ? `${total.currency} · non établi` : `${total.currency} · ${formatMinorUnits(BigInt(total.closing), total.currency)}`;
}

export type { StatementMovement, StatementWithdrawal };
