/**
 * Module CV — aide à la rédaction IA, jamais automatique (révision validée du 03/12, §8).
 * Module pur : consignes et validation des demandes, partagés par la route et les tests.
 * On envoie seulement le texte de l'entrée — jamais le dossier RH, la signature, la photo ou le téléphone.
 */
import { sanitizeCvHtml } from './cv';

export const CV_AI_ACTIONS = ['ameliorer', 'corriger', 'raccourcir', 'traduire'] as const;
export type CvAiAction = typeof CV_AI_ACTIONS[number];

export const CV_AI_ACTION_LABELS: Record<CvAiAction, string> = {
  ameliorer: 'Améliorer', corriger: 'Corriger', raccourcir: 'Raccourcir', traduire: 'Traduire',
};

export const CV_AI_MAX_TEXT = 4_000;
export const CV_AI_MAX_PROPOSITION = 6_000;

export function isCvAiAction(value: unknown): value is CvAiAction {
  return typeof value === 'string' && (CV_AI_ACTIONS as readonly string[]).includes(value);
}

/** Validation stricte d'une demande : action connue, texte borné, cible de traduction FR↔EN. */
export function validateCvAiRequest(raw: unknown): { action: CvAiAction; texte: string; cible: 'fr' | 'en' | null } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  if (!isCvAiAction(v.action)) return null;
  if (typeof v.texte !== 'string' || !v.texte.trim() || v.texte.length > CV_AI_MAX_TEXT) return null;
  const cible = v.cible === 'fr' || v.cible === 'en' ? v.cible : null;
  if (v.action === 'traduire' && !cible) return null;
  return { action: v.action, texte: v.texte, cible: v.action === 'traduire' ? cible : null };
}

const ACTION_CONSIGNES: Record<CvAiAction, string> = {
  ameliorer: 'Améliore la formulation (clarté, professionnalisme, verbs d’action) sans rien ajouter.',
  corriger: 'Corige l’orthographe, la grammaire et la ponctuation sans rien reformuler d’autre.',
  raccourcir: 'Raccourcis le texte en conservant tous les faits, chiffres et dates présents.',
  traduire: 'Traduis le texte dans la langue demandée, en gardant les noms propres et les intitulés tels quels.',
};

/** Consigne stricte : ne jamais ajouter de fait, de chiffre, de date, d'employeur, de diplôme ni de compétence absents. */
export function buildCvAiSystemPrompt(action: CvAiAction, cible: 'fr' | 'en' | null): string {
  const langue = cible === 'en' ? 'anglais' : 'français';
  return [
    'Tu aides un collaborateur de WAB Infos à rédiger une entrée de son CV administratif.',
    ACTION_CONSIGNES[action],
    action === 'traduire' ? `Traduis en ${langue}.` : `Réponds en ${langue}.`,
    'Règles absolues :',
    '- N’ajoute JAMAIS de fait, de chiffre, de date, d’employeur, de diplôme, de certification ni de compétence absents du texte fourni.',
    '- Ne supprime aucune information présente dans le texte fourni.',
    '- N’invente aucun lien, aucune adresse, aucun nom.',
    '- Conserve le HTML fourni s’il y en a, en n’utilisant que les balises : p, br, strong, b, em, i, u, ul, ol, li et ahref (liens existants uniquement).',
    '- Réponds uniquement par un objet JSON valide de la forme {"proposition": "..."} sans commentaire ni bloc de code.',
  ].join('\n');
}

/** La proposition retournée au client est filtrée par la même liste blanche que le contenu. */
export function sanitizeCvAiProposition(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const proposition = (value as Record<string, unknown>).proposition;
  if (typeof proposition !== 'string') return null;
  const clean = sanitizeCvHtml(proposition);
  // Une proposition vide (ou réduite à du vide par l'assainissement) est refusée : jamais de remplacement aveugle.
  return clean && clean.replace(/\s|&nbsp;/g, '').length > 0 && clean.length <= CV_AI_MAX_PROPOSITION ? clean : null;
}