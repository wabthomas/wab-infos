export const COMPTA_CURRENCY_LABEL: Record<string, string> = {
  CDF: 'Francs congolais (CDF)',
  USD: 'Dollars américains (USD)',
};

export function formatMinorUnits(amountMinor: string | number | bigint, currency = 'CDF'): string {
  const value = BigInt(amountMinor);
  const sign = value < BigInt(0) ? '-' : '';
  const absolute = value < BigInt(0) ? -value : value;
  const units = absolute / BigInt(100);
  const cents = (absolute % BigInt(100)).toString().padStart(2, '0');
  const grouped = units.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${grouped},${cents} ${currency}`;
}

export function formatComptaDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export function formatComptaMonth(year: number, month: number): string {
  return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function statusTone(status: string): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'posted':
      return 'success';
    case 'draft':
      return 'warning';
    case 'reversed':
      return 'info';
    case 'void':
    case 'rejected':
    case 'cancelled':
      return 'danger';
    case 'closed':
      return 'neutral';
    case 'open':
    case 'paid':
    case 'validated':
      return 'success';
    case 'approved':
      return 'info';
    case 'pending':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    draft: 'Brouillon',
    posted: 'Validée',
    reversed: 'Contre-passée',
    void: 'Annulée',
    open: 'Ouverte',
    closed: 'Clôturée',
    validated: 'Validé',
    cancelled: 'Annulé',
    paid: 'Payé',
    approved: 'Approuvé',
    pending: 'En attente',
    rejected: 'Refusé',
  };
  return labels[status] ?? status;
}

export function classLabel(value: number): string {
  const labels: Record<number, string> = {
    1: 'Financement permanent',
    2: 'Actif immobilisé',
    3: 'Actif circulant',
    4: 'Passif circulant',
    5: 'Trésorerie',
    6: 'Charges',
    7: 'Produits',
    8: 'Résultat / écart de conversion',
  };
  return labels[value] ?? `Classe ${value}`;
}

export function typeLabel(type: string): string {
  const labels: Record<string, string> = {
    asset: 'Actif',
    liability: 'Passif',
    equity: 'Capitaux propres',
    income: 'Produit',
    revenue: 'Produit',
    expense: 'Charge',
  };
  return labels[type] ?? type;
}

export function journalTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    general: 'Général',
    sales: 'Ventes',
    purchases: 'Achats',
    cash: 'Caisse',
    bank: 'Banque',
    mobile_money: 'Mobile Money',
    payroll: 'Paie',
    tax: 'Taxes',
    rh: 'RH',
    adjustment: 'Écart / ajustement',
  };
  return labels[type] ?? type;
}

export function parseAmountInput(value: string): bigint | null {
  const text = value.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(text)) return null;
  const [units, fraction = ''] = text.split('.');
  try {
    return BigInt(units) * BigInt(100) + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  } catch {
    return null;
  }
}

export function amountToInput(amountMinor: string | number | bigint): string {
  const value = BigInt(amountMinor);
  const sign = value < BigInt(0) ? '-' : '';
  const absolute = value < BigInt(0) ? -value : value;
  const units = absolute / BigInt(100);
  const cents = (absolute % BigInt(100)).toString().padStart(2, '0');
  return `${sign}${units.toString()}.${cents}`;
}
