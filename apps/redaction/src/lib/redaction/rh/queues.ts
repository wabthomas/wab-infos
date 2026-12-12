/**
 * Files « À traiter » de la Gestion RH (révision 5) : demandes en attente de toute l’équipe,
 * lecture seule. Module pur : types, paramètre d’URL, libellés et calculs partagés client / serveur / tests.
 * Les décisions passent toujours par les routes PATCH existantes (mêmes contrôles, même audit).
 */
import type { Absence } from './absences';
import type { Submission } from './submissions';

/** `?file=a-traiter` sur les routes GET existantes ; toute autre valeur garde le comportement actuel. */
export const QUEUE_PARAM = 'file';
export const QUEUE_VALUE = 'a-traiter';
/** Plus anciennes d’abord, 100 au maximum (comme les contestations ouvertes). */
export const QUEUE_LIMIT = 100;

export function isQueueRequest(params: URLSearchParams): boolean {
  return params.get(QUEUE_PARAM) === QUEUE_VALUE;
}

export function queueUrl(endpoint: string): string {
  return `${endpoint}?${new URLSearchParams({ [QUEUE_PARAM]: QUEUE_VALUE })}`;
}

/** Identité affichée sur une carte de file (dossier non archivé). */
export interface QueuePerson { collaboratorId: string; firstName: string; lastName: string; team: string | null; hasPhoto: boolean }
export type QueueAbsence = Absence & QueuePerson;
export type QueueSubmission = Submission & QueuePerson;
/**
 * Retrait à traiter (en attente ou approuvé, pas encore payé). Volontairement **sans** coordonnées
 * de paiement : elles restent dans le dossier du collaborateur, réservées au droit finance_manage.
 * Seul le libellé masqué du moyen choisi (« Airtel Money · •••• 0001 ») est projeté.
 */
export interface QueueWithdrawal extends QueuePerson {
  id: string; currency: 'USD' | 'CDF'; amountMinor: string; method: 'mobile_money' | 'virement' | 'especes' | 'autre';
  payoutLabel: string | null;
  status: 'pending' | 'approved' | 'processing'; createdAt: string;
}
/** Ancre d’une demande de retrait dans le dossier du collaborateur (ouverture depuis la file). */
export function withdrawalAnchor(id: string): string {
  return `retrait-${id}`;
}

/** Durée d’une absence, bornes incluses ; null si les dates sont invalides (jamais 0 inventé). */
export function daysInclusive(start: string, end: string): number | null {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return Math.round((to - from) / 86_400_000) + 1;
}

export function formatDays(days: number | null): string {
  if (days === null) return 'Durée non établie';
  return `${days} jour${days > 1 ? 's' : ''}`;
}

/** Date courte française (« 02/12/2026 ») sans dépendre du fuseau de l’appareil. */
export function shortDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return year && month && day ? `${day}/${month}/${year}` : iso;
}

export type StatusTone = 'amber' | 'green' | 'red' | 'slate' | 'sky';
export const STATUS_TONE: Record<string, StatusTone> = { pending: 'amber', approved: 'green', processing: 'sky', paid: 'green', rejected: 'red', cancelled: 'slate' };
