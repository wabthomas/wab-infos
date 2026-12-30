import 'server-only';
import {
  createAdminEmployer,
  createAdminJob,
  ensureEmploiSchema,
  getEmploiMediaById,
  listAdminEmployers,
  listAdminJobs,
  saveEmploiMedia,
  setEmployerLogoIfEmpty,
  updateAdminJob,
  type QueryRunner,
} from './emploi-db';
import {
  slugifyEmploi,
  type EmploiAdminJobRow,
  type EmploiContractType,
  type EmploiMediaItem,
  type EmploiSeniority,
  type EmploiSkillInfo,
  type EmploiWorkMode,
} from './emploi-types';

export type OfficialEmploiSourceId =
  | 'onem'
  | 'enabel'
  | 'icrc'
  | 'mediacongo'
  | 'himalayas'
  | 'weworkremotely'
  | 'remoteok'
  | 'remotive'
  | 'jobicy';

export interface OfficialEmploiSourceMeta {
  id: OfficialEmploiSourceId;
  name: string;
  badge: string;
  group: 'rdc' | 'remote';
  url: string;
  description: string;
}

export const OFFICIAL_EMPLOI_SOURCES: readonly OfficialEmploiSourceMeta[] = [
  {
    id: 'onem',
    name: 'ONEM RDC (Office National de l’Emploi)',
    badge: 'Officiel RDC',
    group: 'rdc',
    url: 'https://www.onem.cd/demandeurs-demploi/offres-demploi',
    description:
      'Offres officielles publiées sur le portail national de l’ONEM (GIZ, Kamoa, entreprises & institutions en RDC).',
  },
  {
    id: 'enabel',
    name: 'Enabel RDC (Coopération belge)',
    badge: 'Coopération',
    group: 'rdc',
    url: 'https://jobs.enabel.be/search/?q=&locationsearch=Congo',
    description:
      'Postes et stages de l’Agence belge de développement en RD Congo (Kinshasa, Lubumbashi, Kisangani, Mbuji-Mayi…).',
  },
  {
    id: 'icrc',
    name: 'CICR / ICRC RDC (Croix-Rouge)',
    badge: 'International',
    group: 'rdc',
    url: 'https://careers.icrc.org/search/?q=&locationsearch=Congo',
    description:
      'Offres officielles du Comité International de la Croix-Rouge liées à la RD Congo.',
  },
  {
    id: 'mediacongo',
    name: 'Partenaires & ONG en RDC',
    badge: 'Entreprises RDC',
    group: 'rdc',
    url: 'https://www.mediacongo.net/emplois.html',
    description:
      'Avis de recrutement d’entreprises, ONG et programmes en RDC (avec extraction IA, images, documents et logos officiels).',
  },
  {
    id: 'himalayas',
    name: 'Himalayas (Remote Afrique / Monde)',
    badge: 'Remote Afrique',
    group: 'remote',
    url: 'https://himalayas.app/jobs/api',
    description:
      'Postes en télétravail internationaux filtrés pour l’Afrique, la RDC, les fuseaux UTC+0..+2 ou ouverts Monde entier.',
  },
  {
    id: 'weworkremotely',
    name: 'We Work Remotely (Anywhere / EMEA)',
    badge: 'Remote Afrique',
    group: 'remote',
    url: 'https://weworkremotely.com/remote-jobs.rss',
    description:
      'Offres 100 % télétravail (Tech, Marketing, Support, Produit) ouvertes partout dans le monde ou zone EMEA/Afrique.',
  },
  {
    id: 'remoteok',
    name: 'Remote OK (Worldwide / Afrique)',
    badge: 'Remote Afrique',
    group: 'remote',
    url: 'https://remoteok.com/api',
    description:
      'Postes internationaux ouverts sans restriction géographique (Worldwide) ou accessibles depuis l’Afrique.',
  },
  {
    id: 'remotive',
    name: 'Remotive (Remote Global / EMEA)',
    badge: 'Remote Afrique',
    group: 'remote',
    url: 'https://remotive.com/api/remote-jobs',
    description:
      'Sélection d’offres en télétravail (Worldwide, EMEA, Afrique) traduite et structurée en français par IA.',
  },
  {
    id: 'jobicy',
    name: 'Jobicy (Télétravail Monde & EMEA)',
    badge: 'Remote Afrique',
    group: 'remote',
    url: 'https://jobicy.com/api/v2/remote-jobs?count=50&geo=anywhere',
    description:
      'Postes à distance ouverts Anywhere / EMEA compatibles avec les fuseaux horaires d’Afrique centrale et de l’Ouest.',
  },
] as const;

export const REMOTE_AFRICA_SOURCE_IDS: readonly OfficialEmploiSourceId[] = [
  'himalayas',
  'weworkremotely',
  'remoteok',
  'remotive',
  'jobicy',
];

const USER_AGENT = 'Mozilla/5.0 (compatible; WabInfosEmploi/1.0; +https://wab-infos.com)';

const KNOWN_EMPLOYER_DOMAINS: Array<[RegExp, string]> = [
  [/\bonem\b/, 'onem.cd'],
  [/\benabel\b/, 'enabel.be'],
  [/\b(?:cicr|icrc)\b|croix[- ]rouge/, 'icrc.org'],
  [/\b(?:pnud|undp)\b/, 'undp.org'],
  [/\bunicef\b/, 'unicef.org'],
  [/\b(?:oms|who)\b/, 'who.int'],
  [/\b(?:pam|wfp)\b/, 'wfp.org'],
  [/\b(?:unhcr|hcr)\b/, 'unhcr.org'],
  [/\bunesco\b/, 'unesco.org'],
  [/\bfao\b/, 'fao.org'],
  [/\b(?:oim|iom)\b/, 'iom.int'],
  [/\b(?:monusco|nations unies)\b/, 'un.org'],
  [/\bgiz\b/, 'giz.de'],
  [/\bfhi\s*360\b/, 'fhi360.org'],
  [/\bsanru\b/, 'sanru.cd'],
  [/\bmemisa\b/, 'memisa.be'],
  [/\bpalladium\b/, 'thepalladiumgroup.com'],
  [/\bimpact\b/, 'impact-initiatives.org'],
  [/\bkamoa\b/, 'ivanhoemines.com'],
  [/\bwave\b/, 'wave.com'],
  [/\bitm\b/, 'itm-africa.com'],
  [/\b(?:msf|medecins sans frontieres)\b/, 'msf.org'],
  [/\boxfam\b/, 'oxfam.org'],
  [/\bworld vision\b/, 'wvi.org'],
  [/\bsave the children\b/, 'savethechildren.net'],
  [/\bnrc\b/, 'nrc.no'],
  [/\bacted\b/, 'acted.org'],
  [/\bcare\b/, 'care.org'],
  [/\bmercy corps\b/, 'mercycorps.org'],
  [/\busaid\b/, 'usaid.gov'],
  [/\brawbank\b/, 'rawbank.com'],
  [/\bequity\b/, 'equitybcdc.com'],
  [/\bvodacom\b/, 'vodacom.cd'],
  [/\bairtel\b/, 'airtel.cd'],
  [/\borange\b/, 'orange.cd'],
  [/\btransforme\b/, 'transforme.cd'],
  [/\b(?:world bank|banque mondiale)\b/, 'worldbank.org'],
  [/\b(?:bad|afdb)\b/, 'afdb.org'],
  [/\bwab[- ]infos\b/, 'wab-infos.com'],
];

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'yahoo.fr',
  'hotmail.com',
  'hotmail.fr',
  'outlook.com',
  'live.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
]);

export function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;|&laquo;|&raquo;/gi, '"')
    .replace(/&ndash;|&mdash;/gi, '-')
    .replace(/&eacute;/gi, 'é')
    .replace(/&egrave;/gi, 'è')
    .replace(/&ecirc;/gi, 'ê')
    .replace(/&agrave;/gi, 'à')
    .replace(/&acirc;/gi, 'â')
    .replace(/&ccedil;/gi, 'ç')
    .replace(/&ocirc;/gi, 'ô')
    .replace(/&icirc;/gi, 'î')
    .replace(/&ucirc;/gi, 'û')
    .replace(/&ugrave;/gi, 'ù')
    .replace(/&Eacute;/gi, 'É')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<li[^>]*>/gi, '\n- ')
      .replace(/<\/(?:td|th)>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|li|h[1-6]|div|tr|section|article)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripAggregatorText(text: string): string {
  return text
    .replace(/https?:\/\/(?:www\.)?mediacongo\.net[^\s"'<>)]*/gi, '')
    .replace(/Avis de recrutement relay[ée] depuis[^.\n]*\./gi, '')
    .replace(/Offre collect[ée]e depuis[^.\n]*\./gi, '')
    .replace(/Consultez (?:l['’]avis complet|la fiche)[^.\n]*Media\s*Congo[^.\n]*\./gi, '')
    .replace(/sur\s+(?:le\s+site\s+)?Media\s*Congo(?:\s+Emplois)?/gi, '')
    .replace(/\bMedia\s*Congo(?:\s+Emplois)?\b/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const MONTHS_EN: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
  janvier: 0,
  fevrier: 1,
  février: 1,
  mars: 2,
  avril: 3,
  mai: 4,
  juin: 5,
  juillet: 6,
  aout: 7,
  août: 7,
  septembre: 8,
  octobre: 9,
  novembre: 10,
  decembre: 11,
  décembre: 11,
};

export function parseFlexibleDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = decodeHtml(raw).trim();
  if (!trimmed) return null;

  const dmy = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/.exec(trimmed);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]) - 1;
    const y = Number(dmy[3]);
    const dt = new Date(Date.UTC(y, m, d, 23, 59, 59));
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  const named = /^(\d{1,2})\s+([a-zA-ZÀ-ÿ]+)\s+(\d{4})$/.exec(trimmed);
  if (named) {
    const d = Number(named[1]);
    const m = MONTHS_EN[named[2].toLowerCase()];
    const y = Number(named[3]);
    if (m !== undefined) {
      const dt = new Date(Date.UTC(y, m, d, 23, 59, 59));
      return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
    }
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function guessCategorySlug(text: string): string {
  const haystack = text.toLowerCase();
  if (/finance|comptab|budget|audit|treasury|trésor|contrôleur de gestion|fiscal/.test(haystack)) {
    return 'finance-comptabilite';
  }
  if (/logist|supply|transport|fleet|procurement|chaîne d'approvisionnement/.test(haystack)) {
    return 'logistique-transport';
  }
  if (/medic|health|sant|nutri|doctor|médecin|infirmier|nurse|laborator|pharma|amr/.test(haystack)) {
    return 'sante-medical';
  }
  if (/rh|recrutement|human resource|ressources humaines|admin|secrétair|assistant/.test(haystack)) {
    return 'administration-rh';
  }
  if (/tech|it\b|data|software|informat|digital|webmaster|développ|developer|ict|système/.test(haystack)) {
    return 'informatique-tech';
  }
  if (/communic|media|journal|rédact/.test(haystack)) {
    return 'journalisme-medias';
  }
  if (/legal|jurid|law|règlementaire|regulatory|statutor|conformit/.test(haystack)) {
    return 'juridique';
  }
  if (/educ|school|teach|form|stagiaire|développement des compétences/.test(haystack)) {
    return 'education-formation';
  }
  if (/engineer|ingén|construct|infra|solaire|bâtiment|génie|btp/.test(haystack)) {
    return 'ingenierie-btp';
  }
  if (/mine|minier|copper|kobalt|cobalt|énergie|energy|environnement|agroforesterie|foresterie/.test(haystack)) {
    return 'mines-energie';
  }
  if (/commercial|vente|marketing|merchant|comptoir|business|client/.test(haystack)) {
    return 'commercial-marketing';
  }
  if (/ong|humanit|coopération|programme|projet|communaut|enabel|giz|icrc|cicr/.test(haystack)) {
    return 'humanitaire-ong';
  }
  return 'autres';
}

function guessContractType(title: string, extra = ''): EmploiContractType {
  const haystack = `${title} ${extra}`.toLowerCase();
  if (/stagiaire|stage|intern\b|internship/.test(haystack)) return 'STAGE';
  if (/consult/.test(haystack)) return 'CONSULTING';
  if (/freelance/.test(haystack)) return 'FREELANCE';
  if (/cdd|déterminée/.test(haystack)) return 'CDD';
  if (/cdi|indéterminée/.test(haystack)) return 'CDI';
  return 'CDD';
}

function resolveAbsoluteUrl(href: string, baseUrl: string): string | null {
  try {
    return new URL(decodeHtml(href).trim(), baseUrl).toString();
  } catch {
    return null;
  }
}

function extractDocumentLinks(html: string, baseUrl: string): Array<{ url: string; label: string }> {
  const docs: Array<{ url: string; label: string }> = [];
  const seen = new Set<string>();
  const linkRx =
    /<a[^>]+href=["']([^"']+\.(?:pdf|docx?|odt|rtf|xlsx?)(?:\?[^"']*)?)["'][^>]*>([\s\S]*?)<\/a>/gi;

  for (const m of html.matchAll(linkRx)) {
    const abs = resolveAbsoluteUrl(m[1], baseUrl);
    if (!abs || seen.has(abs)) continue;
    seen.add(abs);
    const label = stripTags(m[2]) || decodeURIComponent(abs.split('/').pop() || 'Document');
    docs.push({ url: abs, label: label.slice(0, 140) });
  }
  return docs;
}

function extractEmailAndApplyUrl(
  html: string,
  baseUrl: string,
): { applyEmail: string | null; applyUrl: string | null } {
  const plain = stripTags(html);
  const emailRx = /\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g;
  let applyEmail: string | null = null;
  for (const m of plain.matchAll(emailRx)) {
    const candidate = m[1].toLowerCase();
    if (/mediacongo|example\.com|noreply@|no-reply@/.test(candidate)) continue;
    applyEmail = candidate;
    break;
  }

  let applyUrl: string | null = null;
  const hrefRx = /<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(hrefRx)) {
    const abs = resolveAbsoluteUrl(m[1], baseUrl);
    if (!abs) continue;
    if (
      /mediacongo\.net|facebook\.com|twitter\.com|x\.com|whatsapp\.com|linkedin\.com\/share|addthis|sharethis|\.(?:jpg|jpeg|png|webp|gif|pdf|docx?|xlsx?)(?:\?|$)/i.test(
        abs,
      )
    ) {
      continue;
    }
    const label = stripTags(m[2]).toLowerCase();
    if (
      /postuler|candidat|apply|ici|here|lien|form|portail|recruit|career|job|tdr|offre/i.test(label) ||
      !applyUrl
    ) {
      applyUrl = abs;
      if (/postuler|candidat|apply/i.test(label)) break;
    }
  }

  return { applyEmail, applyUrl };
}

function extractBalancedTagHtml(
  html: string,
  openTagRegex: RegExp,
): string | null {
  const startMatch = openTagRegex.exec(html);
  if (!startMatch) return null;
  const tagName = startMatch[1]?.toLowerCase() || 'span';
  const startIdx = startMatch.index + startMatch[0].length;
  const tagRe = new RegExp(`<\\/?${tagName}\\b[^>]*>`, 'gi');
  tagRe.lastIndex = startMatch.index;

  let depth = 0;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html))) {
    if (m[0].startsWith('</')) {
      depth -= 1;
      if (depth <= 0) {
        return html.slice(startIdx, m.index);
      }
    } else if (!m[0].endsWith('/>')) {
      depth += 1;
    }
  }
  return html.slice(startIdx, Math.min(html.length, startIdx + 25_000));
}

/* ──────────────────────── PARSEURS PURS EXPORTÉS ──────────────────────── */

export interface ParsedOnemCard {
  offreId: string;
  title: string;
  employerName: string;
  deadlineText: string | null;
  offerNumber: string | null;
}

export function parseOnemListingHtml(html: string): ParsedOnemCard[] {
  const chunks = html.split(/class="blog-item\b/i).slice(1);
  const results: ParsedOnemCard[] = [];
  const seenIds = new Set<string>();

  for (const chunk of chunks) {
    const idMatch = /name="offreid"\s+value="([^"]+)"/i.exec(chunk);
    const titleMatch = /<button[^>]*class="[^"]*\bh4\b[^"]*"[^>]*>([\s\S]*?)<\/button>/i.exec(chunk);
    const employerMatch = /<h4[^>]*class="[^"]*text-primary[^"]*"[^>]*>([\s\S]*?)<\/h4>/i.exec(chunk);
    if (!idMatch || !titleMatch) continue;

    const offreId = idMatch[1].trim();
    if (!offreId || seenIds.has(offreId)) continue;
    seenIds.add(offreId);

    const deadlineMatch =
      /Date limite[\s\S]{0,180}?<span[^>]*>([\s\S]*?)<\/span>/i.exec(chunk);
    const numberMatch = /N°\s*Offre<\/span>\s*(?:<br\s*\/?>)?\s*([^<\s]+)/i.exec(chunk);

    results.push({
      offreId,
      title: stripTags(titleMatch[1]),
      employerName: employerMatch ? stripTags(employerMatch[1]) : 'ONEM RDC',
      deadlineText: deadlineMatch ? stripTags(deadlineMatch[1]) : null,
      offerNumber: numberMatch ? stripTags(numberMatch[1]) : null,
    });
  }

  return results;
}

export interface ParsedOnemDetail {
  city: string | null;
  vacancyCount: number;
  classification: string | null;
  deadlineText: string | null;
  missionText: string | null;
  fullText: string | null;
  documentUrls: Array<{ url: string; label: string }>;
}

export function parseOnemDetailHtml(html: string): ParsedOnemDetail {
  const plain = stripTags(html);
  const pickField = (label: string): string | null => {
    const rx = new RegExp(`${label}\\s*:\\s*\\n+([^\\n]+)`, 'i');
    const m = rx.exec(plain);
    return m ? m[1].replace(/\u00a0/g, ' ').trim() : null;
  };

  const missionMatch =
    /D[ée]tails\s+de\s+la\s+Mission\s*\n+([\s\S]*?)(?:\n\s*Inscrivez-vous pour plus|\n\s*Enregistrez-vous|\n\s*Promouvoir l|$)/i.exec(
      plain,
    );

  // Capture la totalité des sections de la fiche ONEM (Mission + Profil + Compétences + Conditions)
  const fullBlockMatch =
    /(D[ée]tails\s+de\s+la\s+Mission[\s\S]*?)(?:\n\s*Inscrivez-vous pour plus|\n\s*Enregistrez-vous|\n\s*Promouvoir l|$)/i.exec(
      plain,
    );

  const vacancyRaw = pickField('Nombre de postes');
  const vacancyCount = vacancyRaw ? Math.max(1, Number.parseInt(vacancyRaw, 10) || 1) : 1;

  const docUrls = extractDocumentLinks(html, 'https://www.onem.cd').filter(
    (d) => !/templates|fileadmin\/templates/i.test(d.url),
  );

  return {
    city: pickField('Localisation'),
    vacancyCount,
    classification: pickField('Classification'),
    deadlineText: pickField('Date limite'),
    missionText: missionMatch ? missionMatch[1].trim() : null,
    fullText: fullBlockMatch ? fullBlockMatch[1].trim() : missionMatch ? missionMatch[1].trim() : null,
    documentUrls: docUrls,
  };
}

export interface ParsedSuccessFactorsItem {
  title: string;
  url: string;
  city: string | null;
}

export function parseSuccessFactorsListingHtml(
  html: string,
  baseOrigin: string,
): ParsedSuccessFactorsItem[] {
  const origin = baseOrigin.replace(/\/+$/, '');
  const items: ParsedSuccessFactorsItem[] = [];
  const seen = new Set<string>();
  const linkRx = /<a[^>]*href=["'](\/job\/[^"']+)["'][^>]*>([\s\S]{3,180}?)<\/a>/gi;

  for (const match of html.matchAll(linkRx)) {
    const relPath = decodeHtml(match[1]).trim();
    const title = stripTags(match[2]);
    if (!title || title.length < 4) continue;

    const fullUrl = `${origin}${relPath}`;
    if (seen.has(fullUrl)) continue;
    seen.add(fullUrl);

    const cityPart = /^\/job\/([^-/?#]+)/.exec(relPath)?.[1];
    let city: string | null = null;
    if (cityPart) {
      try {
        city = decodeURIComponent(cityPart).replace(/[-_+]/g, ' ').trim();
      } catch {
        city = cityPart;
      }
      if (/^lubaumbashi$/i.test(city)) city = 'Lubumbashi';
    }

    items.push({ title, url: fullUrl, city });
  }
  return items;
}

export interface ParsedSuccessFactorsDetail {
  description: string | null;
  deadlineText: string | null;
  documentUrls: Array<{ url: string; label: string }>;
  imageUrls: string[];
  applyEmail: string | null;
}

export function parseSuccessFactorsDetail(
  html: string,
  baseOrigin = 'https://jobs.enabel.be',
): ParsedSuccessFactorsDetail {
  const balancedHtml = extractBalancedTagHtml(
    html,
    /<(span|div)[^>]*class=["'][^"']*jobdescription[^"']*["'][^>]*>/i,
  );
  let description: string | null = null;
  if (balancedHtml) {
    const cleaned = stripTags(balancedHtml);
    if (cleaned.length > 40) description = cleaned;
  }
  if (!description) {
    const metaMatch =
      /<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i.exec(html);
    description = metaMatch ? decodeHtml(metaMatch[1]).trim() : null;
  }

  const deadlineMatch =
    description &&
    /(?:Date\s+limite|Date\s+de\s+cl[ôo]ture|Closing\s+date|Deadline)\s*:?\s*([^\n.;]+)/i.exec(
      description,
    );

  const scopeHtml = balancedHtml || html;
  const documentUrls = extractDocumentLinks(scopeHtml, baseOrigin);
  const { applyEmail } = extractEmailAndApplyUrl(scopeHtml, baseOrigin);

  return {
    description,
    deadlineText: deadlineMatch ? deadlineMatch[1].trim() : null,
    documentUrls,
    imageUrls: [],
    applyEmail,
  };
}

export function parseSuccessFactorsDetailHtml(html: string): string | null {
  return parseSuccessFactorsDetail(html).description;
}

export interface ParsedMediaCongoItem {
  title: string;
  url: string;
  employerName: string;
  city: string | null;
  dateText: string | null;
}

export function parseMediaCongoListingHtml(html: string): ParsedMediaCongoItem[] {
  const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)];
  const items: ParsedMediaCongoItem[] = [];
  const seen = new Set<string>();

  for (const rowMatch of rows) {
    const rowHtml = rowMatch[0];
    const hrefMatch = /href=["']((?:https?:\/\/(?:www\.)?mediacongo\.net\/)?emploi-societe-[^"']+\.html)["']/i.exec(
      rowHtml,
    );
    if (!hrefMatch) continue;

    const rawHref = decodeHtml(hrefMatch[1]).trim();
    const url = /^https?:\/\//i.test(rawHref)
      ? rawHref
      : `https://www.mediacongo.net/${rawHref.replace(/^\/+/, '')}`;
    if (seen.has(url)) continue;

    const cells = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) =>
      stripTags(c[1]),
    );
    const nonEmpty = cells.filter(Boolean);
    if (nonEmpty.length === 0) continue;

    const title = (cells[1] || nonEmpty[0]).replace(/\s+OEM\d+\b/i, '').trim();
    if (!title || title.length < 5) continue;

    let employerName = cells[2]?.trim() || '';
    let city = cells[3]?.trim() || null;
    const dateText = cells[4]?.trim() || null;

    if (!employerName) {
      const recrute = /^(.+?)\s+recrute\s+/i.exec(title);
      employerName = recrute ? recrute[1].trim() : 'Organisme RDC';
    }
    if (!city) {
      const pourCity = /\bpour\s+([A-ZÀ-ÿ][a-zA-ZÀ-ÿ-]+)/i.exec(title);
      if (pourCity) city = pourCity[1].trim();
    }

    seen.add(url);
    items.push({ title, url, employerName, city, dateText });
  }

  return items;
}

export interface ParsedMediaCongoDetail {
  expired: boolean;
  employerName: string | null;
  city: string | null;
  text: string | null;
  imageUrls: string[];
  documentUrls: Array<{ url: string; label: string }>;
  applyEmail: string | null;
  applyUrl: string | null;
  deadlineText: string | null;
}

export function parseMediaCongoDetail(html: string): ParsedMediaCongoDetail {
  if (
    /offre d['’]emploi non valide|cette offre d['’]emploi n['’]est plus en ligne/i.test(html)
  ) {
    return {
      expired: true,
      employerName: null,
      city: null,
      text: null,
      imageUrls: [],
      documentUrls: [],
      applyEmail: null,
      applyUrl: null,
      deadlineText: null,
    };
  }

  const secRe =
    /<div[^>]*class=["'][^"']*emploi_section[^"']*["'][^>]*>([\s\S]*?)<\/div>[\s\S]*?<div[^>]*class=["'][^"']*article_ttext[^"']*["'][^>]*>([\s\S]*?)(?=<!--\s*END ARTICLE T|<div[^>]*class=["'][^"']*(?:emploi_section|article_nav))/gi;

  const sections = new Map<string, string>();
  for (const m of html.matchAll(secRe)) {
    const label = stripTags(m[1]).toLowerCase();
    sections.set(label, m[2]);
  }

  if (sections.size === 0) {
    const fallbackMatch =
      /class=["'][^"']*article_ttext[^"']*["'][^>]*>([\s\S]{10,25000}?)<\/div>/i.exec(html);
    if (fallbackMatch) {
      sections.set('description', fallbackMatch[1]);
    }
  }

  const lieuHtml = sections.get('lieu') || '';
  const orgHtml = sections.get('organisme') || '';
  const descHtml = sections.get('description') || '';
  const allBodyHtml = [...sections.entries()]
    .filter(([k]) => k !== 'lieu' && k !== 'organisme')
    .map(([, v]) => v)
    .join('\n');

  const combinedDescHtml = descHtml || allBodyHtml;
  const plainText = stripAggregatorText(stripTags(combinedDescHtml));
  const employerRaw = stripAggregatorText(stripTags(orgHtml));
  const cityRaw = stripTags(lieuHtml);

  const imageUrls: string[] = [];
  const seenImg = new Set<string>();
  for (const imgMatch of combinedDescHtml.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) {
    const abs = resolveAbsoluteUrl(imgMatch[1], 'https://www.mediacongo.net/');
    if (!abs || seenImg.has(abs)) continue;
    if (/MC_logo|\/dpics\/ads\/|\/pics2\/|\/cache\//i.test(abs)) continue;
    seenImg.add(abs);
    imageUrls.push(abs);
  }

  const documentUrls = extractDocumentLinks(combinedDescHtml, 'https://www.mediacongo.net/');
  const { applyEmail, applyUrl } = extractEmailAndApplyUrl(
    combinedDescHtml,
    'https://www.mediacongo.net/',
  );

  const deadlineMatch =
    plainText &&
    /(?:Date\s+limite|Date\s+de\s+cl[ôo]ture|au\s+plus\s+tard\s+le)\s*:?\s*([^\n.;]+)/i.exec(
      plainText,
    );

  return {
    expired: false,
    employerName: employerRaw && !/mediacongo/i.test(employerRaw) ? employerRaw : null,
    city: cityRaw || null,
    text: plainText.length >= 25 ? plainText : null,
    imageUrls,
    documentUrls,
    applyEmail,
    applyUrl,
    deadlineText: deadlineMatch ? deadlineMatch[1].trim() : null,
  };
}

export function parseMediaCongoDetailHtml(html: string): string | null {
  return parseMediaCongoDetail(html).text;
}

export interface ParsedRssItem {
  title: string;
  link: string;
  description: string | null;
  pubDate: string | null;
}

export function parseRssFeedXml(xml: string): ParsedRssItem[] {
  const items: ParsedRssItem[] = [];
  const readTag = (block: string, tag: string): string => {
    const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block);
    if (!m) return '';
    return m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1').trim();
  };

  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const block = m[0];
    const title = stripTags(readTag(block, 'title'));
    const link = decodeHtml(readTag(block, 'link')).trim();
    const description = stripTags(readTag(block, 'description')) || null;
    const pubDate = readTag(block, 'pubDate') || null;
    if (title && link) items.push({ title, link, description, pubDate });
  }

  if (items.length === 0) {
    for (const m of xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)) {
      const block = m[0];
      const title = stripTags(readTag(block, 'title'));
      const hrefAttr = /<link[^>]*href=["']([^"']+)["']/i.exec(block)?.[1] ?? '';
      const link = decodeHtml(hrefAttr || readTag(block, 'link')).trim();
      const description =
        stripTags(readTag(block, 'summary') || readTag(block, 'content')) || null;
      const pubDate = readTag(block, 'updated') || readTag(block, 'published') || null;
      if (title && link) items.push({ title, link, description, pubDate });
    }
  }

  return items;
}

export function isSafePublicImportUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    const oct = /^172\.(\d+)\./.exec(host);
    if (oct) {
      const second = Number(oct[1]);
      if (second >= 16 && second <= 31) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/* ──────────────────── MEDIA MIRRORING & LOGOS ──────────────────── */

async function fetchText(url: string, init?: RequestInit): Promise<string> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} sur ${url}`);
  }
  return res.text();
}

async function downloadBinary(
  url: string,
  maxBytes: number,
  expectedKind: 'IMAGE' | 'DOCUMENT' | 'LOGO',
): Promise<{ bytes: Buffer; mimeType: string; fileName: string } | null> {
  if (!isSafePublicImportUrl(url)) return null;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(14_000),
    });
    if (!res.ok) return null;
    const rawType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > maxBytes) return null;
    if ((expectedKind === 'IMAGE' || expectedKind === 'LOGO') && buf.byteLength < 120) return null;
    if ((expectedKind === 'IMAGE' || expectedKind === 'LOGO') && rawType && !rawType.startsWith('image/')) {
      return null;
    }
    if (expectedKind === 'DOCUMENT' && rawType.includes('text/html')) {
      return null;
    }

    let fileName = 'fichier';
    try {
      fileName = decodeURIComponent(new URL(url).pathname.split('/').pop() || fileName);
    } catch {
      // keep fallback
    }
    const extMime: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    };
    const lowerName = fileName.toLowerCase();
    const guessedMime =
      Object.entries(extMime).find(([ext]) => lowerName.endsWith(ext))?.[1] ||
      rawType ||
      (expectedKind === 'DOCUMENT' ? 'application/pdf' : 'image/jpeg');

    return { bytes: buf, mimeType: guessedMime, fileName };
  } catch {
    return null;
  }
}

async function mirrorOfferMedia(
  input: {
    imageUrls?: string[];
    documentUrls?: Array<{ url: string; label: string }>;
  },
  runner?: QueryRunner,
): Promise<{
  images: EmploiMediaItem[];
  attachments: EmploiMediaItem[];
  inlineImages: Array<{ mimeType: string; bytes: Buffer }>;
}> {
  const images: EmploiMediaItem[] = [];
  const attachments: EmploiMediaItem[] = [];
  const inlineImages: Array<{ mimeType: string; bytes: Buffer }> = [];

  for (const url of (input.imageUrls ?? []).slice(0, 6)) {
    const bin = await downloadBinary(url, 5 * 1024 * 1024, 'IMAGE');
    if (!bin) continue;
    const saved = await saveEmploiMedia(
      {
        kind: 'IMAGE',
        fileName: bin.fileName,
        mimeType: bin.mimeType,
        bytes: bin.bytes,
        sourceUrl: url,
      },
      runner,
    );
    images.push(saved);
    if (inlineImages.length < 6) {
      inlineImages.push({ mimeType: bin.mimeType, bytes: bin.bytes });
    }
  }

  for (const doc of (input.documentUrls ?? []).slice(0, 4)) {
    const bin = await downloadBinary(doc.url, 8 * 1024 * 1024, 'DOCUMENT');
    if (!bin) continue;
    const saved = await saveEmploiMedia(
      {
        kind: 'DOCUMENT',
        fileName: bin.fileName,
        mimeType: bin.mimeType,
        bytes: bin.bytes,
        sourceUrl: doc.url,
        label: doc.label || bin.fileName,
      },
      runner,
    );
    attachments.push(saved);
  }

  return { images, attachments, inlineImages };
}

function inferEmployerDomain(
  employerName: string,
  website?: string | null,
  applyEmail?: string | null,
  applyUrl?: string | null,
): string | null {
  const normalized = employerName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  for (const [rx, domain] of KNOWN_EMPLOYER_DOMAINS) {
    if (rx.test(normalized)) return domain;
  }

  for (const candidateUrl of [website, applyUrl]) {
    if (!candidateUrl) continue;
    try {
      const host = new URL(candidateUrl).hostname.toLowerCase().replace(/^www\./, '');
      if (host && !/mediacongo\.net/.test(host)) return host;
    } catch {
      // ignore
    }
  }

  if (applyEmail && applyEmail.includes('@')) {
    const emailDomain = applyEmail.split('@')[1]?.toLowerCase().trim();
    if (emailDomain && !FREE_WEBMAIL_DOMAINS.has(emailDomain) && !/mediacongo/.test(emailDomain)) {
      return emailDomain;
    }
  }

  return null;
}

export async function resolveAndStoreEmployerLogo(
  employerName: string,
  options: {
    directLogoUrl?: string | null;
    website?: string | null;
    applyEmail?: string | null;
    applyUrl?: string | null;
  } = {},
  runner?: QueryRunner,
): Promise<string | null> {
  const candidates: string[] = [];
  if (options.directLogoUrl && isSafePublicImportUrl(options.directLogoUrl)) {
    candidates.push(options.directLogoUrl);
  }

  const domain = inferEmployerDomain(
    employerName,
    options.website,
    options.applyEmail,
    options.applyUrl,
  );
  if (domain) {
    candidates.push(
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`,
      `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`,
    );
  }
  if (!candidates.length) return null;

  for (const candidate of candidates) {
    const bin = await downloadBinary(candidate, 512 * 1024, 'LOGO');
    if (!bin) continue;
    const saved = await saveEmploiMedia(
      {
        kind: 'LOGO',
        fileName: `${slugifyEmploi(employerName, 40)}-logo.png`,
        mimeType: bin.mimeType,
        bytes: bin.bytes,
        sourceUrl: candidate,
      },
      runner,
    );
    return saved.url;
  }
  return null;
}

/* ──────────────────────── HELPERS PERSISTANCE ──────────────────────── */

export interface SourceImportResult {
  sourceId: string;
  sourceName: string;
  imported: number;
  skipped: number;
  fetched: number;
  error?: string;
}

interface NormalizedCandidate {
  title: string;
  employerName: string;
  employerLogoUrl?: string | null;
  employerWebsite?: string | null;
  employerVerified?: boolean;
  city: string | null;
  country?: string;
  summary: string | null;
  description: string;
  contractType?: EmploiContractType;
  workMode?: EmploiWorkMode;
  seniority?: EmploiSeniority;
  vacancyCount?: number;
  expiresAt?: string | null;
  deadlineHint?: string | null;
  sourceKind: string;
  sourceName: string | null;
  sourceUrl: string;
  applyUrl?: string | null;
  applyEmail?: string | null;
  applyInstructions?: string | null;
  imageUrls?: string[];
  existingImages?: EmploiMediaItem[];
  documentUrls?: Array<{ url: string; label: string }>;
}

async function prepareEnrichedPayload(
  item: NormalizedCandidate,
  runner?: QueryRunner,
): Promise<{
  title: string;
  employerName: string;
  employerWebsite: string | null;
  employerVerified: boolean;
  employerLogoUrl: string | null;
  summary: string | null;
  description: string;
  responsibilities: string[];
  requirements: string[];
  benefits: string[];
  skills: EmploiSkillInfo[];
  languages: string[];
  educationLevel: string | null;
  experienceYearsMin: number | null;
  experienceYearsMax: number | null;
  contractType: EmploiContractType;
  workMode: EmploiWorkMode;
  seniority: EmploiSeniority;
  city: string | null;
  country: string;
  categorySlug: string;
  vacancyCount: number;
  expiresAt: string | null;
  applyChannels: string[];
  applyUrl: string | null;
  applyEmail: string | null;
  applyInstructions: string | null;
  requireCv: boolean;
  images: EmploiMediaItem[];
  attachments: EmploiMediaItem[];
  sourceKind: string;
  sourceName: string | null;
  sourceUrl: string;
}> {
  const { images, attachments, inlineImages } = await mirrorOfferMedia(
    { imageUrls: item.imageUrls, documentUrls: item.documentUrls },
    runner,
  );

  if (inlineImages.length === 0 && item.existingImages?.length) {
    for (const stored of item.existingImages.slice(0, 6)) {
      if (!stored.id) continue;
      const bin = await getEmploiMediaById(stored.id, runner).catch(() => null);
      if (bin && bin.mimeType.startsWith('image/')) {
        inlineImages.push({ mimeType: bin.mimeType, bytes: bin.bytes });
      }
    }
  }

  const { formatCleanOfferHtml, isPlaceholderOfferText, stripHtmlToPlain, structureJobOfferWithAi } =
    await import('./emploi-ai');
  const structured = await structureJobOfferWithAi({
    rawTitle: item.title,
    rawEmployerName: item.employerName,
    rawCity: item.city,
    rawText: item.description,
    inlineImages,
    deadlineHint: item.deadlineHint ?? null,
    knownApplyUrl: item.applyUrl ?? null,
    fallbackCategorySlug: guessCategorySlug(`${item.title} ${item.summary ?? ''} ${item.employerName}`),
  }).catch(() => null);

  const cleanEmployerName =
    structured?.employerName?.trim() ||
    stripAggregatorText(item.employerName).trim() ||
    'Employeur RDC';
  const cleanTitle =
    structured?.title?.trim() || stripAggregatorText(item.title).trim() || item.title;
  const cleanCity = structured?.city?.trim() || item.city || 'Kinshasa';
  const cleanApplyEmail = structured?.applyEmail || item.applyEmail || null;

  const rawApplyUrl = structured?.applyUrl || item.applyUrl || null;
  const cleanApplyUrl =
    rawApplyUrl && !/mediacongo\.net/i.test(rawApplyUrl) ? rawApplyUrl : null;

  const applyChannels = cleanApplyUrl ? ['EXTERNAL_URL'] : ['WAB_FORM'];
  const requireCv = !cleanApplyUrl;

  const employerWebsite =
    item.employerWebsite && !/mediacongo\.net/i.test(item.employerWebsite)
      ? item.employerWebsite
      : null;

  const employerLogoUrl = await resolveAndStoreEmployerLogo(
    cleanEmployerName,
    {
      directLogoUrl: item.employerLogoUrl,
      website: employerWebsite,
      applyEmail: cleanApplyEmail,
      applyUrl: cleanApplyUrl,
    },
    runner,
  ).catch(() => null);

  const rawFallbackDesc =
    stripAggregatorText(item.description) ||
    `${cleanEmployerName} recrute : ${cleanTitle}${cleanCity ? ` (${cleanCity})` : ''}.`;
  const fallbackHtml =
    formatCleanOfferHtml(rawFallbackDesc, { title: cleanTitle }) ||
    `<p>${cleanEmployerName} recrute : ${cleanTitle}.</p>`;

  const applyInstructions =
    structured?.applyInstructions ||
    item.applyInstructions ||
    (cleanApplyEmail
      ? `Vous pouvez envoyer votre dossier via Wab-infos Emploi ou directement à ${cleanApplyEmail}.`
      : images.length > 0 || attachments.length > 0
        ? 'Consultez les visuels ou documents officiels joints ci-dessus pour connaître les pièces demandées et les modalités complètes.'
        : null);

  const cleanSummarySource =
    structured?.summary ||
    stripHtmlToPlain(stripAggregatorText(item.summary || '')) ||
    `${cleanEmployerName} — ${cleanTitle}`;
  const cleanSummary = cleanSummarySource
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);

  const finalDescription =
    structured?.descriptionHtml && !isPlaceholderOfferText(structured.descriptionHtml)
      ? structured.descriptionHtml
      : fallbackHtml;

  return {
    title: cleanTitle,
    employerName: cleanEmployerName,
    employerWebsite,
    employerVerified: item.employerVerified ?? false,
    employerLogoUrl,
    summary: cleanSummary,
    description: finalDescription,
    responsibilities: structured?.responsibilities ?? [],
    requirements: structured?.requirements ?? [],
    benefits: structured?.benefits ?? [],
    skills: structured?.skills ?? [],
    languages: structured?.languages ?? [],
    educationLevel: structured?.educationLevel ?? null,
    experienceYearsMin: structured?.experienceYearsMin ?? null,
    experienceYearsMax: structured?.experienceYearsMax ?? null,
    contractType:
      structured?.contractType ?? item.contractType ?? guessContractType(cleanTitle, rawFallbackDesc),
    workMode:
      item.workMode === 'REMOTE'
        ? 'REMOTE'
        : structured?.workMode ?? item.workMode ?? 'ON_SITE',
    seniority: structured?.seniority ?? item.seniority ?? 'MID',
    city: cleanCity,
    country: item.country || 'RD Congo',
    categorySlug:
      structured?.categorySlug ||
      guessCategorySlug(`${cleanTitle} ${rawFallbackDesc} ${cleanEmployerName}`),
    vacancyCount: item.vacancyCount ?? 1,
    expiresAt: item.expiresAt || structured?.expiresAt || null,
    applyChannels,
    applyUrl: cleanApplyUrl,
    applyEmail: cleanApplyEmail,
    applyInstructions,
    requireCv,
    images,
    attachments,
    sourceKind: item.sourceKind,
    sourceName: item.sourceName,
    sourceUrl: item.sourceUrl,
  };
}

async function resolveOrCreateEmployer(
  input: {
    name: string;
    website: string | null;
    city: string | null;
    country: string;
    isVerified: boolean;
    logoUrl: string | null;
  },
  employerBySlug: Map<string, Awaited<ReturnType<typeof listAdminEmployers>>[number]>,
  runner?: QueryRunner,
) {
  const empSlug = slugifyEmploi(input.name, 80);
  let employer = employerBySlug.get(empSlug);
  if (!employer) {
    employer = await createAdminEmployer(
      {
        name: input.name,
        logo: input.logoUrl,
        website: input.website,
        city: input.city || 'Kinshasa',
        country: input.country || 'RD Congo',
        countryCode: 'CD',
        isVerified: input.isVerified,
      },
      runner,
    );
    employerBySlug.set(employer.slug, employer);
  } else if (input.logoUrl && !employer.logo) {
    await setEmployerLogoIfEmpty(employer.id, input.logoUrl, runner);
    employer = { ...employer, logo: input.logoUrl };
    employerBySlug.set(employer.slug, employer);
  }
  return employer;
}

async function ingestNormalizedJobs(
  entries: NormalizedCandidate[],
  actorEmail: string,
  runner?: QueryRunner,
): Promise<{ imported: number; skipped: number }> {
  if (runner) await ensureEmploiSchema(runner);
  else await ensureEmploiSchema();

  const existingJobs = await listAdminJobs({}, runner);
  const knownSourceUrls = new Set(
    existingJobs.map((j) => j.sourceUrl).filter((u): u is string => Boolean(u)),
  );

  const employers = await listAdminEmployers(runner);
  const employerBySlug = new Map(employers.map((e) => [e.slug, e]));

  let imported = 0;
  let skipped = 0;

  for (const item of entries) {
    if (!item.title || !item.sourceUrl || knownSourceUrls.has(item.sourceUrl)) {
      skipped += 1;
      continue;
    }

    const enriched = await prepareEnrichedPayload(item, runner);
    const employer = await resolveOrCreateEmployer(
      {
        name: enriched.employerName,
        website: enriched.employerWebsite,
        city: enriched.city,
        country: enriched.country,
        isVerified: enriched.employerVerified,
        logoUrl: enriched.employerLogoUrl,
      },
      employerBySlug,
      runner,
    );

    await createAdminJob(
      {
        title: enriched.title,
        summary: enriched.summary,
        description: enriched.description,
        status: 'APPROVED',
        contractType: enriched.contractType,
        workMode: enriched.workMode,
        seniority: enriched.seniority,
        categorySlug: enriched.categorySlug,
        employerId: employer.id,
        city: enriched.city,
        country: enriched.country,
        countryCode: 'CD',
        requirements: enriched.requirements,
        responsibilities: enriched.responsibilities,
        benefits: enriched.benefits,
        skills: enriched.skills,
        languages: enriched.languages,
        educationLevel: enriched.educationLevel,
        experienceYearsMin: enriched.experienceYearsMin,
        experienceYearsMax: enriched.experienceYearsMax,
        vacancyCount: enriched.vacancyCount,
        applyChannels: enriched.applyChannels,
        applyUrl: enriched.applyUrl,
        applyEmail: enriched.applyEmail,
        applyInstructions: enriched.applyInstructions,
        requireCv: enriched.requireCv,
        images: enriched.images,
        attachments: enriched.attachments,
        sourceKind: enriched.sourceKind,
        sourceName: enriched.sourceName,
        sourceUrl: enriched.sourceUrl,
        attributionText: null,
        attributionUrl: null,
        expiresAt: enriched.expiresAt,
      },
      actorEmail,
      runner,
    );

    knownSourceUrls.add(item.sourceUrl);
    imported += 1;
  }

  return { imported, skipped };
}

async function fetchOnemCandidateByCard(card: ParsedOnemCard): Promise<NormalizedCandidate> {
  let detail: ParsedOnemDetail | null = null;
  try {
    const detHtml = await fetchText(
      'https://www.onem.cd/demandeurs-demploi/offres-demploi/details-offre-demploi',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `offreid=${encodeURIComponent(card.offreId)}`,
      },
    );
    detail = parseOnemDetailHtml(detHtml);
  } catch {
    detail = null;
  }

  const sourceUrl = `https://www.onem.cd/demandeurs-demploi/offres-demploi?offreid=${encodeURIComponent(card.offreId)}`;
  const deadlineText = detail?.deadlineText || card.deadlineText;
  const deadlineIso = parseFlexibleDate(deadlineText);
  const fullBody = detail?.fullText || detail?.missionText || '';
  const metaParts = [
    card.offerNumber ? `N° Offre ONEM : ${card.offerNumber}` : null,
    detail?.classification ? `Classification : ${detail.classification}` : null,
    detail?.city ? `Localisation : ${detail.city}` : null,
    deadlineText ? `Date limite : ${deadlineText}` : null,
  ].filter(Boolean);

  return {
    title: card.title,
    employerName: card.employerName,
    employerWebsite: /^onem/i.test(card.employerName) ? 'https://www.onem.cd' : null,
    employerVerified: true,
    city: detail?.city || 'RD Congo',
    summary: fullBody ? fullBody.slice(0, 220) : metaParts.join(' · '),
    description: [fullBody, metaParts.join('\n')].filter(Boolean).join('\n\n') || card.title,
    vacancyCount: detail?.vacancyCount ?? 1,
    expiresAt: deadlineIso,
    deadlineHint: deadlineText,
    sourceKind: 'ONEM_RDC',
    sourceName: null,
    sourceUrl,
    applyUrl: 'https://www.onem.cd/demandeurs-demploi/offres-demploi',
    applyInstructions: card.offerNumber
      ? `Postulez sur le portail ONEM RDC avec le numéro d'offre ${card.offerNumber}${deadlineText ? ` avant le ${deadlineText}` : ''}.`
      : null,
    documentUrls: detail?.documentUrls,
  };
}

async function importOnem(
  actorEmail: string,
  limit = 12,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  const sourceId = 'onem';
  const sourceName = 'ONEM RDC';
  try {
    const html = await fetchText('https://www.onem.cd/demandeurs-demploi/offres-demploi');
    const cards = parseOnemListingHtml(html).slice(0, limit);
    const entries: NormalizedCandidate[] = [];
    for (const card of cards) {
      entries.push(await fetchOnemCandidateByCard(card));
    }

    const { imported, skipped } = await ingestNormalizedJobs(entries, actorEmail, runner);
    return { sourceId, sourceName, imported, skipped, fetched: cards.length };
  } catch (err) {
    return {
      sourceId,
      sourceName,
      imported: 0,
      skipped: 0,
      fetched: 0,
      error: err instanceof Error ? err.message : 'Erreur ONEM RDC.',
    };
  }
}

async function importSuccessFactorsSource(
  config: {
    sourceId: 'enabel' | 'icrc';
    sourceName: string;
    employerName: string;
    employerWebsite: string;
    searchUrl: string;
    baseOrigin: string;
  },
  actorEmail: string,
  limit = 12,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  try {
    const html = await fetchText(config.searchUrl);
    const items = parseSuccessFactorsListingHtml(html, config.baseOrigin).slice(0, limit);
    const entries: NormalizedCandidate[] = [];

    for (const item of items) {
      let detail: ParsedSuccessFactorsDetail = {
        description: null,
        deadlineText: null,
        documentUrls: [],
        imageUrls: [],
        applyEmail: null,
      };
      try {
        const detHtml = await fetchText(item.url);
        detail = parseSuccessFactorsDetail(detHtml, config.baseOrigin);
      } catch {
        // fallback below
      }

      entries.push({
        title: item.title,
        employerName: config.employerName,
        employerWebsite: config.employerWebsite,
        employerVerified: true,
        city: item.city || 'RD Congo',
        summary: detail.description
          ? detail.description.slice(0, 220)
          : `${config.employerName} — ${item.title}`,
        description: detail.description || item.title,
        expiresAt: parseFlexibleDate(detail.deadlineText),
        deadlineHint: detail.deadlineText,
        sourceKind: config.sourceId.toUpperCase(),
        sourceName: null,
        sourceUrl: item.url,
        applyUrl: item.url,
        applyEmail: detail.applyEmail,
        documentUrls: detail.documentUrls,
      });
    }

    const { imported, skipped } = await ingestNormalizedJobs(entries, actorEmail, runner);
    return {
      sourceId: config.sourceId,
      sourceName: config.sourceName,
      imported,
      skipped,
      fetched: items.length,
    };
  } catch (err) {
    return {
      sourceId: config.sourceId,
      sourceName: config.sourceName,
      imported: 0,
      skipped: 0,
      fetched: 0,
      error: err instanceof Error ? err.message : `Erreur ${config.sourceName}.`,
    };
  }
}

async function importMediaCongo(
  actorEmail: string,
  limit = 12,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  const sourceId = 'mediacongo';
  const sourceName = 'Entreprises & ONG RDC';
  try {
    const html = await fetchText('https://www.mediacongo.net/emplois.html');
    const items = parseMediaCongoListingHtml(html).slice(0, limit);
    const entries: NormalizedCandidate[] = [];

    for (const item of items) {
      let parsedDetail: ParsedMediaCongoDetail | null = null;
      try {
        const detHtml = await fetchText(item.url);
        parsedDetail = parseMediaCongoDetail(detHtml);
      } catch {
        parsedDetail = null;
      }
      if (parsedDetail?.expired) continue;

      const employerName = parsedDetail?.employerName || item.employerName;
      const city = parsedDetail?.city || item.city || 'Kinshasa';
      const rawText = parsedDetail?.text || '';
      const hasMedia = Boolean(
        (parsedDetail?.imageUrls.length ?? 0) > 0 || (parsedDetail?.documentUrls.length ?? 0) > 0,
      );
      if (!rawText && !hasMedia) continue;

      entries.push({
        title: item.title,
        employerName,
        employerVerified: false,
        city,
        summary: rawText ? rawText.slice(0, 220) : `${employerName} recrute : ${item.title}`,
        description: rawText || `${employerName} — ${item.title} (${city}).`,
        deadlineHint: parsedDetail?.deadlineText ?? null,
        expiresAt: parseFlexibleDate(parsedDetail?.deadlineText),
        sourceKind: 'MEDIACONGO',
        sourceName: null,
        sourceUrl: item.url,
        applyUrl: parsedDetail?.applyUrl ?? null,
        applyEmail: parsedDetail?.applyEmail ?? null,
        imageUrls: parsedDetail?.imageUrls ?? [],
        documentUrls: parsedDetail?.documentUrls ?? [],
      });
    }

    const { imported, skipped } = await ingestNormalizedJobs(entries, actorEmail, runner);
    return { sourceId, sourceName, imported, skipped, fetched: items.length };
  } catch (err) {
    return {
      sourceId,
      sourceName,
      imported: 0,
      skipped: 0,
      fetched: 0,
      error: err instanceof Error ? err.message : 'Erreur import offres RDC.',
    };
  }
}

export async function enrichExistingJobsWithAi(
  actorEmail: string,
  options: { limit?: number; onlyIncomplete?: boolean; jobId?: string; runner?: QueryRunner } = {},
): Promise<{
  checked: number;
  enriched: number;
  expired: number;
  skipped: number;
  errors: Array<{ id: string; title: string; error: string }>;
}> {
  const runner = options.runner;
  if (runner) await ensureEmploiSchema(runner);
  else await ensureEmploiSchema();

  const { isPlaceholderOfferText } = await import('./emploi-ai');
  const limit = Math.min(80, Math.max(1, options.limit ?? 40));
  const allJobs = await listAdminJobs({}, runner);
  const targets = allJobs
    .filter((job) => {
      if (options.jobId && job.id !== options.jobId) return false;
      if (options.onlyIncomplete) {
        const desc = job.description || '';
        const descLen = desc.length;
        const hasAggregator = /mediacongo/i.test(
          `${job.sourceName || ''} ${desc} ${job.attributionText || ''} ${job.applyUrl || ''}`,
        );
        const missingLogo = !job.employer?.logo;
        const imageWithoutText = (job.images?.length ?? 0) > 0 && descLen < 900;
        const hasFormattingIssues =
          /\r|<ul>\s*<\/ul>|[\u00a0]/.test(desc) ||
          isPlaceholderOfferText(desc) ||
          ((job.responsibilities?.length ?? 0) === 0 && (job.requirements?.length ?? 0) === 0);
        return (
          descLen < 400 ||
          hasAggregator ||
          missingLogo ||
          imageWithoutText ||
          hasFormattingIssues
        );
      }
      return true;
    })
    .slice(0, limit);

  const employers = await listAdminEmployers(runner);
  const employerBySlug = new Map(employers.map((e) => [e.slug, e]));

  let enrichedCount = 0;
  let expiredCount = 0;
  let skippedCount = 0;
  const errors: Array<{ id: string; title: string; error: string }> = [];

  for (const job of targets) {
    try {
      let candidate: NormalizedCandidate | null = null;

      if (job.sourceKind === 'ONEM_RDC' && job.sourceUrl) {
        const offreId = /[?&]offreid=([^&]+)/.exec(job.sourceUrl)?.[1];
        if (offreId) {
          candidate = await fetchOnemCandidateByCard({
            offreId: decodeURIComponent(offreId),
            title: job.title,
            employerName: job.employer?.name || 'ONEM RDC',
            deadlineText: null,
            offerNumber: null,
          });
        }
      } else if (
        (job.sourceKind === 'ENABEL' || job.sourceKind === 'ICRC') &&
        job.sourceUrl &&
        isSafePublicImportUrl(job.sourceUrl)
      ) {
        const detHtml = await fetchText(job.sourceUrl);
        const origin = new URL(job.sourceUrl).origin;
        const detail = parseSuccessFactorsDetail(detHtml, origin);
        candidate = {
          title: job.title,
          employerName: job.employer?.name || (job.sourceKind === 'ENABEL' ? 'Enabel' : 'CICR'),
          employerWebsite: job.employer?.website || origin,
          employerVerified: true,
          city: job.city || 'RD Congo',
          summary: detail.description ? detail.description.slice(0, 220) : job.summary,
          description: detail.description || job.description || job.title,
          deadlineHint: detail.deadlineText,
          expiresAt: parseFlexibleDate(detail.deadlineText) ?? job.expiresAt,
          sourceKind: job.sourceKind,
          sourceName: null,
          sourceUrl: job.sourceUrl,
          applyUrl: job.sourceUrl,
          applyEmail: detail.applyEmail,
          documentUrls: detail.documentUrls,
        };
      } else if (
        job.sourceKind === 'MEDIACONGO' &&
        job.sourceUrl &&
        isSafePublicImportUrl(job.sourceUrl)
      ) {
        const detHtml = await fetchText(job.sourceUrl);
        const parsedDetail = parseMediaCongoDetail(detHtml);
        if (parsedDetail.expired) {
          await updateAdminJob(
            job.id,
            {
              status: 'EXPIRED',
              sourceName: null,
              attributionText: null,
              attributionUrl: null,
            },
            actorEmail,
            runner,
          );
          expiredCount += 1;
          continue;
        }
        const hasExistingImages = (job.images?.length ?? 0) > 0;
        const hasImages = hasExistingImages || parsedDetail.imageUrls.length > 0;
        const sourceText =
          parsedDetail.text && parsedDetail.text.length >= 80
            ? parsedDetail.text
            : hasImages
              ? ''
              : isPlaceholderOfferText(job.description || '')
                ? ''
                : job.description || job.title;
        candidate = {
          title: job.title,
          employerName: parsedDetail.employerName || job.employer?.name || 'Entreprise RDC',
          employerVerified: false,
          city: parsedDetail.city || job.city || 'Kinshasa',
          summary: parsedDetail.text ? parsedDetail.text.slice(0, 220) : job.summary,
          description: sourceText,
          deadlineHint: parsedDetail.deadlineText,
          expiresAt: parseFlexibleDate(parsedDetail.deadlineText) ?? job.expiresAt,
          sourceKind: 'MEDIACONGO',
          sourceName: null,
          sourceUrl: job.sourceUrl,
          applyUrl: parsedDetail.applyUrl,
          applyEmail: parsedDetail.applyEmail,
          imageUrls: hasExistingImages ? [] : parsedDetail.imageUrls,
          existingImages: job.images,
          documentUrls: (job.attachments?.length ?? 0) > 0 ? [] : parsedDetail.documentUrls,
        };
      } else {
        candidate = {
          title: job.title,
          employerName: job.employer?.name || 'Employeur RDC',
          employerWebsite: job.employer?.website || null,
          employerVerified: Boolean(job.employer?.isVerified),
          city: job.city,
          summary: job.summary,
          description: job.description || job.title,
          expiresAt: job.expiresAt,
          sourceKind: job.sourceKind || 'DIRECT',
          sourceName: null,
          sourceUrl: job.sourceUrl || '',
          applyUrl: job.applyUrl,
          applyEmail: job.applyEmail,
        };
      }

      if (!candidate) {
        skippedCount += 1;
        continue;
      }

      const enriched = await prepareEnrichedPayload(candidate, runner);
      const employer = await resolveOrCreateEmployer(
        {
          name: enriched.employerName,
          website: enriched.employerWebsite,
          city: enriched.city,
          country: enriched.country,
          isVerified: enriched.employerVerified,
          logoUrl: enriched.employerLogoUrl,
        },
        employerBySlug,
        runner,
      );

      await updateAdminJob(
        job.id,
        {
          title: enriched.title,
          summary: enriched.summary,
          description: enriched.description,
          contractType: enriched.contractType,
          workMode: enriched.workMode,
          seniority: enriched.seniority,
          categorySlug: enriched.categorySlug,
          employerId: employer.id,
          city: enriched.city,
          requirements:
            enriched.requirements.length > 0 ? enriched.requirements : job.requirements,
          responsibilities:
            enriched.responsibilities.length > 0 ? enriched.responsibilities : job.responsibilities,
          benefits: enriched.benefits.length > 0 ? enriched.benefits : job.benefits,
          skills: enriched.skills.length > 0 ? enriched.skills : job.skills,
          languages: enriched.languages.length > 0 ? enriched.languages : job.languages,
          educationLevel: enriched.educationLevel ?? job.educationLevel,
          experienceYearsMin: enriched.experienceYearsMin ?? job.experienceYearsMin,
          experienceYearsMax: enriched.experienceYearsMax ?? job.experienceYearsMax,
          applyChannels: enriched.applyChannels,
          applyUrl: enriched.applyUrl,
          applyEmail: enriched.applyEmail,
          applyInstructions: enriched.applyInstructions,
          requireCv: enriched.requireCv,
          images: enriched.images.length > 0 ? enriched.images : job.images,
          attachments: enriched.attachments.length > 0 ? enriched.attachments : job.attachments,
          sourceName: null,
          attributionText: null,
          attributionUrl: null,
          expiresAt: enriched.expiresAt ?? job.expiresAt,
        },
        actorEmail,
        runner,
      );

      enrichedCount += 1;
    } catch (err) {
      errors.push({
        id: job.id,
        title: job.title,
        error: err instanceof Error ? err.message : 'Erreur enrichissement',
      });
    }
  }

  return {
    checked: targets.length,
    enriched: enrichedCount,
    expired: expiredCount,
    skipped: skippedCount,
    errors,
  };
}

/* ──────────────────────── PARSEURS REMOTE AFRIQUE ──────────────────────── */

const AFRICA_WORLDWIDE_LOCATION_RX =
  /\b(?:worldwide|anywhere(?:\s+in\s+the\s+world)?|global|everywhere|all\s+countries|all\s+locations|emea|europe\s*(?:&|and)\s*africa|africa|afrique|sub[- ]?saharan|francophone|congo|drc|rdc|kinshasa|lubumbashi|kenya|nigeria|south\s+africa|ghana|rwanda|senegal|s[ée]n[ée]gal|c[oô]te\s+d['’]ivoire|ivory\s+coast|cameroon|cameroun|egypt|morocco|maroc|tunisia|ethiopia|tanzania|uganda)\b/i;

const RESTRICTED_NON_AFRICA_RX =
  /\b(?:u\.?s\.?\s*only|usa\s*only|united\s+states|north\s+america|canada\s*only|u\.?k\.?\s*only|united\s+kingdom|europe\s*only|eu\s*only|eea\s*only|latam|latin\s+america|apac|asia\s*only|australia|new\s+zealand|india\s*only|brazil|germany|poland|spain|france\s*only|mexico|argentina|colombia)\b/i;

export function isAfricaFriendlyRemoteLocation(
  location?: string | string[] | null,
  timezoneRestrictions?: number[] | null,
  options: { emptyMeansWorldwide?: boolean } = {},
): boolean {
  const emptyMeansWorldwide = options.emptyMeansWorldwide ?? true;
  const parts = Array.isArray(location)
    ? location.map((s) => String(s || '').trim()).filter(Boolean)
    : location
      ? [String(location).trim()].filter(Boolean)
      : [];

  if (parts.length === 0) {
    if (!emptyMeansWorldwide) return false;
    if (Array.isArray(timezoneRestrictions) && timezoneRestrictions.length > 0) {
      return timezoneRestrictions.some((tz) => tz >= -1 && tz <= 3);
    }
    return true;
  }

  const joined = parts.join(' | ');
  if (AFRICA_WORLDWIDE_LOCATION_RX.test(joined)) {
    return !/\b(?:except\s+africa|excluding\s+africa|no\s+africa)\b/i.test(joined);
  }
  if (RESTRICTED_NON_AFRICA_RX.test(joined)) {
    return false;
  }
  return false;
}

function stripTrackingParams(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref']) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

function remoteCityLabel(locationText: string): string {
  if (/\b(?:africa|afrique|congo|drc|rdc|kinshasa|kenya|nigeria|south\s+africa|ghana|rwanda|senegal)\b/i.test(locationText)) {
    return 'Télétravail (Afrique)';
  }
  return 'Télétravail (Monde / Afrique)';
}

export function parseHimalayasJobsJson(data: unknown): NormalizedCandidate[] {
  const obj = data && typeof data === 'object' ? (data as { jobs?: unknown[] }) : null;
  const jobs = Array.isArray(obj?.jobs) ? obj.jobs : [];
  const out: NormalizedCandidate[] = [];

  for (const raw of jobs) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const title = String(item.title || '').trim();
    const company = String(item.companyName || '').trim();
    const guid = stripTrackingParams(String(item.guid || item.applicationLink || '').trim());
    if (!title || !company || !guid || !isSafePublicImportUrl(guid)) continue;

    const locs = Array.isArray(item.locationRestrictions)
      ? item.locationRestrictions.map((x) => String(x || '').trim()).filter(Boolean)
      : [];
    const tzs = Array.isArray(item.timezoneRestrictions)
      ? item.timezoneRestrictions.filter((n): n is number => typeof n === 'number')
      : [];
    if (!isAfricaFriendlyRemoteLocation(locs, tzs, { emptyMeansWorldwide: true })) {
      continue;
    }

    const description = stripTags(String(item.description || item.excerpt || title));
    const applyUrl = stripTrackingParams(String(item.applicationLink || guid));
    const expiryNum = typeof item.expiryDate === 'number' ? item.expiryDate : null;
    const expiresAt =
      expiryNum && Number.isFinite(expiryNum)
        ? new Date(expiryNum * 1000).toISOString()
        : null;
    const locLabel = locs.join(', ') || 'Worldwide';

    out.push({
      title,
      employerName: company,
      employerLogoUrl: typeof item.companyLogo === 'string' ? item.companyLogo : null,
      employerVerified: false,
      city: remoteCityLabel(locLabel),
      country: 'Afrique / Télétravail',
      summary: stripTags(String(item.excerpt || '')).slice(0, 220) || `${company} — ${title}`,
      description: [description, `Zone géographique : ${locLabel} (Télétravail)`].filter(Boolean).join('\n\n'),
      contractType: guessContractType(title, String(item.employmentType || '')),
      workMode: 'REMOTE',
      expiresAt,
      sourceKind: 'HIMALAYAS',
      sourceName: 'Himalayas',
      sourceUrl: guid,
      applyUrl: isSafePublicImportUrl(applyUrl) ? applyUrl : guid,
      applyInstructions: `Poste en télétravail (${locLabel}). Candidature directe via le lien officiel de l'annonce.`,
    });
  }
  return out;
}

export function parseWeWorkRemotelyRss(xml: string): NormalizedCandidate[] {
  const out: NormalizedCandidate[] = [];
  const readTag = (block: string, tag: string): string => {
    const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block);
    if (!m) return '';
    return m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1').trim();
  };

  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const block = m[0];
    const region = stripTags(readTag(block, 'region'));
    if (!isAfricaFriendlyRemoteLocation(region, null, { emptyMeansWorldwide: false })) {
      continue;
    }

    const rawTitle = stripTags(readTag(block, 'title'));
    const link = stripTrackingParams(decodeHtml(readTag(block, 'link') || readTag(block, 'guid')));
    const guid = stripTrackingParams(decodeHtml(readTag(block, 'guid') || link));
    if (!rawTitle || !guid || !isSafePublicImportUrl(guid)) continue;

    let employerName = 'Entreprise Remote';
    let title = rawTitle;
    const split = /^([^:]{2,60}):\s+(.+)$/.exec(rawTitle);
    if (split) {
      employerName = split[1].trim();
      title = split[2].trim();
    }

    const rawDescHtml = readTag(block, 'description');
    const description = stripTags(decodeHtml(rawDescHtml));
    const mediaLogo = /<media:content[^>]+url=["']([^"']+)["']/i.exec(block)?.[1] || null;
    const jobType = stripTags(readTag(block, 'type'));
    const skills = stripTags(readTag(block, 'skills'));
    const expiresRaw = readTag(block, 'expires_at');

    out.push({
      title,
      employerName,
      employerLogoUrl: mediaLogo,
      employerVerified: false,
      city: remoteCityLabel(region),
      country: 'Afrique / Télétravail',
      summary: description.slice(0, 220) || `${employerName} — ${title}`,
      description: [
        description,
        skills ? `Compétences : ${skills}` : '',
        `Zone : ${region} (Télétravail)`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      contractType: guessContractType(title, jobType),
      workMode: 'REMOTE',
      expiresAt: parseFlexibleDate(expiresRaw),
      sourceKind: 'WEWORKREMOTELY',
      sourceName: 'We Work Remotely',
      sourceUrl: guid,
      applyUrl: isSafePublicImportUrl(link) ? link : guid,
      applyInstructions: `Poste en télétravail (${region}). Postulez via le lien de l'annonce officielle.`,
    });
  }
  return out;
}

export function parseRemoteOkJson(data: unknown): NormalizedCandidate[] {
  const rows = Array.isArray(data) ? data : [];
  const out: NormalizedCandidate[] = [];

  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (!item.position || !item.company || !item.url) continue;

    const location = String(item.location || '').trim();
    if (!isAfricaFriendlyRemoteLocation(location, null, { emptyMeansWorldwide: true })) {
      continue;
    }

    const title = decodeHtml(String(item.position)).trim();
    const company = decodeHtml(String(item.company)).trim();
    const sourceUrl = stripTrackingParams(String(item.url));
    const applyUrl = stripTrackingParams(String(item.apply_url || sourceUrl));
    if (!isSafePublicImportUrl(sourceUrl)) continue;

    const tags = Array.isArray(item.tags)
      ? item.tags.map((t) => String(t || '').trim()).filter(Boolean).join(', ')
      : '';
    const description = stripTags(decodeHtml(String(item.description || '')));
    const logo = String(item.company_logo || item.logo || '').trim() || null;

    out.push({
      title,
      employerName: company,
      employerLogoUrl: logo,
      employerVerified: false,
      city: remoteCityLabel(location || 'Worldwide'),
      country: 'Afrique / Télétravail',
      summary: description.slice(0, 220) || `${company} — ${title}`,
      description: [
        description || `${company} recrute : ${title}.`,
        tags ? `Domaines : ${tags}` : '',
        `Zone : ${location || 'Worldwide'} (Télétravail)`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      contractType: guessContractType(title, tags),
      workMode: 'REMOTE',
      sourceKind: 'REMOTEOK',
      sourceName: 'Remote OK',
      sourceUrl,
      applyUrl: isSafePublicImportUrl(applyUrl) ? applyUrl : sourceUrl,
      applyInstructions: `Poste en télétravail (${location || 'Worldwide'}). Candidature directe via Remote OK.`,
    });
  }
  return out;
}

export function parseRemotiveJson(data: unknown): NormalizedCandidate[] {
  const obj = data && typeof data === 'object' ? (data as { jobs?: unknown[] }) : null;
  const jobs = Array.isArray(obj?.jobs) ? obj.jobs : [];
  const out: NormalizedCandidate[] = [];

  for (const raw of jobs) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const title = decodeHtml(String(item.title || '')).trim();
    const company = decodeHtml(String(item.company_name || '')).trim();
    const url = stripTrackingParams(String(item.url || '').trim());
    if (!title || !company || !url || !isSafePublicImportUrl(url)) continue;

    const location = String(item.candidate_required_location || '').trim();
    if (!isAfricaFriendlyRemoteLocation(location, null, { emptyMeansWorldwide: false })) {
      continue;
    }

    const description = stripTags(decodeHtml(String(item.description || '')));
    const salary = String(item.salary || '').trim();
    const jobType = String(item.job_type || '').trim();

    out.push({
      title,
      employerName: company,
      employerLogoUrl: typeof item.company_logo === 'string' ? item.company_logo : null,
      employerVerified: false,
      city: remoteCityLabel(location),
      country: 'Afrique / Télétravail',
      summary: description.slice(0, 220) || `${company} — ${title}`,
      description: [
        description,
        salary ? `Rémunération indiquée : ${salary}` : '',
        `Zone : ${location} (Télétravail)`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      contractType: guessContractType(title, jobType),
      workMode: 'REMOTE',
      sourceKind: 'REMOTIVE',
      sourceName: 'Remotive',
      sourceUrl: url,
      applyUrl: url,
      applyInstructions: `Poste en télétravail (${location}). Candidature via l'offre officielle.`,
    });
  }
  return out;
}

export function parseJobicyJson(data: unknown): NormalizedCandidate[] {
  const obj = data && typeof data === 'object' ? (data as { jobs?: unknown[] }) : null;
  const jobs = Array.isArray(obj?.jobs) ? obj.jobs : [];
  const out: NormalizedCandidate[] = [];

  for (const raw of jobs) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const title = decodeHtml(String(item.jobTitle || '')).trim();
    const company = decodeHtml(String(item.companyName || '')).trim();
    const url = stripTrackingParams(String(item.url || '').trim());
    if (!title || !company || !url || !isSafePublicImportUrl(url)) continue;

    const geo = String(item.jobGeo || '').trim();
    if (!isAfricaFriendlyRemoteLocation(geo, null, { emptyMeansWorldwide: false })) {
      continue;
    }

    const description = stripTags(decodeHtml(String(item.jobDescription || item.jobExcerpt || '')));
    const jobType = Array.isArray(item.jobType) ? item.jobType.join(' ') : String(item.jobType || '');

    out.push({
      title,
      employerName: company,
      employerLogoUrl: typeof item.companyLogo === 'string' ? item.companyLogo : null,
      employerVerified: false,
      city: remoteCityLabel(geo),
      country: 'Afrique / Télétravail',
      summary: stripTags(decodeHtml(String(item.jobExcerpt || ''))).slice(0, 220) || `${company} — ${title}`,
      description: [description, `Zone : ${geo} (Télétravail)`].filter(Boolean).join('\n\n'),
      contractType: guessContractType(title, jobType),
      workMode: 'REMOTE',
      sourceKind: 'JOBICY',
      sourceName: 'Jobicy',
      sourceUrl: url,
      applyUrl: url,
      applyInstructions: `Poste en télétravail (${geo}). Candidature directe via le lien de l'annonce.`,
    });
  }
  return out;
}

async function importHimalayasRemote(
  actorEmail: string,
  limit = 6,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  const sourceId = 'himalayas';
  const sourceName = 'Himalayas (Remote)';
  try {
    const collected: NormalizedCandidate[] = [];
    let cursor: string | null = null;
    let totalFetched = 0;

    for (let page = 0; page < 4 && collected.length < limit; page += 1) {
      const apiUrl = cursor
        ? `https://himalayas.app/jobs/api?limit=20&cursor=${encodeURIComponent(cursor)}`
        : 'https://himalayas.app/jobs/api?limit=20';
      const rawJson = await fetchText(apiUrl, { headers: { Accept: 'application/json' } });
      const parsed = JSON.parse(rawJson) as { jobs?: unknown[]; nextCursor?: string | null };
      totalFetched += parsed.jobs?.length ?? 0;
      for (const entry of parseHimalayasJobsJson(parsed)) {
        collected.push(entry);
        if (collected.length >= limit) break;
      }
      cursor = parsed.nextCursor || null;
      if (!cursor) break;
    }

    const { imported, skipped } = await ingestNormalizedJobs(collected.slice(0, limit), actorEmail, runner);
    return { sourceId, sourceName, imported, skipped, fetched: totalFetched };
  } catch (err) {
    return {
      sourceId,
      sourceName,
      imported: 0,
      skipped: 0,
      fetched: 0,
      error: err instanceof Error ? err.message : 'Erreur Himalayas.',
    };
  }
}

async function importWeWorkRemotely(
  actorEmail: string,
  limit = 6,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  const sourceId = 'weworkremotely';
  const sourceName = 'We Work Remotely';
  try {
    const xml = await fetchText('https://weworkremotely.com/remote-jobs.rss', {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
    });
    const allItems = parseWeWorkRemotelyRss(xml);
    const entries = allItems.slice(0, limit);
    const { imported, skipped } = await ingestNormalizedJobs(entries, actorEmail, runner);
    return { sourceId, sourceName, imported, skipped, fetched: allItems.length };
  } catch (err) {
    return {
      sourceId,
      sourceName,
      imported: 0,
      skipped: 0,
      fetched: 0,
      error: err instanceof Error ? err.message : 'Erreur We Work Remotely.',
    };
  }
}

async function importRemoteOk(
  actorEmail: string,
  limit = 6,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  const sourceId = 'remoteok';
  const sourceName = 'Remote OK';
  try {
    const raw = await fetchText('https://remoteok.com/api', {
      headers: { Accept: 'application/json' },
    });
    const allItems = parseRemoteOkJson(JSON.parse(raw));
    const entries = allItems.slice(0, limit);
    const { imported, skipped } = await ingestNormalizedJobs(entries, actorEmail, runner);
    return { sourceId, sourceName, imported, skipped, fetched: allItems.length };
  } catch (err) {
    return {
      sourceId,
      sourceName,
      imported: 0,
      skipped: 0,
      fetched: 0,
      error: err instanceof Error ? err.message : 'Erreur Remote OK.',
    };
  }
}

async function importRemotive(
  actorEmail: string,
  limit = 6,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  const sourceId = 'remotive';
  const sourceName = 'Remotive';
  try {
    const raw = await fetchText('https://remotive.com/api/remote-jobs?limit=60', {
      headers: { Accept: 'application/json' },
    });
    const allItems = parseRemotiveJson(JSON.parse(raw));
    const entries = allItems.slice(0, limit);
    const { imported, skipped } = await ingestNormalizedJobs(entries, actorEmail, runner);
    return { sourceId, sourceName, imported, skipped, fetched: allItems.length };
  } catch (err) {
    return {
      sourceId,
      sourceName,
      imported: 0,
      skipped: 0,
      fetched: 0,
      error: err instanceof Error ? err.message : 'Erreur Remotive.',
    };
  }
}

async function importJobicy(
  actorEmail: string,
  limit = 6,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  const sourceId = 'jobicy';
  const sourceName = 'Jobicy';
  try {
    const [anyRaw, emeaRaw] = await Promise.all([
      fetchText('https://jobicy.com/api/v2/remote-jobs?count=40&geo=anywhere', {
        headers: { Accept: 'application/json' },
      }),
      fetchText('https://jobicy.com/api/v2/remote-jobs?count=40&geo=emea', {
        headers: { Accept: 'application/json' },
      }).catch(() => '{"jobs":[]}'),
    ]);
    const combined = [...parseJobicyJson(JSON.parse(anyRaw)), ...parseJobicyJson(JSON.parse(emeaRaw))];
    const dedup = new Map<string, NormalizedCandidate>();
    for (const item of combined) {
      if (!dedup.has(item.sourceUrl)) dedup.set(item.sourceUrl, item);
    }
    const allItems = Array.from(dedup.values());
    const entries = allItems.slice(0, limit);
    const { imported, skipped } = await ingestNormalizedJobs(entries, actorEmail, runner);
    return { sourceId, sourceName, imported, skipped, fetched: allItems.length };
  } catch (err) {
    return {
      sourceId,
      sourceName,
      imported: 0,
      skipped: 0,
      fetched: 0,
      error: err instanceof Error ? err.message : 'Erreur Jobicy.',
    };
  }
}

export async function importFromOfficialSource(
  sourceId: OfficialEmploiSourceId | 'all' | 'remote',
  actorEmail: string,
  options: { limit?: number; runner?: QueryRunner } = {},
): Promise<{
  results: SourceImportResult[];
  totalImported: number;
  totalSkipped: number;
}> {
  const requestedLimit = Math.min(25, Math.max(1, options.limit ?? 10));
  const targets: OfficialEmploiSourceId[] =
    sourceId === 'all'
      ? ['onem', 'enabel', 'icrc', 'mediacongo', ...REMOTE_AFRICA_SOURCE_IDS]
      : sourceId === 'remote'
        ? [...REMOTE_AFRICA_SOURCE_IDS]
        : [sourceId];
  const limit = targets.length > 1 ? Math.min(requestedLimit, 4) : requestedLimit;

  const results: SourceImportResult[] = [];
  for (const id of targets) {
    if (id === 'onem') {
      results.push(await importOnem(actorEmail, limit, options.runner));
    } else if (id === 'enabel') {
      results.push(
        await importSuccessFactorsSource(
          {
            sourceId: 'enabel',
            sourceName: 'Enabel RDC',
            employerName: 'Enabel (Coopération belge)',
            employerWebsite: 'https://www.enabel.be',
            searchUrl: 'https://jobs.enabel.be/search/?q=&locationsearch=Congo',
            baseOrigin: 'https://jobs.enabel.be',
          },
          actorEmail,
          limit,
          options.runner,
        ),
      );
    } else if (id === 'icrc') {
      results.push(
        await importSuccessFactorsSource(
          {
            sourceId: 'icrc',
            sourceName: 'CICR / ICRC',
            employerName: 'CICR (Comité International de la Croix-Rouge)',
            employerWebsite: 'https://www.icrc.org',
            searchUrl: 'https://careers.icrc.org/search/?q=&locationsearch=Congo',
            baseOrigin: 'https://careers.icrc.org',
          },
          actorEmail,
          limit,
          options.runner,
        ),
      );
    } else if (id === 'mediacongo') {
      results.push(await importMediaCongo(actorEmail, limit, options.runner));
    } else if (id === 'himalayas') {
      results.push(await importHimalayasRemote(actorEmail, limit, options.runner));
    } else if (id === 'weworkremotely') {
      results.push(await importWeWorkRemotely(actorEmail, limit, options.runner));
    } else if (id === 'remoteok') {
      results.push(await importRemoteOk(actorEmail, limit, options.runner));
    } else if (id === 'remotive') {
      results.push(await importRemotive(actorEmail, limit, options.runner));
    } else if (id === 'jobicy') {
      results.push(await importJobicy(actorEmail, limit, options.runner));
    }
  }

  return {
    results,
    totalImported: results.reduce((sum, r) => sum + r.imported, 0),
    totalSkipped: results.reduce((sum, r) => sum + r.skipped, 0),
  };
}

export async function importFromCustomRssUrl(
  rssUrl: string,
  sourceNameInput: string,
  actorEmail: string,
  limit = 15,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  if (!isSafePublicImportUrl(rssUrl)) {
    throw new Error('URL de flux RSS/Atom invalide ou non autorisée.');
  }

  const parsedUrl = new URL(rssUrl.trim());
  const hostName = parsedUrl.hostname.replace(/^www\./, '');
  const sourceName = sourceNameInput.trim() || hostName;

  const xml = await fetchText(rssUrl.trim(), {
    headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
  });
  const items = parseRssFeedXml(xml).slice(0, Math.min(25, Math.max(1, limit)));

  const entries: NormalizedCandidate[] = items.map((item) => ({
    title: item.title,
    employerName: sourceName,
    employerWebsite: `${parsedUrl.protocol}//${parsedUrl.host}`,
    employerVerified: false,
    city: 'RD Congo',
    summary: item.description ? item.description.slice(0, 220) : `${sourceName} — ${item.title}`,
    description: item.description || item.title,
    sourceKind: 'RSS_FEED',
    sourceName: null,
    sourceUrl: item.link,
    applyUrl: item.link,
  }));

  const { imported, skipped } = await ingestNormalizedJobs(entries, actorEmail, runner);
  return {
    sourceId: 'rss',
    sourceName,
    imported,
    skipped,
    fetched: items.length,
  };
}

/** Alias conservé pour rétrocompatibilité API. */
export async function importReliefWebRdcJobs(
  actorEmail: string,
  limit = 10,
  runner?: QueryRunner,
) {
  const summary = await importFromOfficialSource('all', actorEmail, { limit, runner });
  return {
    imported: summary.totalImported,
    skipped: summary.totalSkipped,
    totalFetched: summary.results.reduce((s, r) => s + r.fetched, 0),
    results: summary.results,
  };
}
