export type WhatsAppProvider = 'meta' | 'twilio';

export type WhatsAppCategory = 'paiements' | 'prestations' | 'documents' | 'chat';

export type WhatsAppEvent =
  | 'paiement'
  | 'prestation_validee'
  | 'rapport_disponible'
  | 'retrait_reussi'
  | 'retrait_echoue'
  | 'retrait_annule'
  | 'nouveau_message';

export const WHATSAPP_EVENTS: readonly WhatsAppEvent[] = [
  'paiement',
  'prestation_validee',
  'rapport_disponible',
  'retrait_reussi',
  'retrait_echoue',
  'retrait_annule',
  'nouveau_message',
];

export interface WhatsAppEventInfo {
  key: WhatsAppEvent;
  label: string;
  text: string;
  category: WhatsAppCategory;
}

export const WHATSAPP_EVENT_INFO: readonly WhatsAppEventInfo[] = [
  { key: 'paiement', label: 'Paiement', text: 'Rémunération validée ou paiement historique enregistré', category: 'paiements' },
  { key: 'prestation_validee', label: 'Prestation validée', text: 'Journée de prestation validée par le service RH', category: 'prestations' },
  { key: 'rapport_disponible', label: 'Rapport disponible', text: 'Rapport d’activité validé et remis', category: 'documents' },
  { key: 'retrait_reussi', label: 'Retrait réussi', text: 'Retrait payé par le service RH', category: 'paiements' },
  { key: 'retrait_echoue', label: 'Retrait non abouti', text: 'Retrait refusé par le service RH', category: 'paiements' },
  { key: 'retrait_annule', label: 'Retrait annulé', text: 'Retrait annulé avant traitement', category: 'paiements' },
  { key: 'nouveau_message', label: 'Nouveau message', text: 'Message reçu dans le Chat RH', category: 'chat' },
];

export const WHATSAPP_TEMPLATE_LANGUAGE = 'fr';

export const WHATSAPP_CONSENT_VERSION = 1;

export const WHATSAPP_CONSENT_TEXT = 'J’accepte de recevoir les notifications du service RH de Wab-infos sur WhatsApp, au numéro indiqué. Je peux retirer cet accord à tout moment depuis mes paramètres RH.';

export interface WhatsAppTemplate {
  key: string;
  label: string;
  language: string;
  body: string;
  hasAmount: boolean;
}

function template(event: WhatsAppEvent, body: string, hasAmount = false): WhatsAppTemplate {
  return {
    key: hasAmount ? `wab_rh_${event}_montant` : `wab_rh_${event}`,
    label: WHATSAPP_EVENT_INFO.find((info) => info.key === event)?.label ?? event,
    language: WHATSAPP_TEMPLATE_LANGUAGE,
    body,
    hasAmount,
  };
}

export const WHATSAPP_TEMPLATES: readonly WhatsAppTemplate[] = [
  template('paiement', 'Bonjour {{1}}, votre paiement a été enregistré. Consultez le détail dans votre espace RH.'),
  template('paiement', 'Bonjour {{1}}, un paiement de {{2}} {{3}} a été enregistré. Consultez le détail dans votre espace RH.', true),
  template('prestation_validee', 'Bonjour {{1}}, votre prestation a été validée par le service RH. Consultez le détail dans votre espace RH.'),
  template('rapport_disponible', 'Bonjour {{1}}, votre rapport d’activité est disponible. Consultez-le dans votre espace RH.'),
  template('retrait_reussi', 'Bonjour {{1}}, votre retrait a été payé par le service RH. Consultez le détail dans votre espace RH.'),
  template('retrait_reussi', 'Bonjour {{1}}, votre retrait de {{2}} {{3}} a été payé. Consultez le détail dans votre espace RH.', true),
  template('retrait_echoue', 'Bonjour {{1}}, votre demande de retrait n’a pas abouti. Le motif est disponible dans votre espace RH.'),
  template('retrait_echoue', 'Bonjour {{1}}, votre demande de retrait de {{2}} {{3}} n’a pas abouti. Le motif est disponible dans votre espace RH.', true),
  template('retrait_annule', 'Bonjour {{1}}, votre demande de retrait a été annulée. Consultez le détail dans votre espace RH.'),
  template('retrait_annule', 'Bonjour {{1}}, votre demande de retrait de {{2}} {{3}} a été annulée. Consultez le détail dans votre espace RH.', true),
  template('nouveau_message', 'Bonjour {{1}}, vous avez reçu un nouveau message du service RH. Ouvrez le Chat RH pour le lire.'),
];

export const WHATSAPP_AUTH_TEMPLATE_KEY = 'wab_rh_code_connexion';

export const WHATSAPP_AUTH_TEMPLATE = {
  key: WHATSAPP_AUTH_TEMPLATE_KEY,
  label: 'Code de connexion WhatsApp',
  language: WHATSAPP_TEMPLATE_LANGUAGE,
  category: 'UTILITY / AUTHENTICATION',
  body: 'Votre code de connexion Wab-infos Rédaction est *{{1}}*. Ce code est valable 10 minutes. Ne le partagez avec personne.',
} as const;

export interface WhatsAppTemplateContent {
  key: string;
  event: WhatsAppEvent;
  language: string;
  hasAmount: boolean;
  parameters: string[];
  amountText: string | null;
  url: string;
}

export interface WhatsAppTemplateInput {
  event: WhatsAppEvent;
  firstName: string;
  amount: string | null;
  currency: string | null;
  includeAmount: boolean;
  currencyFirst: boolean;
}

const AMOUNT_PATTERN = /^\d{1,9}(?:[.,]\d{1,2})?$/;

export function formatWhatsAppAmount(amount: string, currency: string, currencyFirst: boolean): string {
  const value = amount.trim().replace(',', '.');
  if (!AMOUNT_PATTERN.test(value) || !/^(USD|CDF)$/.test(currency)) throw new Error('montant WhatsApp invalide');
  const [whole, fraction = '00'] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const decimals = fraction.padEnd(2, '0').slice(0, 2);
  return `${grouped},${decimals} ${currency}`.slice(0, 40);
}

export function whatsAppTemplateFor(input: WhatsAppTemplateInput): WhatsAppTemplateContent {
  const amountReady = input.includeAmount && !!input.amount && !!input.currency && AMOUNT_PATTERN.test(input.amount.trim());
  const key = amountReady ? `wab_rh_${input.event}_montant` : `wab_rh_${input.event}`;
  const entry = WHATSAPP_TEMPLATES.find((item) => item.key === key);
  if (!entry) throw new Error(`modèle WhatsApp inconnu: ${key}`);
  const amountText = amountReady && input.amount && input.currency ? formatWhatsAppAmount(input.amount, input.currency, input.currencyFirst) : null;
  const firstName = input.firstName.trim().slice(0, 60) || 'cher collaborateur';
  return {
    key: entry.key,
    event: input.event,
    language: entry.language,
    hasAmount: !!amountText,
    parameters: amountText ? [firstName, amountText] : [firstName],
    amountText,
    url: whatsAppEventUrl(input.event),
  };
}

export function normalizeWhatsAppNumber(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/[\s.\-()\u00a0]/g, '').replace(/^\+/, '');
  if (!/^\d{8,15}$/.test(digits)) return null;
  if (digits.startsWith('0')) return null;
  return digits;
}

/**
 * Convertit un numéro saisi (local RDC 09xxxxxxxx / 08xxxxxxxx, 00243..., 243..., ou +...)
 * vers un numéro international `+...` normalisé. Retourne null si le format est invalide.
 */
export function formatInternationalPhoneInput(
  raw: string | null | undefined,
  defaultCountryCode = '243',
): string | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw.trim().replace(/[\s.\-()\u00a0]/g, '');
  if (!cleaned) return null;
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }
  const hasPlus = cleaned.startsWith('+');
  const digits = hasPlus ? cleaned.slice(1) : cleaned;
  if (!/^\d{8,15}$/.test(digits)) return null;
  if (hasPlus) {
    return digits.startsWith('0') ? null : `+${digits}`;
  }
  if (digits.startsWith('0')) {
    const national = digits.slice(1);
    if (!/^[1-9]\d{7,11}$/.test(national)) return null;
    const intl = `${defaultCountryCode}${national}`;
    return intl.length <= 15 ? `+${intl}` : null;
  }
  return `+${digits}`;
}

export function formatWhatsAppNumber(digits: string): string {
  return `+${digits}`;
}

export function maskWhatsAppNumber(digits: string): string {
  if (digits.length <= 6) return '•'.repeat(digits.length);
  return `${digits.slice(0, 3)} ${'•'.repeat(Math.max(3, digits.length - 6))} ${digits.slice(-2)}`;
}

export interface WhatsAppOptIn {
  consented: boolean;
  consentVersion: number | null;
  consentedAt: string | null;
  number: string | null;
}

export interface WhatsAppOptInRow {
  consented: boolean | null;
  version: number | null;
  consentedAt: Date | string | null;
  number: string | null;
}

export function whatsAppOptInFromRow(row: WhatsAppOptInRow): WhatsAppOptIn {
  const number = row.number ? normalizeWhatsAppNumber(row.number) : null;
  const consentedAt = row.consentedAt ? new Date(row.consentedAt).toISOString() : null;
  const consented = row.consented === true && row.version === WHATSAPP_CONSENT_VERSION && !!consentedAt && !!number;
  return { consented, consentVersion: row.version ?? null, consentedAt, number };
}

export function whatsAppCanSend(optIn: WhatsAppOptIn): boolean {
  return optIn.consented && optIn.consentVersion === WHATSAPP_CONSENT_VERSION && !!optIn.consentedAt && !!optIn.number;
}

/**
 * Notifications WhatsApp actives par défaut dès qu’un numéro international valide est présent
 * sur la fiche collaborateur, tant que le collaborateur ne s’y est pas explicitement opposé (`consented === false`).
 */
export function whatsAppEnabledForRow(row: WhatsAppOptInRow): boolean {
  const number = row.number ? normalizeWhatsAppNumber(row.number) : null;
  if (!number) return false;
  if (row.consented === false) return false;
  if (row.consented === null || row.consented === undefined) return true;
  return row.version === WHATSAPP_CONSENT_VERSION && !!row.consentedAt;
}

export function whatsAppEventUrl(event: WhatsAppEvent): string {
  switch (event) {
    case 'paiement':
    case 'retrait_reussi':
    case 'retrait_echoue':
    case 'retrait_annule':
      return '/mon-rh/remunerations';
    case 'prestation_validee':
      return '/mon-rh/prestations';
    case 'rapport_disponible':
      return '/mon-rh/notifications';
    case 'nouveau_message':
      return '/mon-rh/chat';
  }
}

export function whatsAppCategory(event: WhatsAppEvent): WhatsAppCategory {
  return WHATSAPP_EVENT_INFO.find((info) => info.key === event)?.category ?? 'paiements';
}

export function isWhatsAppEvent(value: unknown): value is WhatsAppEvent {
  return typeof value === 'string' && (WHATSAPP_EVENTS as readonly string[]).includes(value);
}

export function whatsAppEventForNotification(type: string): WhatsAppEvent | null {
  switch (type) {
    case 'remuneration':
    case 'historical':
      return 'paiement';
    case 'prestation_approved':
      return 'prestation_validee';
    case 'document_available':
      return 'rapport_disponible';
    case 'retrait_reussi':
    case 'retrait_echoue':
    case 'retrait_annule':
      return type;
    default:
      return null;
  }
}
