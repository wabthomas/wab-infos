import { isUuid } from './activities';
import { DEFAULT_DISPUTE_MAX_CHARS } from './message-limits-config';

export type DisputeCategory = 'remuneration' | 'prestation' | 'rapport' | 'autre';
export type DisputeStatus = 'open' | 'answered' | 'closed' | 'cancelled';
export type DisputeSenderRole = 'collaborator' | 'rh';

export interface DisputeMessage {
  id: string;
  senderRole: DisputeSenderRole;
  senderEmail?: string;
  body: string;
  emailedAt: string | null;
  createdAt: string;
  sourceChatMessageId?: string | null;
  sourceChatRoomId?: string | null;
  forwardedBy?: string | null;
  forwardedAt?: string | null;
  originCreatedAt?: string | null;
  forwardNote?: string | null;
}

export function forwardNoteText(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return null;
  const text = value.replace(/\r\n?/g, '\n').trim();
  if (!text) return null;
  return text.length <= 500 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) ? text : null;
}

export interface Dispute {
  id: string;
  dossierNumber: string;
  category: DisputeCategory;
  message: string;
  status: DisputeStatus;
  response: string | null;
  version: number;
  createdAt: string;
  updatedAt?: string;
  resolvedAt: string | null;
  closedAt?: string | null;
  closedBy?: string | null;
  lastMessageBy?: DisputeSenderRole;
  messages?: DisputeMessage[];
}

export const DISPUTE_CATEGORY_META: Record<
  DisputeCategory,
  { label: string; description: string }
> = {
  remuneration: {
    label: 'Rémunération',
    description: 'Salaire mensuel, prime, retenue ou calcul de solde',
  },
  prestation: {
    label: 'Prestation',
    description: 'Journée déclarée, validation ou motif de refus',
  },
  rapport: {
    label: 'Rapport d’activité',
    description: 'Contenu, présence ou synthèse du rapport mensuel',
  },
  autre: {
    label: 'Autre',
    description: 'Toute autre demande ou précision administrative',
  },
};

/**
 * Valide et normalise un message de contestation ou de réponse.
 * Autorise les retours à la ligne (\n) et tabulations (\t), tout en bloquant
 * les caractères de contrôle dangereux (\u0000-\u0008, \u000b, \u000c, \u000e-\u001f, \u007f).
 */
export function disputeText(value: unknown, maxChars: number = DEFAULT_DISPUTE_MAX_CHARS): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\r\n?/g, '\n').trim();
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? Math.trunc(maxChars) : DEFAULT_DISPUTE_MAX_CHARS;
  return text.length > 0 && text.length <= limit && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)
    ? text
    : null;
}

const DISPUTE_CATEGORIES: readonly DisputeCategory[] = ['remuneration', 'prestation', 'rapport', 'autre'];

export function isDisputeCategory(value: unknown): value is DisputeCategory {
  return typeof value === 'string' && (DISPUTE_CATEGORIES as readonly string[]).includes(value);
}

export function validateDispute(
  value: unknown,
  maxChars: number = DEFAULT_DISPUTE_MAX_CHARS,
): { key: string; category: DisputeCategory; message: string } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (!isUuid(v.key) || !isDisputeCategory(v.category)) return null;
  const message = disputeText(v.message, maxChars);
  return message ? { key: v.key, category: v.category, message } : null;
}

export function formatDossierNumber(sequenceValue: number | string, createdAt: Date | string = new Date()): string {
  const date = createdAt instanceof Date ? createdAt : new Date(createdAt);
  const year = Number.isNaN(date.getTime()) ? new Date().getUTCFullYear() : date.getUTCFullYear();
  const seq = Number(sequenceValue);
  const padded = Number.isFinite(seq) && seq > 0 ? String(Math.trunc(seq)).padStart(4, '0') : '0001';
  return `DOS-${year}-${padded}`;
}

export function fallbackDossierNumber(id: string, createdAt?: string | null): string {
  const date = createdAt ? new Date(createdAt) : new Date();
  const year = Number.isNaN(date.getTime()) ? new Date().getUTCFullYear() : date.getUTCFullYear();
  return `DOS-${year}-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

export function isDisputeOpen(status: DisputeStatus): boolean {
  return status === 'open';
}

export function isDisputeClosed(status: DisputeStatus): boolean {
  return status !== 'open';
}
