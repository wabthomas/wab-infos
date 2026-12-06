export type ScoreKey = 'youtube' | 'quality' | 'production' | 'interviews' | 'volume' | 'technique' | 'publication' | 'discipline';
export type ScoreMaxima = Partial<Record<ScoreKey, number>>;
export function maxOf(grid: ScoreGrid, key: ScoreKey): number {
  return grid.maxima[key] ?? 0;
}
export type AmountForScore = (score: number) => string | null;

export interface ScoreComponentDefinition { key: ScoreKey; label: string }
export interface RateRow { min: number; max: number; amountMinor: string; currency: 'USD' }
export type RateTable =
  | { kind: 'thresholds'; thresholds: Array<{ min: number; amountMinor: string }> }
  | { kind: 'cap'; capMinor: string };
export interface ScoreGrid {
  key: string;
  label: string;
  source: string;
  components: ReadonlyArray<ScoreComponentDefinition>;
  maxima: Readonly<ScoreMaxima>;
  totalMax: number;
  currency: 'USD';
  rate: RateTable;
  rules: string | null;
  showsYoutube: boolean;
}

const JOURNALIST_COMPONENTS: ReadonlyArray<ScoreComponentDefinition> = [
  { key: 'youtube', label: 'Numérique (YouTube)' },
  { key: 'quality', label: 'Qualité journalistique' },
  { key: 'production', label: 'Production' },
  { key: 'interviews', label: 'Préparation et conduite d’entretiens' },
];

const TECHNICIAN_COMPONENTS: ReadonlyArray<ScoreComponentDefinition> = [
  { key: 'volume', label: 'Respect du volume de production prévu' },
  { key: 'technique', label: 'Qualité technique du son, de l’image et du montage' },
  { key: 'publication', label: 'Respect des délais et qualité des publications' },
  { key: 'discipline', label: 'Discipline, présence et communication professionnelle' },
];

/** CDD journaliste approuvé le 15/11/2026 : 40/25/20/15 et barème à cinq paliers, de 40 à 100 USD. */
export const JOURNALIST_GRID: ScoreGrid = {
  key: 'cdd-journaliste',
  label: 'CDD journaliste',
  source: 'Grille CDD journaliste approuvée le 15/11/2026 (pondérations et barème du contrat)',
  components: JOURNALIST_COMPONENTS,
  maxima: { youtube: 40, quality: 25, production: 20, interviews: 15 },
  totalMax: 100,
  currency: 'USD',
  rate: { kind: 'thresholds', thresholds: [
    { min: 0, amountMinor: '4000' },
    { min: 60, amountMinor: '5000' },
    { min: 70, amountMinor: '6500' },
    { min: 80, amountMinor: '8000' },
    { min: 90, amountMinor: '10000' },
  ] },
  rules: null,
  showsYoutube: true,
};

/** CDD technicien approuvé le 16/11/2026 : 40/30/20/10, plafond de 80 USD au prorata de la note. Le contrat ne publie pas de table de tranches. */
export const TECHNICIAN_GRID: ScoreGrid = {
  key: 'cdd-technicien',
  label: 'CDD technicien',
  source: 'Grille CDD technicien approuvée le 16/11/2026 (pondérations et plafond du contrat)',
  components: TECHNICIAN_COMPONENTS,
  maxima: { volume: 40, technique: 30, publication: 20, discipline: 10 },
  totalMax: 100,
  currency: 'USD',
  rate: { kind: 'cap', capMinor: '8000' },
  rules: 'Montant = plafond mensuel × note ÷ 100, arrondi au centime (demi vers le haut). Le contrat plafonne la rémunération à 80 USD par mois ; aucune table de tranches n’est publiée.',
  showsYoutube: false,
};

export const SCORE_GRIDS: ReadonlyArray<ScoreGrid> = [JOURNALIST_GRID, TECHNICIAN_GRID];

const KEYWORDS: ReadonlyArray<{ grid: ScoreGrid; pattern: RegExp }> = [
  { grid: TECHNICIAN_GRID, pattern: /technicien|cadreur|monteur|ingenieur du son|realisateur|assistant realisateur|photographe|presentateur|animateur/i },
  { grid: JOURNALIST_GRID, pattern: /journalist|redacteur|secretaire de redaction|community manager|editeur/i },
];

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').trim().replace(/\s+/g, ' ');
}

export function gridForKey(key: string): ScoreGrid | null {
  return SCORE_GRIDS.find((grid) => grid.key === key) ?? null;
}

/** Une fonction qui ne correspond à aucun intitulé connu reste sans grille : le rapport est qualitatif, sans note ni montant. */
export function gridForRole(fonction: string | null | undefined): ScoreGrid | null {
  if (!fonction) return null;
  const text = normalize(fonction);
  for (const entry of KEYWORDS) if (entry.pattern.test(text)) return entry.grid;
  return null;
}

export function scoreMinor(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  return value;
}

/** Montant exact en centièmes, sans flottant : plafond × note ÷ 100, arrondi au centime supérieur. */
export function cappedAmountMinor(capMinor: string, score: number, totalMax: number): string | null {
  if (!Number.isInteger(score) || score < 0 || score > totalMax || !/^\d+$/.test(capMinor)) return null;
  const cap = BigInt(capMinor);
  const divisor = BigInt(totalMax);
  const product = cap * BigInt(score) * BigInt(2);
  const rounded = (product + divisor) / (divisor * BigInt(2));
  return rounded.toString();
}

export function amountForScore(grid: ScoreGrid, score: number): string | null {
  if (!Number.isInteger(score) || score < 0 || score > grid.totalMax) return null;
  if (grid.rate.kind === 'cap') return cappedAmountMinor(grid.rate.capMinor, score, grid.totalMax);
  let found: string | null = null;
  for (const row of grid.rate.thresholds) if (score >= row.min) found = row.amountMinor;
  return found;
}

export function totalForScores(grid: ScoreGrid, scores: Partial<Record<ScoreKey, number | null>>): number | null {
  let total = 0;
  for (const { key } of grid.components) {
    const value = scores[key];
    const max = grid.maxima[key] ?? 0;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) return null;
    total += value;
  }
  return total;
}

export function evaluateScores(
  grid: ScoreGrid,
  value: unknown,
): { scores: Record<ScoreKey, number>; notes: Record<ScoreKey, string>; total: number; amountMinor: string; currency: 'USD' } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const rawScores = record.scores;
  const rawNotes = record.notes;
  if (!rawScores || typeof rawScores !== 'object' || Array.isArray(rawScores)
    || !rawNotes || typeof rawNotes !== 'object' || Array.isArray(rawNotes)) return null;
  const scores = {} as Record<ScoreKey, number>;
  const notes = {} as Record<ScoreKey, string>;
  for (const { key } of grid.components) {
    const points = (rawScores as Record<string, unknown>)[key];
    const note = (rawNotes as Record<string, unknown>)[key];
    if (typeof points !== 'number' || !Number.isInteger(points) || points < 0 || points > (grid.maxima[key] ?? 0)) return null;
    if (typeof note !== 'string' || !note.trim() || note.trim().length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note)) return null;
    scores[key] = points;
    notes[key] = note.trim();
  }
  const total = totalForScores(grid, scores);
  if (total === null) return null;
  const amountMinor = amountForScore(grid, total);
  if (amountMinor === null) return null;
  return { scores, notes, total, amountMinor, currency: grid.currency };
}

export function gridSummary(grid: ScoreGrid): string {
  if (grid.rate.kind === 'cap') {
    return `Plafond ${(Number(grid.rate.capMinor) / 100).toFixed(2)} USD × note ÷ ${grid.totalMax}.`;
  }
  return `Cinq paliers de ${(Number(grid.rate.thresholds[0].amountMinor) / 100).toFixed(0)} à ${(Number(grid.rate.thresholds[grid.rate.thresholds.length - 1].amountMinor) / 100).toFixed(0)} USD selon la note.`;
}

export const JOURNALIST_SCORE_MAXIMA = JOURNALIST_GRID.maxima;
export function journalistAmountForScore(score: number): string | null {
  return amountForScore(JOURNALIST_GRID, score);
}
export function technicianAmountForScore(score: number): string | null {
  return amountForScore(TECHNICIAN_GRID, score);
}
