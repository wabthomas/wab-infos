/**
 * Types d'émission déclarés pour les prestations (déclarations d'activité).
 * Constantes pures, sans base ni réseau : utilisables côté serveur, client et tests.
 * La liste doit rester alignée avec la contrainte CHECK de
 * docs/sql/rh-declaration-type-emission.sql.
 */
export const EMISSION_TYPES = ['debat', 'decryptage', 'actualite', 'reportage', 'interview', 'podcast', 'autre'] as const;
export type EmissionType = typeof EMISSION_TYPES[number];

export const EMISSION_TYPE_LABELS: Readonly<Record<EmissionType, string>> = {
  debat: 'Débat (invité au plateau)',
  decryptage: 'Décryptage',
  actualite: 'Actualité / journal',
  reportage: 'Reportage',
  interview: 'Interview / entretien',
  podcast: 'Podcast',
  autre: 'Autre',
};

export function isEmissionType(value: unknown): value is EmissionType {
  return typeof value === 'string' && (EMISSION_TYPES as readonly string[]).includes(value);
}

/**
 * Champ facultatif des déclarations :
 * absent ou vide → null (« non précisé ») ; valeur inconnue → undefined (déclaration rejetée).
 */
export function parseEmissionType(value: unknown): EmissionType | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  return isEmissionType(value) ? value : undefined;
}

/** Libellé lisible d'un type reçu de la base ou de la file hors ligne ; '' si inconnu. */
export function emissionTypeLabel(value: string | null | undefined): string {
  return isEmissionType(value) ? EMISSION_TYPE_LABELS[value] : '';
}