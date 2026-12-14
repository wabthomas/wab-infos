import type { OrganizationSettings } from './organization';
import type { FinancialLedgerSnapshot } from './financial-ledger';
import { formatMinorUnits, type RhCurrency } from './money';

export interface TreasuryPdfBranding {
  settings: OrganizationSettings;
  header?: string | null;
  footer?: string | null;
  logo?: string | null;
  seal?: string | null;
  signature?: string | null;
  signatoryName?: string | null;
  signatoryTitle?: string | null;
}

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 14;
const CONTENT_BOTTOM = 262;

function plain(value: string): string {
  return value
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/\u2026/g, '...')
    .replace(/[^\n\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u20ac\u2022]/g, '');
}

function money(minor: string, currency: RhCurrency): string {
  return formatMinorUnits(BigInt(minor), currency);
}

function periodLabel(snapshot: FinancialLedgerSnapshot): string {
  const { from, to } = snapshot.filters;
  if (from && to) return `Du ${from} au ${to}`;
  if (from) return `À partir du ${from}`;
  if (to) return `Jusqu'au ${to}`;
  return 'Toutes périodes';
}

function kindLabel(kind: FinancialLedgerSnapshot['filters']['kind']): string {
  if (kind === 'treasury') return 'Trésorerie (Dépôts & Retraits)';
  if (kind === 'deposit') return 'Dépôts / Encaissements';
  if (kind === 'withdrawal') return 'Retraits / Décaissements';
  if (kind === 'remuneration') return 'Rémunérations validées';
  if (kind === 'adjustment') return 'Ajustements de solde';
  return 'Tous mouvements financiers';
}

export async function buildFinancialLedgerPdf(
  snapshot: FinancialLedgerSnapshot,
  branding: TreasuryPdfBranding,
  todayYmd: string,
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const settings = branding.settings;
  const usable = PAGE_WIDTH - MARGIN * 2;
  const docRef = `REL-TRES-${todayYmd.replace(/-/g, '')}-${snapshot.totalMatchedCount}`;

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
    pdf.text(pdf.splitTextToSize(plain(settings.documentHeader || 'Direction Finance & Trésorerie RH'), PAGE_WIDTH - textX - MARGIN).slice(0, 2), textX, 17.5);
    pdf.setTextColor(255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text('RELEVÉ FINANCIER GLOBAL', PAGE_WIDTH - MARGIN, 11.5, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(196, 214, 236);
    pdf.text(docRef, PAGE_WIDTH - MARGIN, 17.5, { align: 'right' });

    pdf.setDrawColor(219, 225, 234);
    pdf.line(MARGIN, 276, PAGE_WIDTH - MARGIN, 276);
    image(branding.footer, MARGIN, 278, 46, 9);
    if (!branding.footer) image(branding.logo, MARGIN, 278, 11, 9);
    const footX = branding.footer || branding.logo ? 60 : MARGIN;
    pdf.setTextColor(112);
    pdf.setFontSize(6.6);
    pdf.text(
      pdf.splitTextToSize(plain(settings.documentFooter || 'Document financier généré depuis le journal RH & passerelles de paiement.'), PAGE_WIDTH - MARGIN - footX).slice(0, 2),
      footX,
      281,
    );
    const contact = [
      settings.companyAddress,
      [settings.companyPhone, settings.companyEmail, settings.companyWebsite].filter(Boolean).join(' · '),
    ].filter(Boolean).join(' · ');
    if (contact) {
      pdf.text(pdf.splitTextToSize(plain(contact), PAGE_WIDTH - MARGIN - footX).slice(0, 2), footX, 286);
    }
  }

  let y = 36;
  function ensure(height: number) {
    if (y + height <= CONTENT_BOTTOM) return;
    pdf.addPage();
    frame();
    y = 38;
  }

  frame();

  // Cartouche d'en-tête critères
  pdf.setFillColor(246, 248, 252);
  pdf.setDrawColor(218, 224, 235);
  pdf.roundedRect(MARGIN, y, usable, 18, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(22, 32, 52);
  pdf.text(plain(kindLabel(snapshot.filters.kind)), MARGIN + 4, y + 6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.6);
  pdf.setTextColor(90, 102, 120);
  pdf.text(
    plain(`Période : ${periodLabel(snapshot)} · Passerelle : ${snapshot.filters.provider.toUpperCase()} · Devise : ${snapshot.filters.currency.toUpperCase()} · Édité le ${todayYmd}`),
    MARGIN + 4,
    y + 12.5,
  );
  pdf.text(`${snapshot.totalMatchedCount} opération(s)`, PAGE_WIDTH - MARGIN - 4, y + 6.5, { align: 'right' });
  y += 23;

  // Blocs de synthèse USD & CDF
  const usd = snapshot.totalsByCurrency.USD;
  const cdf = snapshot.totalsByCurrency.CDF;
  const boxW = (usable - 5) / 2;

  ([
    ['SYNTHÈSE USD', usd],
    ['SYNTHÈSE CDF', cdf],
  ] as const).forEach(([title, s], idx) => {
    const bx = MARGIN + idx * (boxW + 5);
    pdf.setFillColor(250, 251, 253);
    pdf.setDrawColor(218, 224, 235);
    pdf.roundedRect(bx, y, boxW, 30, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(37, 99, 165);
    pdf.text(title, bx + 3.5, y + 5.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(40, 50, 68);
    pdf.text('Dépôts confirmés (+)', bx + 3.5, y + 11.5);
    pdf.text(plain(money(s.depositsPaidMinor, s.currency)), bx + boxW - 3.5, y + 11.5, { align: 'right' });

    pdf.text('Retraits payés (-)', bx + 3.5, y + 16.5);
    pdf.text(plain(money(s.withdrawalsPaidMinor, s.currency)), bx + boxW - 3.5, y + 16.5, { align: 'right' });

    pdf.text('En attente / En cours', bx + 3.5, y + 21.5);
    const pendingSum = (BigInt(s.depositsPendingMinor) + BigInt(s.withdrawalsPendingMinor)).toString();
    pdf.text(plain(money(pendingSum, s.currency)), bx + boxW - 3.5, y + 21.5, { align: 'right' });

    pdf.setFont('helvetica', 'bold');
    const netBig = BigInt(s.netCashflowMinor);
    pdf.setTextColor(netBig >= BigInt(0) ? 16 : 185, netBig >= BigInt(0) ? 120 : 28, netBig >= BigInt(0) ? 72 : 28);
    pdf.text('Flux net trésorerie', bx + 3.5, y + 27);
    pdf.text(plain(`${netBig >= BigInt(0) ? '+' : '-'}${money((netBig < BigInt(0) ? -netBig : netBig).toString(), s.currency)}`), bx + boxW - 3.5, y + 27, { align: 'right' });
  });
  y += 35;

  // Ventilation passerelles
  const activeGateways = snapshot.byGateway.filter(
    (g) => g.settledCount > 0 || g.pendingCount > 0 || g.failedCount > 0,
  );
  if (activeGateways.length > 0) {
    ensure(22);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(22, 32, 52);
    pdf.text('Ventilation par passerelle', MARGIN, y);
    y += 4;
    for (const gw of activeGateways) {
      ensure(7);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.4);
      pdf.setTextColor(60, 72, 92);
      const summaryLine = `${gw.label} : Entrées ${money(gw.depositsUsdMinor, 'USD')} / ${money(gw.depositsCdfMinor, 'CDF')} · Sorties ${money(gw.payoutsUsdMinor, 'USD')} / ${money(gw.payoutsCdfMinor, 'CDF')} (${gw.settledCount} confirmés, ${gw.pendingCount} en cours)`;
      pdf.text(plain(summaryLine), MARGIN + 2, y + 3);
      y += 5.2;
    }
    y += 3;
  }

  // Tableau des mouvements
  ensure(16);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(22, 32, 52);
  pdf.text(`Détail des opérations (${snapshot.movements.length}${snapshot.totalMatchedCount > snapshot.movements.length ? ` / ${snapshot.totalMatchedCount}` : ''})`, MARGIN, y);
  y += 3.5;

  const drawTableHeader = () => {
    pdf.setFillColor(236, 241, 248);
    pdf.rect(MARGIN, y, usable, 6.5, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(35, 48, 70);
    pdf.text('Date', MARGIN + 2, y + 4.4);
    pdf.text('Type / Canal', MARGIN + 22, y + 4.4);
    pdf.text('Tiers & Référence', MARGIN + 66, y + 4.4);
    pdf.text('Statut', MARGIN + 132, y + 4.4);
    pdf.text('Montant', PAGE_WIDTH - MARGIN - 2, y + 4.4, { align: 'right' });
    y += 7.5;
  };

  drawTableHeader();

  for (const row of snapshot.movements) {
    if (y + 9 > CONTENT_BOTTOM) {
      pdf.addPage();
      frame();
      y = 36;
      drawTableHeader();
    }

    const typeLabel =
      row.kind === 'deposit'
        ? 'Dépôt (+)'
        : row.kind === 'withdrawal'
          ? 'Retrait (-)'
          : row.kind === 'remuneration'
            ? 'Rémun.'
            : row.direction === 'debit'
              ? 'Débit RH'
              : 'Crédit RH';
    const isPositive = row.direction === 'in' || row.direction === 'credit';
    const signedAmount = `${isPositive ? '+' : '-'} ${money(row.amountMinor, row.currency)}`;
    const statusText = row.statusBucket === 'settled' ? 'Confirmé' : row.statusBucket === 'failed' ? 'Échoué' : 'En cours';

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(60, 70, 88);
    pdf.text(plain(row.dateYmd), MARGIN + 2, y + 3.8);

    pdf.setFont('helvetica', 'bold');
    pdf.text(plain(`${typeLabel} · ${row.provider.toUpperCase()}`), MARGIN + 22, y + 3.8);

    pdf.setFont('helvetica', 'normal');
    const desc = plain(`${row.counterparty || row.sourceLabel} · ${row.reference}`).slice(0, 44);
    pdf.text(desc, MARGIN + 66, y + 3.8);

    pdf.setTextColor(
      row.statusBucket === 'settled' ? 16 : row.statusBucket === 'failed' ? 185 : 180,
      row.statusBucket === 'settled' ? 120 : row.statusBucket === 'failed' ? 28 : 110,
      row.statusBucket === 'settled' ? 72 : row.statusBucket === 'failed' ? 28 : 10,
    );
    pdf.text(statusText, MARGIN + 132, y + 3.8);

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(isPositive ? 16 : 22, isPositive ? 120 : 32, isPositive ? 72 : 52);
    pdf.text(plain(signedAmount), PAGE_WIDTH - MARGIN - 2, y + 3.8, { align: 'right' });

    pdf.setDrawColor(235, 239, 245);
    pdf.line(MARGIN, y + 5.8, PAGE_WIDTH - MARGIN, y + 5.8);
    y += 6.4;
  }

  // Bloc cachet & signature en bas du relevé
  if (branding.seal || branding.signature || branding.signatoryName) {
    ensure(34);
    y += 6;
    const sigX = PAGE_WIDTH - MARGIN - 58;
    if (branding.seal) image(branding.seal, MARGIN, y, 26, 22);
    if (branding.signature) image(branding.signature, sigX, y, 48, 16);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(22, 32, 52);
    if (branding.signatoryName) pdf.text(plain(branding.signatoryName), sigX, y + 20);
    if (branding.signatoryTitle) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.2);
      pdf.setTextColor(100, 110, 128);
      pdf.text(plain(branding.signatoryTitle), sigX, y + 24.5);
    }
  }

  return pdf.output('blob');
}
