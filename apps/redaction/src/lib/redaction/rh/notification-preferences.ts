/**
 * Catégories de notifications RH réglables par le collaborateur (révision 3, B.1).
 * Module pur : partagé par l’API, l’envoi des notifications, la page Préférences et les tests.
 * Règle : catégorie sans réglage = activée ; couper une catégorie arrête le push et l’e-mail,
 * jamais l’enregistrement dans « Mes notifications ».
 */
import type { RhManagerEventType, RhNotificationType } from './notifications';

export const NOTIFICATION_CATEGORIES = ['conges', 'prestations', 'paiements', 'documents', 'presence', 'contestations', 'chat', 'demandes_gestion'] as const;
export type NotificationCategory = typeof NOTIFICATION_CATEGORIES[number];

export interface NotificationCategoryInfo { key: NotificationCategory; label: string; text: string; managerOnly?: boolean }

export const NOTIFICATION_CATEGORY_INFO: readonly NotificationCategoryInfo[] = [
  { key: 'conges', label: 'Congés et absences', text: 'Réponse à une demande d’absence' },
  { key: 'prestations', label: 'Prestations', text: 'Validation ou refus d’une journée déclarée' },
  { key: 'paiements', label: 'Paiements et rémunérations', text: 'Rémunération validée, retrait, paiement historique' },
  { key: 'documents', label: 'Documents et carte de service', text: 'Nouveau document disponible, carte délivrée' },
  { key: 'presence', label: 'Présence et corrections', text: 'Correction de pointage demandée ou traitée' },
  { key: 'contestations', label: 'Contestations', text: 'Suivi de vos contestations' },
  { key: 'chat', label: 'Messages du Chat RH', text: 'Nouveau message reçu' },
  { key: 'demandes_gestion', label: 'Nouvelles demandes à traiter', text: 'Déclarations, absences, retraits, contrats à valider', managerOnly: true },
];

const TYPE_CATEGORY: Record<RhNotificationType, NotificationCategory> = {
  absence: 'conges', absence_approved: 'conges', absence_rejected: 'conges',
  prestation: 'prestations', prestation_approved: 'prestations', prestation_rejected: 'prestations',
  remuneration: 'paiements', retrait: 'paiements', retrait_reussi: 'paiements', retrait_echoue: 'paiements', retrait_annule: 'paiements', retrait_fonds_disponibles: 'paiements', historical: 'paiements',
  document_available: 'documents', service_card: 'documents',
  cv_demande: 'documents', cv_valide: 'documents', cv_a_corriger: 'documents', cv_relance: 'documents',
  attendance_correction: 'presence', attendance_correction_requested: 'presence',
  dispute: 'contestations', dispute_created: 'contestations',
};

export function categoryForType(type: RhNotificationType): NotificationCategory { return TYPE_CATEGORY[type]; }
export function categoryForManagerEvent(_type: RhManagerEventType): NotificationCategory { return 'demandes_gestion'; }

export function isNotificationCategory(value: unknown): value is NotificationCategory {
  return typeof value === 'string' && (NOTIFICATION_CATEGORIES as readonly string[]).includes(value);
}

/** Réglages complets : toute catégorie absente vaut « activée ». */
export function withDefaults(stored: Partial<Record<NotificationCategory, boolean>>): Record<NotificationCategory, boolean> {
  return Object.fromEntries(NOTIFICATION_CATEGORIES.map((key) => [key, stored[key] !== false])) as Record<NotificationCategory, boolean>;
}

/** Catégories visibles pour ce compte (la catégorie gestionnaire n’apparaît qu’aux gestionnaires). */
export function visibleCategories(manager: boolean): NotificationCategoryInfo[] {
  return NOTIFICATION_CATEGORY_INFO.filter((info) => manager || !info.managerOnly);
}

/** Valide un envoi de l’interface : uniquement des catégories connues et autorisées, valeurs booléennes. */
export function parsePreferencesInput(body: unknown, manager: boolean): Partial<Record<NotificationCategory, boolean>> | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const raw = (body as { preferences?: unknown }).preferences;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const allowed = new Set(visibleCategories(manager).map((info) => info.key));
  const result: Partial<Record<NotificationCategory, boolean>> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isNotificationCategory(key) || !allowed.has(key) || typeof value !== 'boolean') return null;
    result[key] = value;
  }
  return Object.keys(result).length ? result : null;
}
