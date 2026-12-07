import { createHash } from 'node:crypto';
import { EMISSION_TYPES, EMISSION_TYPE_LABELS, type EmissionType } from './emission-types';
import {
  amountForScore, gridForKey, JOURNALIST_GRID, maxOf, totalForScores,
  type AmountForScore, type ScoreGrid, type ScoreKey,
} from './score-grids';

export type { ScoreKey, ScoreMaxima, AmountForScore } from './score-grids';
export { JOURNALIST_GRID };

export const REPORT_COMPONENTS = JOURNALIST_GRID.components;

export type MonthlyReportStatus = 'draft' | 'validated' | 'sent' | 'cancelled';
export type ComponentStatus = 'valide_humain' | 'propose_ia' | 'estimation_ia' | 'a_completer' | 'non_applicable';
const COMPONENT_STATUSES: readonly ComponentStatus[] = ['valide_humain', 'propose_ia', 'estimation_ia', 'a_completer', 'non_applicable'];

/**
 * Empreinte du contenu destiné au collaborateur. Le client ne peut pas forger un PDF :
 * le serveur recalcule cette empreinte à partir du rapport enregistré en base.
 */
export function reportContentHash(report: {
  reportText: string; scores: Partial<Record<ScoreKey, number | null>> | null;
  scoreNotes: Partial<Record<ScoreKey, string>> | null; total: number | null; amountMinor: string | null; currency: string | null;
}): string {
  const scores = report.scores ?? {};
  const notes = report.scoreNotes ?? {};
  const canonical = JSON.stringify({
    text: report.reportText.trim(),
    scores: Object.keys(scores).sort().map((key) => [key, scores[key as ScoreKey] ?? null]),
    notes: Object.keys(notes).sort().map((key) => [key, (notes[key as ScoreKey] ?? '').trim()]),
    total: report.total, amountMinor: report.amountMinor, currency: report.currency,
  });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/** Contenu + version : sert de preuve de conformité du PDF envoyé. */
export function reportDocumentHash(report: Parameters<typeof reportContentHash>[0] & { id: string; version: number }): string {
  return createHash('sha256').update(`v${report.version}:${reportContentHash(report)}`, 'utf8').digest('hex');
}

export function isReportMonth(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= 2000 && year <= 9999;
}

export function monthBounds(month: string): { first: string; last: string; days: number } {
  if (!isReportMonth(month)) throw new RangeError('Mois invalide');
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7));
  const days = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return { first: `${month}-01`, last: `${month}-${String(days).padStart(2, '0')}`, days };
}

export function previousMonth(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
}

const MONTH_NAMES = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export function monthLabel(month: string): string {
  if (!isReportMonth(month)) return month;
  return `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

export function indicativeExpectedDays(month: string, contract?: { dateEffet: string; dateFin: string | null } | null): string[] {
  const { first, last, days } = monthBounds(month);
  const from = contract && contract.dateEffet > first ? contract.dateEffet : first;
  const to = contract?.dateFin && contract.dateFin < last ? contract.dateFin : last;
  const result: string[] = [];
  for (let day = 1; day <= days; day++) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    if (date < from || date > to) continue;
    if (new Date(`${date}T00:00:00Z`).getUTCDay() !== 0) result.push(date);
  }
  return result;
}

export interface ReportContract {
  id: string;
  version: number;
  type: 'CDD' | 'CDI';
  statut: string;
  fonction: string;
  lieu: string;
  dateEffet: string;
  dateFin: string | null;
  remunerationDeclaree: string;
  devise: 'CDF' | 'USD';
  clauses: string;
}
export interface ServerFraming {
  moisTermine: boolean;
  moisPartiel: boolean;
  contratApprouve: boolean;
  baremeApplicable: boolean;
  motifs: string[];
}
export interface BaremeRow { noteMin: number; noteMax: number; montant: string; devise: 'USD' }

export interface MonthlyReportInput {
  periode: string;
  dateGeneration: string;
  collaborateur: { prenom: string; nom: string; fonction: string; equipe: string; statutCollaboration: string; dateArrivee: string | null };
  contrat: ReportContract | null;
  grille: { cle: string; libelle: string; source: string; composantes: Array<{ cle: ScoreKey; libelle: string; pointsMax: number }>; bareme: BaremeRow[]; regles: string | null };
  calendrier: { joursAttendus: string[]; exceptions: Array<{ date: string; motif: string }>; source: string };
  activites: Array<{ date: string; statut: 'effectuee' | 'absence_signalee' | 'absence_justifiee'; description: string }> | null;
  declarations: Array<{ date: string; description: string; type: EmissionType | null; statut: 'pending' | 'approved' | 'rejected' | 'cancelled'; noteDecision: string }> | null;
  pointages: Array<{ date: string; arrivee: string | null; depart: string | null; note: string }> | null;
  correctionsPointage: Array<{ date: string; arrivee: string | null; depart: string | null; motif: string; statut: 'pending' | 'approved' | 'rejected' }> | null;
  absences: Array<{ debut: string; fin: string; categorie: string; statut: 'pending' | 'approved' | 'rejected' | 'cancelled'; noteDecision: string }> | null;
  videos: Array<{
    titre: string; url: string; role: string; datePrestation: string;
    statutContribution: 'pending' | 'approved' | 'rejected'; statutPrestation: string;
    vues: string | null; jaime: string | null; commentaires: string | null;
    dateReleve: string | null; indisponible: boolean;
    prime: { montant: string; devise: string; motif: string } | null;
  }> | null;
  notesEvaluateur: Partial<Record<ScoreKey, { points: number | null; justification: string }>>;
  remunerationExistante: { statut: string; montant: string | null; devise: string } | null;
  contestations: Array<{ date: string; categorie: string; statut: string; message: string }> | null;
  instructionsRH: string;
  cadrageServeur: ServerFraming;
}

export function minorToDecimal(minor: string): string {
  if (!/^\d+$/.test(minor)) throw new RangeError('Montant invalide');
  const padded = minor.padStart(3, '0');
  return `${padded.slice(0, -2).replace(/^0+(?=\d)/, '')}.${padded.slice(-2)}`;
}

export function deriveBareme(amountForScore: AmountForScore, totalMax = 100): BaremeRow[] {
  const rows: BaremeRow[] = [];
  for (let score = 0; score <= totalMax; score++) {
    const minor = amountForScore(score);
    if (minor === null) continue;
    const montant = minorToDecimal(minor);
    const previous = rows[rows.length - 1];
    if (previous && previous.montant === montant && previous.noteMax === score - 1) previous.noteMax = score;
    else rows.push({ noteMin: score, noteMax: score, montant, devise: 'USD' });
  }
  return rows;
}

export function buildGrid(grid: ScoreGrid, rules: string | null = grid.rules): MonthlyReportInput['grille'] {
  return {
    cle: grid.key,
    libelle: grid.label,
    source: grid.source,
    composantes: grid.components.map(({ key, label }) => ({ cle: key, libelle: label, pointsMax: maxOf(grid, key) })),
    bareme: deriveBareme((score) => amountForScore(grid, score), grid.totalMax),
    regles: rules,
  };
}

export function assessFraming(args: { month: string; today: string; grid: ScoreGrid | null; contract: Pick<ReportContract, 'type' | 'statut' | 'dateEffet' | 'dateFin'> | null }): ServerFraming {
  const { first, last } = monthBounds(args.month);
  const motifs: string[] = [];
  const moisTermine = args.today > last;
  if (!moisTermine) motifs.push('Le mois n’est pas terminé : l’analyse est provisoire et aucun montant n’est proposé.');
  const contract = args.contract;
  const contratApprouve = !!contract && contract.statut === 'accepted';
  if (!contract) motifs.push('Aucun contrat signé couvrant la période n’est enregistré : aucun montant ne peut être proposé.');
  else if (!contratApprouve) motifs.push('Le contrat couvrant la période n’est pas encore approuvé par la Direction : aucun montant n’est proposé.');
  const moisPartiel = !!contract && (contract.dateEffet > first || (contract.dateFin !== null && contract.dateFin < last));
  if (moisPartiel) motifs.push('Le contrat commence ou se termine en cours de mois ; le contrat ne prévoit pas de prorata : décision manuelle de la Direction requise.');
  const cdd = !!contract && contract.type === 'CDD';
  if (contract && !cdd) motifs.push('Le barème de la grille d’évaluation est prévu pour un CDD ; il ne s’applique pas à ce contrat.');
  const grid = args.grid;
  if (contract && cdd && !grid) {
    motifs.push('Aucune grille d’évaluation approuvée ne couvre la fonction du collaborateur : le rapport est qualitatif, sans note ni montant.');
  }
  return { moisTermine, moisPartiel, contratApprouve, baremeApplicable: moisTermine && contratApprouve && !moisPartiel && cdd && !!grid, motifs };
}

const sumMinor = (values: string[]) => values.reduce((total, value) => total + BigInt(value), BigInt(0));

export interface MonthlyFacts {
  joursAttendus: number;
  joursSansReleve: string[];
  prestationsEffectuees: number | null;
  absencesSignalees: number | null;
  absencesJustifiees: number | null;
  declarationsValidees: number | null;
  declarationsEnAttente: number | null;
  declarationsRefusees: number | null;
  declarationsParType: Array<{ type: string; label: string; total: number; validees: number }> | null;
  debats: { constates: number; validees: number; attendusIndicatifs: number; semainesCouvertes: number } | null;
  pointagesComplets: number | null;
  pointagesIncomplets: number | null;
  correctionsApprouvees: number | null;
  correctionsEnAttente: number | null;
  absencesApprouvees: number | null;
  absencesEnAttente: number | null;
  absencesRefusees: number | null;
  youtube: {
    disponible: boolean;
    contributionsValidees: number | null;
    contributionsEnAttente: number | null;
    videosIndisponibles: number | null;
    vues: string | null;
    jaime: string | null;
    commentaires: string | null;
  };
}

function count<T>(rows: T[] | null, predicate: (row: T) => boolean): number | null {
  return rows === null ? null : rows.filter(predicate).length;
}
function sumMetric(values: Array<string | null>): string | null {
  if (!values.length || values.some((value) => value === null || !/^\d+$/.test(value))) return null;
  return sumMinor(values as string[]).toString();
}
function isoWeekStart(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  const weekday = day.getUTCDay();
  day.setUTCDate(day.getUTCDate() - (weekday === 0 ? 6 : weekday - 1));
  return day.toISOString().slice(0, 10);
}

export function computeMonthlyFacts(input: MonthlyReportInput): MonthlyFacts {
  const expected = input.calendrier.joursAttendus;
  const covered = new Set<string>();
  for (const row of input.activites ?? []) covered.add(row.date);
  for (const row of input.declarations ?? []) if (row.statut !== 'cancelled' && row.statut !== 'rejected') covered.add(row.date);
  for (const row of input.absences ?? []) {
    if (row.statut !== 'approved') continue;
    for (const date of expected) if (date >= row.debut && date <= row.fin) covered.add(date);
  }
  for (const row of input.calendrier.exceptions) covered.add(row.date);
  const joursSansReleve = input.activites === null && input.declarations === null ? [] : expected.filter((date) => !covered.has(date));

  const eligible = (input.videos ?? []).filter((video) => video.statutContribution === 'approved' && video.statutPrestation === 'approved');
  const measurable = eligible.filter((video) => !video.indisponible);
  const declared = input.declarations === null ? null : input.declarations.filter((row) => row.statut !== 'cancelled' && row.statut !== 'rejected');
  const declarationsParType = declared === null ? null : [
    ...EMISSION_TYPES.map((type) => {
      const rows = declared.filter((row) => row.type === type);
      return { type, label: EMISSION_TYPE_LABELS[type], total: rows.length, validees: rows.filter((row) => row.statut === 'approved').length };
    }),
    (() => {
      const rows = declared.filter((row) => row.type === null || row.type === undefined);
      return { type: 'non_precise', label: 'Non précisé', total: rows.length, validees: rows.filter((row) => row.statut === 'approved').length };
    })(),
  ].filter((item) => item.total > 0);
  const semainesCouvertes = new Set(input.calendrier.joursAttendus.map((date) => isoWeekStart(date))).size;
  const debats = declared === null ? null : {
    constates: declared.filter((row) => row.type === 'debat').length,
    validees: declared.filter((row) => row.type === 'debat' && row.statut === 'approved').length,
    attendusIndicatifs: semainesCouvertes,
    semainesCouvertes,
  };
  return {
    joursAttendus: expected.length,
    joursSansReleve,
    prestationsEffectuees: count(input.activites, (row) => row.statut === 'effectuee'),
    absencesSignalees: count(input.activites, (row) => row.statut === 'absence_signalee'),
    absencesJustifiees: count(input.activites, (row) => row.statut === 'absence_justifiee'),
    declarationsValidees: count(input.declarations, (row) => row.statut === 'approved'),
    declarationsEnAttente: count(input.declarations, (row) => row.statut === 'pending'),
    declarationsRefusees: count(input.declarations, (row) => row.statut === 'rejected'),
    declarationsParType,
    debats,
    pointagesComplets: count(input.pointages, (row) => !!row.arrivee && !!row.depart),
    pointagesIncomplets: count(input.pointages, (row) => !row.arrivee || !row.depart),
    correctionsApprouvees: count(input.correctionsPointage, (row) => row.statut === 'approved'),
    correctionsEnAttente: count(input.correctionsPointage, (row) => row.statut === 'pending'),
    absencesApprouvees: count(input.absences, (row) => row.statut === 'approved'),
    absencesEnAttente: count(input.absences, (row) => row.statut === 'pending'),
    absencesRefusees: count(input.absences, (row) => row.statut === 'rejected'),
    youtube: {
      disponible: input.videos !== null,
      contributionsValidees: input.videos === null ? null : eligible.length,
      contributionsEnAttente: count(input.videos, (video) => video.statutContribution === 'pending' || (video.statutContribution === 'approved' && video.statutPrestation !== 'approved')),
      videosIndisponibles: input.videos === null ? null : eligible.length - measurable.length,
      vues: sumMetric(measurable.map((video) => video.vues)),
      jaime: sumMetric(measurable.map((video) => video.jaime)),
      commentaires: sumMetric(measurable.map((video) => video.commentaires)),
    },
  };
}

export interface ReportComponent {
  cle: ScoreKey;
  libelle: string;
  pointsMax: number;
  points: number | null;
  fourchette: [number, number] | null;
  statut: ComponentStatus;
  clause: string;
  regleAppliquee: string | null;
  preuves: string[];
  justification: string;
  aVerifier: string[];
}

export interface MonthlyAnalysis {
  statut: 'complet' | 'incomplet' | 'bloque';
  mois: string;
  grille: { cle: string; libelle: string; youtube: boolean } | null;
  resume: string;
  confiance: { niveau: 'haute' | 'moyenne' | 'faible'; motif: string };
  cadrage: ServerFraming & { commentaire: string; sourceJoursAttendus: string };
  faits: MonthlyFacts;
  activites: { repartition: Array<{ nature: string; nombre: number; exemples: string[] }>; synthese: string };
  presence: { commentaire: string };
  youtube: { commentaire: string };
  evaluation: { sourceNotes: 'evaluateur' | 'proposition_ia' | 'mixte' | 'aucune'; composantes: ReportComponent[]; total: number | null; totalMax: number };
  remuneration: {
    baremeConnu: boolean;
    tranche: { noteMin: number; noteMax: number } | null;
    montantPropose: string | null;
    devise: 'USD' | null;
    fourchetteMontant: [string, string] | null;
    detailCalcul: string;
    ecarts: string[];
    reserve: string;
  };
  donneesManquantes: string[];
  pointsAVerifier: string[];
  rapportCollaborateur: string;
  noteInterne: string;
  correctionsServeur: string[];
}

export const DEFAULT_RESERVE = 'Estimation indicative produite par un assistant, à valider par la Direction. Elle ne constitue ni une décision, ni un montant dû, ni un paiement.';

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const HAS_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
export function cleanText(value: unknown, max: number, multiline = false): string {
  if (typeof value !== 'string') return '';
  let text = value.replace(CONTROL, '').replace(/\r\n?/g, '\n');
  if (!multiline) text = text.replace(/\s+/g, ' ');
  else text = text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  text = text.trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
function cleanList(value: unknown, maxItems = 30, maxLength = 400): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => cleanText(item, maxLength)).filter(Boolean).slice(0, maxItems);
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value as T : fallback;
}
function points(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : null;
}
function plainReport(value: unknown): string {
  return cleanText(value, 8000, true)
    .split('\n')
    .map((line) => line.replace(/^\s{0,3}#{1,6}\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[-*•]\s+/, ''))
    .join('\n')
    .trim();
}

export interface HumanScore { points: number; justification: string }
export interface AnalysisContext {
  month: string;
  grid: ScoreGrid | null;
  framing: ServerFraming;
  facts: MonthlyFacts;
  sourceJoursAttendus: string;
  humanScores?: Partial<Record<ScoreKey, HumanScore>>;
}

export function sumScores(values: Array<number | null>): number | null {
  return values.every((value) => value !== null) ? (values as number[]).reduce((a, b) => a + b, 0) : null;
}

export function trancheFor(total: number | null, bareme: BaremeRow[]): { noteMin: number; noteMax: number } | null {
  if (total === null) return null;
  const row = bareme.find((item) => total >= item.noteMin && total <= item.noteMax);
  return row ? { noteMin: row.noteMin, noteMax: row.noteMax } : null;
}

export function validateAiAnalysis(raw: unknown, ctx: AnalysisContext): MonthlyAnalysis | null {
  const root = record(raw);
  const rapportCollaborateur = plainReport(root.rapportCollaborateur);
  if (!rapportCollaborateur || rapportCollaborateur.length < 80) return null;
  const corrections: string[] = [];
  const grid = ctx.grid;
  const applicable = ctx.framing.baremeApplicable && !!grid;

  const rawEvaluation = record(root.evaluation);
  const rawComponents = Array.isArray(rawEvaluation.composantes) ? rawEvaluation.composantes.map(record) : [];
  const composantes: ReportComponent[] = (grid?.components ?? []).map(({ key, label }) => {
    const max = grid ? maxOf(grid, key) : 0;
    const found = rawComponents.find((item) => typeof item.cle === 'string' && item.cle.toLowerCase().trim() === key);
    const human = ctx.humanScores?.[key];
    if (!found && !human) {
      corrections.push(`Composante « ${label} » absente de la réponse IA : marquée à compléter.`);
      return { cle: key, libelle: label, pointsMax: max, points: null, fourchette: null, statut: 'a_completer', clause: '', regleAppliquee: null, preuves: [], justification: 'Non évaluée par l’assistant.', aVerifier: [] };
    }
    const item = found ?? {};
    let statut = oneOf(item.statut, COMPONENT_STATUSES, 'a_completer');
    let value = points(item.points, max);
    if (item.points !== null && item.points !== undefined && value === null) corrections.push(`Note IA invalide pour « ${label} » (hors de 0 à ${max} ou non entière) : ignorée.`);
    let fourchette: [number, number] | null = null;
    if (Array.isArray(item.fourchette) && item.fourchette.length === 2) {
      const low = points(item.fourchette[0], max); const high = points(item.fourchette[1], max);
      if (low !== null && high !== null && low <= high) fourchette = [low, high];
    }
    let justification = cleanText(item.justification, 1500);
    if (human) {
      if (value !== null && value !== human.points) corrections.push(`« ${label} » : la note saisie par l’évaluateur (${human.points}) remplace la note proposée par l’IA (${value}).`);
      value = human.points; statut = 'valide_humain'; fourchette = null; justification = human.justification;
    } else if (statut === 'valide_humain') {
      corrections.push(`« ${label} » : l’IA indiquait une note validée par un humain alors qu’aucune note d’évaluateur n’existe ; statut ramené à « estimation IA ».`);
      statut = 'estimation_ia';
    }
    if (value === null && (statut === 'valide_humain' || statut === 'propose_ia' || statut === 'estimation_ia')) statut = 'a_completer';
    if (value !== null && (statut === 'a_completer' || statut === 'non_applicable')) value = null;
    if (fourchette && value !== null && (value < fourchette[0] || value > fourchette[1])) fourchette = null;
    return {
      cle: key, libelle: label, pointsMax: max, points: value, fourchette, statut,
      clause: cleanText(item.clause, 600),
      regleAppliquee: cleanText(item.regleAppliquee, 600) || null,
      preuves: cleanList(item.preuves, 20, 300),
      justification: justification || 'Justification non fournie.',
      aVerifier: cleanList(item.aVerifier, 10, 300),
    };
  });

  const totalMax = grid ? grid.totalMax : 0;
  const total = composantes.length ? sumScores(composantes.map((item) => item.points)) : null;
  const aiTotal = rawEvaluation.total;
  if (typeof aiTotal === 'number' && aiTotal !== total) corrections.push(`Total recalculé par le serveur : ${total ?? 'non calculable'} (l’IA indiquait ${aiTotal}).`);

  const bareme = grid ? deriveBareme((score) => amountForScore(grid, score), grid.totalMax) : [];
  const montantPropose = applicable && grid && total !== null ? amountForScore(grid, total) : null;
  let fourchetteMontant: [string, string] | null = null;
  if (applicable && grid && total === null && composantes.length) {
    const lows = composantes.map((item) => item.points ?? item.fourchette?.[0] ?? null);
    const highs = composantes.map((item) => item.points ?? item.fourchette?.[1] ?? null);
    const low = sumScores(lows); const high = sumScores(highs);
    if (low !== null && high !== null) {
      const a = amountForScore(grid, low); const b = amountForScore(grid, high);
      if (a !== null && b !== null) fourchetteMontant = [a, b];
    }
  }
  const rawRemuneration = record(root.remuneration);
  if (!applicable && (rawRemuneration.montantPropose ?? null) !== null) corrections.push('Montant proposé par l’IA supprimé : le barème ne s’applique pas à cette période (voir le cadrage).');

  const tranche = applicable ? trancheFor(total, bareme) : null;
  const rows = composantes.map((item) => `${item.libelle} ${item.points ?? '?'}/${item.pointsMax}`).join(' + ');
  const detailCalcul = !grid
    ? `Aucune grille d’évaluation approuvée pour cette fonction : rapport qualitatif, sans note ni montant. ${ctx.framing.motifs.join(' ')}`
    : !applicable
      ? `Aucun montant : ${ctx.framing.motifs.join(' ') || 'barème non applicable.'}`
      : total === null
        ? `Total non calculable : au moins une composante reste à compléter (${rows}).`
        : grid.rate.kind === 'cap'
          ? `${rows} = ${total}/${totalMax}. Le contrat plafonne la rémunération à ${minorToDecimal(grid.rate.capMinor)} USD par mois, sans table de tranches : montant = ${minorToDecimal(grid.rate.capMinor)} × ${total} ÷ ${totalMax} = ${minorToDecimal(montantPropose as string)} USD.`
          : `${rows} = ${total}/${totalMax}. Tranche ${tranche?.noteMin}–${tranche?.noteMax} du barème contractuel : ${minorToDecimal(montantPropose as string)} USD.`;

  const declaredStatut = oneOf(root.statut, ['complet', 'incomplet', 'bloque'] as const, 'incomplet');
  let statut = declaredStatut;
  if (statut === 'complet' && (total === null || montantPropose === null)) statut = 'incomplet';
  if (!ctx.framing.contratApprouve && statut !== 'bloque') statut = 'incomplet';

  const humanCount = composantes.filter((item) => item.statut === 'valide_humain').length;
  const aiCount = composantes.filter((item) => item.statut === 'propose_ia' || item.statut === 'estimation_ia').length;
  const sourceNotes = humanCount && aiCount ? 'mixte' : humanCount ? 'evaluateur' : aiCount ? 'proposition_ia' : 'aucune';

  const rawActivities = record(root.activites);
  const repartition = (Array.isArray(rawActivities.repartition) ? rawActivities.repartition : []).map(record).map((item) => ({
    nature: cleanText(item.nature, 80),
    nombre: typeof item.nombre === 'number' && Number.isInteger(item.nombre) && item.nombre >= 0 ? item.nombre : 0,
    exemples: cleanList(item.exemples, 5, 200),
  })).filter((item) => item.nature && item.nombre > 0).slice(0, 12);

  const reserve = cleanText(rawRemuneration.reserve, 600);
  const rawConfidence = record(root.confiance);
  return {
    statut,
    mois: ctx.month,
    grille: grid ? { cle: grid.key, libelle: grid.label, youtube: grid.showsYoutube } : null,
    resume: cleanText(root.resume, 1200),
    confiance: { niveau: oneOf(rawConfidence.niveau, ['haute', 'moyenne', 'faible'] as const, 'faible'), motif: cleanText(rawConfidence.motif, 600) },
    cadrage: { ...ctx.framing, commentaire: cleanText(record(root.cadrage).commentaire, 800), sourceJoursAttendus: ctx.sourceJoursAttendus },
    faits: ctx.facts,
    activites: { repartition, synthese: cleanText(rawActivities.synthese, 1500) },
    presence: { commentaire: cleanText(record(root.presence).commentaire, 1000) },
    youtube: { commentaire: cleanText(record(root.youtube).commentaire, 1000) },
    evaluation: { sourceNotes, composantes, total, totalMax },
    remuneration: {
      baremeConnu: applicable,
      tranche,
      montantPropose,
      devise: montantPropose !== null || fourchetteMontant !== null ? 'USD' : null,
      fourchetteMontant,
      detailCalcul,
      ecarts: cleanList(rawRemuneration.ecarts, 10, 400),
      reserve: reserve.length >= 40 ? reserve : DEFAULT_RESERVE,
    },
    donneesManquantes: cleanList(root.donneesManquantes),
    pointsAVerifier: cleanList(root.pointsAVerifier),
    rapportCollaborateur,
    noteInterne: cleanText(root.noteInterne, 3000, true),
    correctionsServeur: corrections,
  };
}

export interface HumanEvaluationDraft {
  scores: Partial<Record<ScoreKey, number | null>>;
  notes: Partial<Record<ScoreKey, string>>;
}

export function parseHumanDraft(value: unknown, grid: ScoreGrid): HumanEvaluationDraft | null {
  const root = record(value);
  const rawScores = record(root.scores); const rawNotes = record(root.notes);
  const scores: HumanEvaluationDraft['scores'] = {}; const notes: HumanEvaluationDraft['notes'] = {};
  for (const { key } of grid.components) {
    const score = rawScores[key];
    if (score !== undefined && score !== null) {
      if (points(score, maxOf(grid, key)) === null) return null;
      scores[key] = score as number;
    } else scores[key] = null;
    const note = rawNotes[key];
    if (note !== undefined && note !== null) {
      if (typeof note !== 'string' || note.length > 2000 || HAS_CONTROL.test(note)) return null;
      notes[key] = note.trim();
    } else notes[key] = '';
  }
  return { scores, notes };
}

export const MISSING_JUSTIFICATION = 'Note saisie par l’évaluateur, sans justification écrite.';

export function humanScoresFrom(grid: ScoreGrid | null, draft: HumanEvaluationDraft | null | undefined): Partial<Record<ScoreKey, HumanScore>> {
  const result: Partial<Record<ScoreKey, HumanScore>> = {};
  if (!grid || !draft) return result;
  for (const { key } of grid.components) {
    const value = draft.scores[key];
    if (typeof value !== 'number') continue;
    const note = draft.notes[key]?.trim();
    result[key] = { points: value, justification: note || MISSING_JUSTIFICATION };
  }
  return result;
}

export function validReportText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = cleanText(value, 8000, true);
  return text.length >= 80 && text.length <= 8000 ? text : null;
}

export interface MonthlyReportRecord {
  id: string;
  collaboratorId: string;
  collaborator: { firstName: string; lastName: string; jobTitle: string; team: string };
  month: string;
  status: MonthlyReportStatus;
  analysis: MonthlyAnalysis;
  aiProvider: string;
  aiModel: string;
  reportText: string;
  internalNote: string;
  scores: Partial<Record<ScoreKey, number | null>> | null;
  scoreNotes: Partial<Record<ScoreKey, string>> | null;
  total: number | null;
  amountMinor: string | null;
  currency: 'CDF' | 'USD' | null;
  generatedBy: string;
  validatedBy: string | null;
  validatedAt: string | null;
  sentTo: string | null;
  sentAt: string | null;
  sentBy: string | null;
  documentProof: DocumentProof | null;
  remunerationId: string | null;
  remunerationAction: 'created' | 'updated' | 'skipped_validated' | 'none' | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}
export type MonthlyReportSummary = Pick<MonthlyReportRecord, 'id' | 'month' | 'status' | 'total' | 'amountMinor' | 'currency' | 'version' | 'updatedAt'>;

export interface DocumentProof {
  sha256: string;
  contentSha256: string;
  byteSize: number;
  pageCount: number;
  verifiedAt: string;
  verifiedBy: string;
}

export type DeliveryChannel = 'email' | 'download' | 'link';
export type DeliveryStatus = 'sent' | 'failed' | 'ready';

export interface ReportDelivery {
  id: string;
  reportId: string;
  month: string;
  channel: DeliveryChannel;
  recipient: string;
  status: DeliveryStatus;
  error: string;
  fileName: string;
  byteSize: number;
  reportVersion: number;
  amountMinor: string | null;
  currency: 'CDF' | 'USD' | null;
  total: number | null;
  actorEmail: string;
  createdAt: string;
}

export const DELIVERY_CHANNEL_LABELS: Record<DeliveryChannel, string> = {
  email: 'E-mail',
  download: 'Téléchargement',
  link: 'Lien de téléchargement',
};
export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  sent: 'Envoyé',
  failed: 'Échec',
  ready: 'Fichier prêt',
};

/** Empreinte SHA-256 attendue de tout PDF de rapport généré par l'application (pied de page interne). */
export const PDF_PROOF_PREFIX = 'WAB-RH-PDF:';

export const MONTHLY_REPORT_STATUS_LABELS: Record<MonthlyReportStatus, string> = {
  draft: 'Brouillon',
  validated: 'Validé',
  sent: 'Envoyé',
  cancelled: 'Annulé',
};

export function reportGrid(report: Pick<MonthlyReportRecord, 'analysis'>): ScoreGrid | null {
  const key = report.analysis?.grille?.cle;
  if (key) return gridForKey(key);
  return null;
}

export function totalForGrid(grid: ScoreGrid | null, scores: Partial<Record<ScoreKey, number | null>> | null | undefined): number | null {
  return grid && scores ? totalForScores(grid, scores) : null;
}

/** Retire la section de fin « À vérifier ou à compléter » des rapports IA destinés au collaborateur. */
export function stripReportCaveats(value: string): string {
  const lines = value.split(/\r?\n/);
  const index = lines.findIndex((line) => {
    const normalized = line.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.:]+$/, '');
    return normalized === 'a verifier ou a completer';
  });
  return (index >= 0 ? lines.slice(0, index) : lines).join('\n').trimEnd();
}

/**
 * Recompose le texte destiné au collaborateur à partir des notes et justifications
 * saisies par l'évaluateur, sans inventer de fait ni de montant.
 */
export function buildCollaboratorReportText(input: {
  previousText: string;
  grid: ScoreGrid | null;
  scores: Partial<Record<ScoreKey, number | null>> | null | undefined;
  notes: Partial<Record<ScoreKey, string>> | null | undefined;
}): string {
  const base = stripReportCaveats(input.previousText).trim();
  const marker = base.search(/^Appréciation du mois\s*$/im);
  const kept = (marker >= 0 ? base.slice(0, marker) : base).trim();
  const parts: string[] = [];
  if (kept) parts.push(kept);
  if (input.grid) {
    const rows = input.grid.components.map(({ key, label }) => {
      const score = input.scores?.[key];
      const note = input.notes?.[key]?.trim();
      return `- ${label} : ${typeof score === 'number' ? `${score} / ${input.grid!.maxima[key] ?? 0}` : 'non renseignée'}${note ? ` — ${note}` : ''}`;
    });
    const total = totalForGrid(input.grid, input.scores ?? null);
    parts.push('Évaluation du mois', ...rows, `Note totale : ${total !== null ? `${total} / ${input.grid.totalMax}` : 'en attente des notes'}.`);
  }
  parts.push('Appréciation du mois', input.grid && totalForGrid(input.grid, input.scores ?? null) !== null
    ? 'Les notes et justifications ci-dessus ont été arrêtées par la Direction pour la période. Elles complètent les faits enregistrés dans Wab-Redaction ; aucune retenue ni sanction automatique n’en découle.'
    : 'Les faits enregistrés dans Wab-Redaction sont disponibles ; l’appréciation chiffrée reste à établir par la Direction.');
  return parts.join('\n\n').slice(0, 8000).trim();
}
