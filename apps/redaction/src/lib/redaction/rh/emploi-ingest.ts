import 'server-only';
import {
  createAdminEmployer,
  createAdminJob,
  ensureEmploiSchema,
  listAdminEmployers,
  listAdminJobs,
  type QueryRunner,
} from './emploi-db';
import { slugifyEmploi, type EmploiContractType } from './emploi-types';

export type OfficialEmploiSourceId = 'onem' | 'enabel' | 'icrc' | 'mediacongo';

export interface OfficialEmploiSourceMeta {
  id: OfficialEmploiSourceId;
  name: string;
  badge: string;
  url: string;
  description: string;
}

export const OFFICIAL_EMPLOI_SOURCES: readonly OfficialEmploiSourceMeta[] = [
  {
    id: 'onem',
    name: 'ONEM RDC (Office National de l’Emploi)',
    badge: 'Officiel RDC',
    url: 'https://www.onem.cd/demandeurs-demploi/offres-demploi',
    description:
      'Offres officielles publiées sur le portail national de l’ONEM (GIZ, Kamoa, entreprises & institutions en RDC).',
  },
  {
    id: 'enabel',
    name: 'Enabel RDC (Coopération belge)',
    badge: 'Coopération',
    url: 'https://jobs.enabel.be/search/?q=&locationsearch=Congo',
    description:
      'Postes et stages de l’Agence belge de développement en RD Congo (Kinshasa, Lubumbashi, Kisangani, Mbuji-Mayi…).',
  },
  {
    id: 'icrc',
    name: 'CICR / ICRC RDC (Croix-Rouge)',
    badge: 'International',
    url: 'https://careers.icrc.org/search/?q=&locationsearch=Congo',
    description:
      'Offres officielles du Comité International de la Croix-Rouge liées à la RD Congo.',
  },
  {
    id: 'mediacongo',
    name: 'MediaCongo Emplois RDC',
    badge: 'Référence RDC',
    url: 'https://www.mediacongo.net/emplois.html',
    description:
      'Avis de recrutement d’entreprises, ONG et projets publics / Banque mondiale / BAD en RDC.',
  },
] as const;

const USER_AGENT = 'Mozilla/5.0 (compatible; WabInfosEmploi/1.0; +https://wab-infos.com)';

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
    .replace(/&Eacute;/g, 'É')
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
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|h[1-6]|div|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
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

  // DD-MM-YYYY or DD.MM.YYYY or DD/MM/YYYY
  const dmy = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/.exec(trimmed);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]) - 1;
    const y = Number(dmy[3]);
    const dt = new Date(Date.UTC(y, m, d, 23, 59, 59));
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  // "30 January 2027" / "30 janvier 2027"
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
  if (/medic|health|sant|nutri|doctor|médecin|infirmier|nurse|laborator|pharma/.test(haystack)) {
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

  const vacancyRaw = pickField('Nombre de postes');
  const vacancyCount = vacancyRaw ? Math.max(1, Number.parseInt(vacancyRaw, 10) || 1) : 1;

  return {
    city: pickField('Localisation'),
    vacancyCount,
    classification: pickField('Classification'),
    deadlineText: pickField('Date limite'),
    missionText: missionMatch ? missionMatch[1].trim() : null,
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

export function parseSuccessFactorsDetailHtml(html: string): string | null {
  const jdMatch =
    /<(?:span|div)[^>]*class=["'][^"']*jobdescription[^"']*["'][^>]*>([\s\S]{80,15000}?)<\/(?:span|div)>/i.exec(
      html,
    );
  if (jdMatch) {
    const cleaned = stripTags(jdMatch[1]);
    if (cleaned.length > 40) return cleaned;
  }
  const metaMatch =
    /<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i.exec(html);
  return metaMatch ? decodeHtml(metaMatch[1]).trim() : null;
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

    let title = (cells[1] || nonEmpty[0]).replace(/\s+OEM\d+\b/i, '').trim();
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

export function parseMediaCongoDetailHtml(html: string): string | null {
  const match =
    /class=["'][^"']*article_ttext[^"']*["'][^>]*>([\s\S]{10,12000}?)<\/div>/i.exec(html);
  if (!match) return null;
  const text = stripTags(match[1]);
  return text.length >= 25 ? text : null;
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

  // RSS 2.0 <item>
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const block = m[0];
    const title = stripTags(readTag(block, 'title'));
    const link = decodeHtml(readTag(block, 'link')).trim();
    const description = stripTags(readTag(block, 'description')) || null;
    const pubDate = readTag(block, 'pubDate') || null;
    if (title && link) items.push({ title, link, description, pubDate });
  }

  // Atom <entry> fallback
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

/* ──────────────────────── HELPERS PERSISTANCE ──────────────────────── */

async function fetchText(url: string, init?: RequestInit): Promise<string> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} sur ${url}`);
  }
  return res.text();
}

export interface SourceImportResult {
  sourceId: string;
  sourceName: string;
  imported: number;
  skipped: number;
  fetched: number;
  error?: string;
}

async function ingestNormalizedJobs(
  entries: Array<{
    title: string;
    employerName: string;
    employerWebsite?: string | null;
    employerVerified?: boolean;
    city: string | null;
    country?: string;
    summary: string | null;
    description: string;
    contractType?: EmploiContractType;
    vacancyCount?: number;
    expiresAt?: string | null;
    sourceKind: string;
    sourceName: string;
    sourceUrl: string;
    applyUrl: string;
    attributionText: string;
  }>,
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

    const empName = item.employerName.trim() || 'Employeur RDC';
    const empSlug = slugifyEmploi(empName, 80);
    let employer = employerBySlug.get(empSlug);
    if (!employer) {
      employer = await createAdminEmployer(
        {
          name: empName,
          website: item.employerWebsite ?? null,
          city: item.city || 'Kinshasa',
          country: item.country || 'RD Congo',
          countryCode: 'CD',
          isVerified: item.employerVerified ?? true,
        },
        runner,
      );
      employerBySlug.set(employer.slug, employer);
    }

    await createAdminJob(
      {
        title: item.title,
        summary: item.summary ? item.summary.slice(0, 260) : null,
        description: item.description,
        status: 'APPROVED',
        contractType: item.contractType ?? guessContractType(item.title, item.description),
        workMode: 'ON_SITE',
        seniority: 'MID',
        categorySlug: guessCategorySlug(`${item.title} ${item.summary ?? ''} ${empName}`),
        employerId: employer.id,
        city: item.city || 'Kinshasa',
        country: item.country || 'RD Congo',
        countryCode: 'CD',
        vacancyCount: item.vacancyCount ?? 1,
        applyChannels: ['EXTERNAL_URL'],
        applyUrl: item.applyUrl,
        requireCv: false,
        sourceKind: item.sourceKind,
        sourceName: item.sourceName,
        sourceUrl: item.sourceUrl,
        attributionText: item.attributionText,
        attributionUrl: item.sourceUrl,
        expiresAt: item.expiresAt ?? null,
      },
      actorEmail,
      runner,
    );

    knownSourceUrls.add(item.sourceUrl);
    imported += 1;
  }

  return { imported, skipped };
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
    const entries: Parameters<typeof ingestNormalizedJobs>[0] = [];

    for (const card of cards) {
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
      const deadlineIso = parseFlexibleDate(detail?.deadlineText || card.deadlineText);
      const mission = detail?.missionText || '';
      const metaParts = [
        card.offerNumber ? `N° Offre ONEM : ${card.offerNumber}` : null,
        detail?.classification ? `Classification : ${detail.classification}` : null,
        detail?.city ? `Localisation : ${detail.city}` : null,
        detail?.deadlineText || card.deadlineText
          ? `Date limite : ${detail?.deadlineText || card.deadlineText}`
          : null,
      ].filter(Boolean);

      entries.push({
        title: card.title,
        employerName: card.employerName,
        employerWebsite: 'https://www.onem.cd',
        employerVerified: true,
        city: detail?.city || 'RD Congo',
        summary: mission ? mission.slice(0, 220) : metaParts.join(' · '),
        description: [mission, metaParts.join('\n')].filter(Boolean).join('\n\n') || card.title,
        vacancyCount: detail?.vacancyCount ?? 1,
        expiresAt: deadlineIso,
        sourceKind: 'ONEM_RDC',
        sourceName,
        sourceUrl,
        applyUrl: 'https://www.onem.cd/demandeurs-demploi/offres-demploi',
        attributionText:
          'Offre officielle relayée depuis l’Office National de l’Emploi (ONEM RDC). Connectez-vous sur onem.cd avec le N° d’offre pour postuler.',
      });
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
    attributionText: string;
  },
  actorEmail: string,
  limit = 12,
  runner?: QueryRunner,
): Promise<SourceImportResult> {
  try {
    const html = await fetchText(config.searchUrl);
    const items = parseSuccessFactorsListingHtml(html, config.baseOrigin).slice(0, limit);
    const entries: Parameters<typeof ingestNormalizedJobs>[0] = [];

    for (const item of items) {
      let description: string | null = null;
      try {
        const detHtml = await fetchText(item.url);
        description = parseSuccessFactorsDetailHtml(detHtml);
      } catch {
        description = null;
      }

      entries.push({
        title: item.title,
        employerName: config.employerName,
        employerWebsite: config.employerWebsite,
        employerVerified: true,
        city: item.city || 'RD Congo',
        summary: description ? description.slice(0, 220) : `${config.employerName} — ${item.title}`,
        description: description || item.title,
        sourceKind: config.sourceId.toUpperCase(),
        sourceName: config.sourceName,
        sourceUrl: item.url,
        applyUrl: item.url,
        attributionText: config.attributionText,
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
  const sourceName = 'MediaCongo Emplois';
  try {
    const html = await fetchText('https://www.mediacongo.net/emplois.html');
    const items = parseMediaCongoListingHtml(html).slice(0, limit);
    const entries: Parameters<typeof ingestNormalizedJobs>[0] = [];

    for (const item of items) {
      let detailText: string | null = null;
      try {
        const detHtml = await fetchText(item.url);
        detailText = parseMediaCongoDetailHtml(detHtml);
      } catch {
        detailText = null;
      }

      const fallbackSummary = `${item.employerName}${item.city ? ` (${item.city})` : ''} — Avis de recrutement publié le ${item.dateText || 'récemment'} sur MediaCongo.`;
      const description =
        detailText ||
        `${fallbackSummary}\n\nConsultez l'avis complet et les modalités de candidature sur la fiche officielle MediaCongo.`;

      entries.push({
        title: item.title,
        employerName: item.employerName,
        employerVerified: false,
        city: item.city || 'Kinshasa',
        summary: detailText ? detailText.slice(0, 220) : fallbackSummary,
        description,
        sourceKind: 'MEDIACONGO',
        sourceName,
        sourceUrl: item.url,
        applyUrl: item.url,
        attributionText:
          'Avis de recrutement relayé depuis MediaCongo Emplois (RDC). Consultez la fiche d’origine pour postuler.',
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
      error: err instanceof Error ? err.message : 'Erreur MediaCongo.',
    };
  }
}

export async function importFromOfficialSource(
  sourceId: OfficialEmploiSourceId | 'all',
  actorEmail: string,
  options: { limit?: number; runner?: QueryRunner } = {},
): Promise<{
  results: SourceImportResult[];
  totalImported: number;
  totalSkipped: number;
}> {
  const limit = Math.min(25, Math.max(1, options.limit ?? 10));
  const targets: OfficialEmploiSourceId[] =
    sourceId === 'all' ? ['onem', 'enabel', 'icrc', 'mediacongo'] : [sourceId];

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
            attributionText:
              'Offre officielle publiée sur le portail carrières d’Enabel (Agence belge de développement).',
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
            attributionText:
              'Offre officielle publiée sur le portail carrières du CICR / ICRC.',
          },
          actorEmail,
          limit,
          options.runner,
        ),
      );
    } else if (id === 'mediacongo') {
      results.push(await importMediaCongo(actorEmail, limit, options.runner));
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
  const sourceName = sourceNameInput.trim() || parsedUrl.hostname.replace(/^www\./, '');

  const xml = await fetchText(rssUrl.trim(), {
    headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
  });
  const items = parseRssFeedXml(xml).slice(0, Math.min(25, Math.max(1, limit)));

  const entries = items.map((item) => ({
    title: item.title,
    employerName: sourceName,
    employerWebsite: `${parsedUrl.protocol}//${parsedUrl.host}`,
    employerVerified: false,
    city: 'RD Congo',
    summary: item.description ? item.description.slice(0, 220) : `${sourceName} — ${item.title}`,
    description: item.description || item.title,
    sourceKind: 'RSS_FEED',
    sourceName,
    sourceUrl: item.link,
    applyUrl: item.link,
    attributionText: `Offre importée depuis le flux officiel ${sourceName}. Candidature sur la source d’origine.`,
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
