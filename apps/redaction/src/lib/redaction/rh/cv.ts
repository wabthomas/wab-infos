/**
 * Module CV des collaborateurs — noyau pur (aucune dépendance serveur) : types, validation stricte,
 * filtrage HTML par liste blanche, indicateur de complétude et contrôles de cohérence non bloquants.
 * Partagé par l'éditeur, l'API, le moteur de mise en page et les tests.
 * Règles du dépôt : rien n'est inventé, une donnée manquante reste vide, aucun remplacement automatique.
 */

export type CvSectionKind =
  | 'profil' | 'experience' | 'formation' | 'langues' | 'competences' | 'references' | 'certificats'
  | 'realisations' | 'projets' | 'benevolat' | 'interets' | 'liens' | 'declaration' | 'personnalisee';

export interface CvEntry {
  id: string;
  /** Ligne principale : poste, diplôme, langue, compétence, nom… */
  title: string;
  /** Seconde ligne : employeur, établissement, organisme, rôle… */
  subtitle: string;
  /** Date de début (YYYY-MM-DD ou vide). */
  start: string;
  /** Date de fin (YYYY-MM-DD ou vide). */
  end: string;
  current: boolean;
  location: string;
  /** Lien http(s) ou mailto, validé ; vide si absent. */
  link: string;
  /** Niveau (langues, compétences) — texte libre court. */
  level: string;
  /** Corps HTML déjà filtré (voir sanitizeCvHtml), au plus 4 000 caractères. */
  text: string;
  /** Masquer sans supprimer (œil de la capture FlowCV) : l'entrée invisibles n'est ni imprimée ni comptée. */
  visible: boolean;
}

export interface CvSection {
  id: string;
  kind: CvSectionKind;
  /** Renommage libre (« Edit Heading ») ; vide = libellé par défaut de la rubrique. */
  title: string;
  /** Masquer sans supprimer. */
  visible: boolean;
  entries: CvEntry[];
}

export interface CvContent { sections: CvSection[] }

export type CvTemplate = 'classique' | 'wab' | 'sobre';
export type CvAccent = 'rouge' | 'bleu' | 'vert' | 'violet' | 'ardoise';
export type CvPhotoMode = 'ronde' | 'carree' | 'masquee';
export type CvDateFormat = 'fr' | 'iso' | 'long';
export type CvDensity = 'compact' | 'normal' | 'aere';

export interface CvSettings {
  template: CvTemplate;
  accent: CvAccent;
  photo: CvPhotoMode;
  dateFormat: CvDateFormat;
  density: CvDensity;
}

export const DEFAULT_CV_SETTINGS: CvSettings = { template: 'classique', accent: 'rouge', photo: 'ronde', dateFormat: 'fr', density: 'normal' };

export const CV_ACCENTS: Record<CvAccent, string> = { rouge: '#a4213d', bleu: '#1d4ed8', vert: '#047857', violet: '#6d28d9', ardoise: '#334155' };

export const MAX_CV_SECTIONS = 24;
export const MAX_CV_ENTRIES_PER_SECTION = 30;
export const MAX_CV_ENTRIES_TOTAL = 120;
export const MAX_CV_TEXT = 4_000;
export const MAX_CV_CONTENT_CHARS = 400_000;
export const MAX_CV_LINKS = 20;
export const MAX_CV_REQUEST_MESSAGE = 500;
export const MAX_CV_CORRECTION_REASON = 500;
export const MAX_CV_SIGNATURE_BYTES = 400_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Champs affichés par rubrique : évite d'imposer des champs inutiles et borne la validation. */
export interface SectionShape {
  title?: 'poste' | 'diplome' | 'langue' | 'competence' | 'nom' | 'certificat' | 'realisation' | 'projet' | 'role' | 'interet' | 'libelle' | 'libre';
  subtitle?: boolean;
  dates?: boolean;
  current?: boolean;
  location?: boolean;
  link?: 'url' | 'contact';
  level?: boolean;
  text?: boolean;
  entries: boolean;
}

export const CV_SECTION_KINDS: readonly CvSectionKind[] = [
  'profil', 'experience', 'formation', 'langues', 'competences', 'references', 'certificats',
  'realisations', 'projets', 'benevolat', 'interets', 'liens', 'declaration', 'personnalisee',
];

export const CV_SECTION_SHAPES: Record<CvSectionKind, SectionShape> = {
  profil: { text: true, entries: true },
  experience: { title: 'poste', subtitle: true, dates: true, current: true, location: true, text: true, entries: true },
  formation: { title: 'diplome', subtitle: true, dates: true, current: true, location: true, level: true, text: true, entries: true },
  langues: { title: 'langue', level: true, entries: true },
  competences: { title: 'competence', level: true, entries: true },
  references: { title: 'nom', subtitle: true, link: 'contact', text: true, entries: true },
  certificats: { title: 'certificat', subtitle: true, dates: true, text: true, entries: true },
  realisations: { title: 'realisation', subtitle: true, dates: true, link: 'url', text: true, entries: true },
  projets: { title: 'projet', subtitle: true, dates: true, link: 'url', text: true, entries: true },
  benevolat: { title: 'role', subtitle: true, dates: true, text: true, entries: true },
  interets: { title: 'interet', text: true, entries: true },
  liens: { title: 'libelle', link: 'url', entries: true },
  declaration: { entries: false },
  personnalisee: { title: 'libre', subtitle: true, dates: true, location: true, link: 'url', text: true, entries: true },
};

/** Libellés fixes des rubriques, en français et en anglais (les intitulés sont traduits, jamais le contenu). */
export const CV_SECTION_LABELS: Record<CvSectionKind, { fr: string; en: string }> = {
  profil: { fr: 'Profil professionnel', en: 'Professional profile' },
  experience: { fr: 'Expérience', en: 'Experience' },
  formation: { fr: 'Formations', en: 'Education' },
  langues: { fr: 'Langues', en: 'Languages' },
  competences: { fr: 'Compétences', en: 'Skills' },
  references: { fr: 'Références', en: 'References' },
  certificats: { fr: 'Certificats', en: 'Certificates' },
  realisations: { fr: 'Réalisations et publications', en: 'Achievements and publications' },
  projets: { fr: 'Projets', en: 'Projects' },
  benevolat: { fr: 'Bénévolat', en: 'Volunteering' },
  interets: { fr: 'Centres d’intérêt', en: 'Interests' },
  liens: { fr: 'Liens', en: 'Links' },
  declaration: { fr: 'Déclaration', en: 'Declaration' },
  personnalisee: { fr: 'Rubrique personnalisée', en: 'Custom section' },
};

/** Rubriques proposées par défaut (structure FlowCV des captures), dans l'ordre d'affichage. */
export const DEFAULT_CV_SECTION_ORDER: readonly CvSectionKind[] = [
  'profil', 'experience', 'formation', 'langues', 'competences', 'references', 'certificats', 'declaration',
];

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function date(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === s;
}

/** Lien accepté : http(s) ou mailto, jamais javascript: ni autre schéma. */
export function validCvLink(value: unknown, max = 300): value is string {
  if (typeof value !== 'string') return false;
  const link = value.trim();
  if (!link || link.length > max || CONTROL.test(link) || /\s/.test(link)) return false;
  return /^https?:\/\/[^\s]+$/i.test(link) || /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(link);
}

export function isCvUrlLink(value: unknown, max = 300): value is string {
  return typeof value === 'string' && !CONTROL.test(value.trim()) && value.trim().length > 0 && value.trim().length <= max
    && /^https?:\/\/[^\s]+$/i.test(value.trim());
}

/** Texte court : trim, longueur bornée, sans caractère de contrôle. Vide autorisé sauf indication. */
function shortText(value: unknown, max: number): string | null {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text.length > max || CONTROL.test(text)) return null;
  return text;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" };
function decodeEntities(input: string): string {
  return input.replace(/&(?:amp|lt|gt|quot|#39|apos);/gi, (match) => ENTITIES[match.toLowerCase()] ?? match);
}
function escapeText(input: string): string {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Filtrage HTML par liste blanche : p, br, strong, b, em, i, u, ul, ol, li et a[href http(s)/mailto].
 * Toute autre balise est supprimée (son texte est conservé), tout attribut est supprimé.
 * Fonction pure, sans DOM : utilisable côté serveur comme côté client, et testable.
 */
export function sanitizeCvHtml(input: unknown): string {
  if (typeof input !== 'string' || !input) return '';
  // Le contenu de script/style/title est supprimé avec sa balise (jamais conservé comme texte).
  const source = decodeEntities(input.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|title)\b[^>]*>[\s\S]*?<\/\1>/gi, ''));
  const allowed = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'a']);
  const tokens = source.match(/<\/?[a-zA-Z][^>]*>|[^<]+/g) ?? [];
  const stack: string[] = [];
  let out = '';
  for (const token of tokens) {
    if (token.startsWith('<')) {
      const closing = token.startsWith('</');
      const nameMatch = token.match(/^<\/?([a-zA-Z][a-zA-Z0-9]*)/);
      const name = (nameMatch?.[1] ?? '').toLowerCase();
      if (!allowed.has(name)) continue;
      if (closing) {
        const index = stack.lastIndexOf(name);
        if (index >= 0) {
          for (let i = stack.length - 1; i >= index; i -= 1) out += `</${stack[i]}>`;
          stack.length = index;
        }
        continue;
      }
      if (name === 'br') { out += '<br>'; continue; }
      if (name === 'a') {
        const hrefMatch = token.match(/href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
        const href = decodeEntities(hrefMatch ? (hrefMatch[2] ?? hrefMatch[3] ?? hrefMatch[4] ?? '') : '').trim();
        if (!isCvUrlLink(href) && !/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(href)) { out += ''; continue; }
        stack.push('a');
        out += `<a href="${escapeText(href)}">`;
        continue;
      }
      stack.push(name);
      out += `<${name}>`;
      continue;
    }
    const text = escapeText(token);
    if (text) out += stack.length ? text : text;
  }
  while (stack.length) out += `</${stack.pop()}>`;
  return out;
}

/** Balises et longueur acceptées pour le corps d'une entrée, une fois filtré. */
function sanitizeEntryText(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') return null;
  const clean = sanitizeCvHtml(value);
  return clean.length > MAX_CV_TEXT ? null : clean;
}

function emptyEntry(id: string): CvEntry {
  return { id, title: '', subtitle: '', start: '', end: '', current: false, location: '', link: '', level: '', text: '', visible: true };
}

function validateEntry(raw: unknown, shape: SectionShape): CvEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.id !== 'string' || !UUID.test(v.id)) return null;
  const entry = emptyEntry(v.id);
  if (v.visible !== undefined && typeof v.visible !== 'boolean') return null;
  entry.visible = v.visible !== false;
  // Une entrée entièrement vide est tolérée (brouillon auto-enregistré) ; elle ne sera ni imprimée ni comptée.
  const fields: Array<[keyof CvEntry, keyof SectionShape, number]> = [
    ['title', 'title', 160], ['subtitle', 'subtitle', 160], ['location', 'location', 120], ['level', 'level', 60],
  ];
  for (const [key, shapeKey, max] of fields) {
    if (!shape[shapeKey]) continue;
    const value = shortText(v[key], max);
    if (value === null) return null;
    (entry as unknown as Record<string, unknown>)[key] = value;
  }
  if (shape.dates) {
    for (const key of ['start', 'end'] as const) {
      const value = v[key];
      if (value === undefined || value === null || value === '') { entry[key] = ''; continue; }
      if (!date(value)) return null;
      entry[key] = value;
    }
    if (v.current !== undefined && typeof v.current !== 'boolean') return null;
    entry.current = v.current === true;
    // Fin antérieure au début : contrôle de cohérence non bloquant, pas un rejet (idéal §9.2).
  }
  if (shape.link) {
    const value = v.link;
    if (value === undefined || value === null || value === '') entry.link = '';
    else {
      const link = typeof value === 'string' ? value.trim() : null;
      if (link === null) return null;
      const ok = shape.link === 'url' ? isCvUrlLink(link) : validCvLink(link);
      if (!ok) return null;
      entry.link = link;
    }
  }
  if (shape.text) {
    const text = sanitizeEntryText(v.text);
    if (text === null) return null;
    entry.text = text;
  }
  return entry;
}

function validateSection(raw: unknown, seenIds: Set<string>, seenEntryIds: Set<string>): CvSection | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.id !== 'string' || !UUID.test(v.id) || seenIds.has(v.id)) return null;
  if (typeof v.kind !== 'string' || !CV_SECTION_KINDS.includes(v.kind as CvSectionKind)) return null;
  const kind = v.kind as CvSectionKind;
  const shape = CV_SECTION_SHAPES[kind];
  if (typeof v.visible !== 'boolean') return null;
  const title = shortText(v.title, 120);
  if (title === null) return null;
  seenIds.add(v.id);
  if (!shape.entries) return { id: v.id, kind, title: title ?? '', visible: v.visible, entries: [] };
  if (!Array.isArray(v.entries) || v.entries.length > MAX_CV_ENTRIES_PER_SECTION) return null;
  const entries: CvEntry[] = [];
  for (const rawEntry of v.entries) {
    const entry = validateEntry(rawEntry, shape);
    if (!entry || seenEntryIds.has(entry.id)) return null;
    seenEntryIds.add(entry.id);
    entries.push(entry);
  }
  return { id: v.id, kind, title: title ?? '', visible: v.visible, entries };
}

/** Validation serveur stricte du contenu : rubriques connues, longueurs bornées, liens et HTML filtrés. */
export function validateCvContent(raw: unknown): CvContent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  if (!Array.isArray(v.sections) || v.sections.length > MAX_CV_SECTIONS) return null;
  const seenIds = new Set<string>();
  const seenEntryIds = new Set<string>();
  const sections: CvSection[] = [];
  let entryCount = 0;
  let linkCount = 0;
  for (const rawSection of v.sections) {
    const section = validateSection(rawSection, seenIds, seenEntryIds);
    if (!section) return null;
    entryCount += section.entries.length;
    linkCount += section.entries.filter((entry) => entry.link).length;
    sections.push(section);
  }
  if (entryCount > MAX_CV_ENTRIES_TOTAL || linkCount > MAX_CV_LINKS) return null;
  const content = { sections };
  if (JSON.stringify(content).length > MAX_CV_CONTENT_CHARS) return null;
  return content;
}

const TEMPLATES: readonly CvTemplate[] = ['classique', 'wab', 'sobre'];
const ACCENTS = Object.keys(CV_ACCENTS) as CvAccent[];
const PHOTO_MODES: readonly CvPhotoMode[] = ['ronde', 'carree', 'masquee'];
const DATE_FORMATS: readonly CvDateFormat[] = ['fr', 'iso', 'long'];
const DENSITIES: readonly CvDensity[] = ['compact', 'normal', 'aere'];

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Réglages de mise en forme : toute valeur inconnue retombe sur le défaut (jamais de rejet global). */
export function validateCvSettings(raw: unknown): CvSettings {
  const v = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  return {
    template: oneOf(v.template, TEMPLATES, DEFAULT_CV_SETTINGS.template),
    accent: oneOf(v.accent, ACCENTS, DEFAULT_CV_SETTINGS.accent),
    photo: oneOf(v.photo, PHOTO_MODES, DEFAULT_CV_SETTINGS.photo),
    dateFormat: oneOf(v.dateFormat, DATE_FORMATS, DEFAULT_CV_SETTINGS.dateFormat),
    density: oneOf(v.density, DENSITIES, DEFAULT_CV_SETTINGS.density),
  };
}

/** Contenu initial « Mes CV » : structure FlowCV, tout vide (une donnée manquante reste vide). */
export function defaultCvContent(newId: () => string, language: 'fr' | 'en' = 'fr'): CvContent {
  void language;
  return {
    sections: DEFAULT_CV_SECTION_ORDER.map((kind) => ({
      id: newId(), kind, title: '', visible: true,
      entries: kind === 'declaration' ? [] : [emptyEntry(newId())],
    })),
  };
}

export type CvLanguage = 'fr' | 'en';

/** Libellés fixes imprimés dans le CV (traduits pour la version anglaise ; le contenu ne l'est jamais automatiquement). */
export interface CvLabels {
  declarationTitle: string;
  declarationText: string;
  faitA: string;
  enCours: string;
  page: string;
  reference: string;
  valideLe: string;
  personnelNonValide: string;
  brouillon: string;
  verifier: string;
  mois: string[];
  niveau: string;
}

const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function cvLabels(language: CvLanguage): CvLabels {
  return language === 'en' ? {
    declarationTitle: 'Declaration',
    declarationText: 'I hereby certify that the information contained in this resume is accurate and complete, to the best of my knowledge.',
    faitA: 'Done at',
    enCours: 'Present',
    page: 'Page',
    reference: 'Ref.',
    valideLe: 'validated on',
    personnelNonValide: 'Personal document, not validated by HR',
    brouillon: 'DRAFT — NOT VALIDATED',
    verifier: 'Verify validation',
    mois: MONTHS_EN,
    niveau: 'Level',
  } : {
    declarationTitle: 'Déclaration',
    declarationText: 'Je certifie sur l’honneur que les informations contenues dans ce CV sont exactes et complètes, en toute bonne foi.',
    faitA: 'Fait à',
    enCours: 'En cours',
    page: 'Page',
    reference: 'Réf.',
    valideLe: 'validé le',
    personnelNonValide: 'Document personnel, non validé par la RH',
    brouillon: 'BROUILLON — NON VALIDÉ',
    verifier: 'Vérifier la validation',
    mois: MONTHS_FR,
    niveau: 'Niveau',
  };
}

/** Formatage d'une date de CV selon le réglage ; une date absente reste vide (rien n'est inventé). */
export function formatCvDate(value: string, settings: Pick<CvSettings, 'dateFormat'>, language: CvLanguage, currentLabel: string): string {
  if (!value || !date(value)) return '';
  const [year, month, day] = value.split('-');
  if (!year || !month || !day) return '';
  if (settings.dateFormat === 'iso') return `${year}-${month}`;
  const months = cvLabels(language).mois;
  if (settings.dateFormat === 'long') return `${months[Number(month) - 1]} ${year}`;
  return `${day}/${month}/${year}`;
}

/** Référence d'une version validée : CV-AAAA-NNNN. */
export function cvReference(year: number, sequence: number): string {
  return `CV-${year}-${String(sequence).padStart(4, '0')}`;
}

export interface CvCompletenessItem { key: string; label: string; done: boolean }
export interface CvCompleteness { percent: number; items: CvCompletenessItem[]; missing: string[] }

/**
 * Indicateur de complétude — une aide, pas une note RH. Un CV non rempli ne déclenche aucune sanction.
 * L'identité et la déclaration signée viennent du dossier et de la signature, pas du contenu seul.
 */
export function cvCompleteness(options: {
  content: CvContent;
  identity: { firstName: string; lastName: string; email: string; phone: string };
  signed: boolean;
}): CvCompleteness {
  const { content, identity, signed } = options;
  const has = (kind: CvSectionKind, predicate: (entry: CvEntry) => boolean) =>
    content.sections.some((section) => section.kind === kind && section.visible && section.entries.some((entry) => entry.visible !== false && predicate(entry)));
  const filled = (value: string) => value.trim().length > 0;
  const items: Array<CvCompletenessItem> = [
    { key: 'identite', label: 'Identité (nom, e-mail ou téléphone)', done: filled(identity.firstName) && filled(identity.lastName) && (filled(identity.email) || filled(identity.phone)) },
    { key: 'profil', label: 'Profil professionnel', done: has('profil', (entry) => entry.text.replace(/<[^>]*>/g, '').trim().length > 0) },
    { key: 'experience', label: 'Au moins une expérience', done: has('experience', (entry) => filled(entry.title) || entry.text.replace(/<[^>]*>/g, '').trim().length > 0) },
    { key: 'formation', label: 'Au moins une formation', done: has('formation', (entry) => filled(entry.title)) },
    { key: 'langues', label: 'Au moins une langue', done: has('langues', (entry) => filled(entry.title)) },
    { key: 'declaration', label: 'Déclaration signée', done: signed },
  ];
  const done = items.filter((item) => item.done).length;
  return { percent: Math.round((done / items.length) * 100), items, missing: items.filter((item) => !item.done).map((item) => item.label) };
}

export interface CvCoherenceNote { entryId: string | null; message: string }

/** Contrôles de cohérence non bloquants : information seulement, jamais de sanction ni de correction automatique. */
export function cvCoherenceNotes(content: CvContent): CvCoherenceNote[] {
  const notes: CvCoherenceNote[] = [];
  for (const section of content.sections) {
    for (const entry of section.entries) {
      if (entry.start && entry.end && entry.end < entry.start) {
        notes.push({ entryId: entry.id, message: 'La date de fin est antérieure à la date de début.' });
      }
    }
  }
  const experiences = content.sections.find((section) => section.kind === 'experience')?.entries ?? [];
  const currentCount = experiences.filter((entry) => entry.current).length;
  if (currentCount > 1) {
    notes.push({ entryId: null, message: `Plusieurs expériences marquées « En cours » (${currentCount}) : vérifiez les dates de fin.` });
  }
  const timed = experiences
    .filter((entry) => date(entry.start) && entry.end)
    .sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 1; i < timed.length; i += 1) {
    const gap = Date.parse(`${timed[i].start}T00:00:00Z`) - Date.parse(`${timed[i - 1].end}T00:00:00Z`);
    if (Number.isFinite(gap) && gap > 365 * 86_400_000) {
      notes.push({ entryId: timed[i].id, message: 'Une période de plus de 12 mois précède cette expérience : une activité ou une formation peut la combler.' });
    }
  }
  return notes;
}

/** Suggestion depuis la plateforme : rien n'est ajouté sans validation du collaborateur. */
export interface CvProfileSuggestion {
  identity: { jobTitle: string; city: string; email: string; phone: string };
  experience: { title: string; subtitle: string; start: string; current: boolean } | null;
  langues: string[];
}

export function suggestCvFromProfile(options: {
  person: { firstName: string; lastName: string; jobTitle: string | null; team: string | null; startDate: string | null };
  profile: { workEmail: string; phone: string; city: string; languages: string } | null;
  organization: string;
}): CvProfileSuggestion {
  const { person, profile, organization } = options;
  const languages = (profile?.languages ?? '')
    .split(/[,;|]/).map((item) => item.trim()).filter((item) => item && item.length <= 60).slice(0, 8);
  return {
    identity: {
      jobTitle: person.jobTitle ?? '',
      city: profile?.city ?? '',
      email: profile?.workEmail ?? '',
      phone: profile?.phone ?? '',
    },
    experience: person.jobTitle
      ? { title: person.jobTitle, subtitle: organization, start: person.startDate ?? '', current: true }
      : null,
    langues: languages,
  };
}

/** États du circuit administratif (libellés et teintes partagés écran / tests). */
export type CvVersionStatus = 'soumise' | 'validee' | 'a_corriger' | 'remplacee' | 'retiree';
/** Pied de page du rendu : état du document au moment de l'aperçu/export. */
export type CvFooterStatus = 'brouillon' | 'soumis' | 'validee' | 'a_corriger' | 'remplacee' | 'retiree' | 'aucun';
export type CvPillTone = 'amber' | 'green' | 'red' | 'slate' | 'sky';

export const CV_VERSION_STATUS_LABELS: Record<CvVersionStatus, string> = {
  soumise: 'Soumis', validee: 'Validé', a_corriger: 'À corriger', remplacee: 'Remplacé', retiree: 'Retiré',
};
export const CV_VERSION_STATUS_TONES: Record<CvVersionStatus, CvPillTone> = {
  soumise: 'sky', validee: 'green', a_corriger: 'amber', remplacee: 'slate', retiree: 'slate',
};

export function isCvVersionStatus(value: unknown): value is CvVersionStatus {
  return typeof value === 'string' && Object.hasOwn(CV_VERSION_STATUS_LABELS, value);
}

/** Empreinte SHA-256 d'une version : calculée côté serveur sur le JSON canonique (voir cv-db.ts). */
export function canonicalCvJson(content: CvContent, settings: CvSettings): string {
  return JSON.stringify({ sections: content.sections, settings });
}