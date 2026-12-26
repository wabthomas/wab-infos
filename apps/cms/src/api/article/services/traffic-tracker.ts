import type { Knex } from 'knex';
import { createHash } from 'node:crypto';

export type TrafficSurface = 'article' | 'home' | 'category' | 'tv' | 'other';

export interface TrafficHitInput {
  path: string;
  title?: string;
  surface?: TrafficSurface;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  query?: string;
  countryCode?: string;
  userAgent?: string;
  ip?: string;
}

const SELF_HOSTS = new Set([
  'wab-infos.com',
  'www.wab-infos.com',
  'app.wab-infos.com',
  'redaction.app.wab-infos.com',
  'cms.app.wab-infos.com',
  'localhost',
  '127.0.0.1',
]);

const COUNTRY_LABELS: Record<string, string> = {
  CD: 'RD Congo',
  CG: 'Congo-Brazzaville',
  FR: 'France',
  BE: 'Belgique',
  US: 'États-Unis',
  CA: 'Canada',
  RW: 'Rwanda',
  BI: 'Burundi',
  UG: 'Ouganda',
  KE: 'Kenya',
  TZ: 'Tanzanie',
  ZA: 'Afrique du Sud',
  CI: 'Côte d’Ivoire',
  SN: 'Sénégal',
  CM: 'Cameroun',
  MA: 'Maroc',
  CH: 'Suisse',
  GB: 'Royaume-Uni',
  DE: 'Allemagne',
  AO: 'Angola',
  GA: 'Gabon',
  NG: 'Nigeria',
};

const BOT_UA_RE =
  /bot|crawler|spider|slurp|archiver|curl|wget|python-requests|go-http-client|headless|lighthouse|pagespeed|facebookexternalhit|facebot|twitterbot|whatsapp|telegrambot|slackbot|discordbot|ahrefs|semrush|mj12bot|dotbot|yandex|baiduspider|bingpreview|applebot/i;

export function isAutomatedBot(userAgent?: string): boolean {
  if (!userAgent) return false;
  return BOT_UA_RE.test(userAgent);
}

export function countryLabelFromIso(rawCode?: string): string {
  const code = (rawCode || '').trim().toUpperCase();
  if (!code || code === 'XX' || code === 'T1' || !/^[A-Z]{2}$/.test(code)) {
    return 'Non déterminé';
  }
  return COUNTRY_LABELS[code] ?? code;
}

function parseHostname(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    return url.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function classifyTrafficSource(input: {
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  query?: string;
  userAgent?: string;
}): string {
  const ua = (input.userAgent || '').toLowerCase();
  if (ua.includes('wabinfosnative')) return 'App Android (WAB)';

  const utmSource = (input.utmSource || '').trim().toLowerCase();
  const utmMedium = (input.utmMedium || '').trim().toLowerCase();
  const query = (input.query || '').toLowerCase();

  if (utmMedium === 'email' || utmSource.includes('newsletter') || utmSource === 'brevo' || utmSource === 'mail') {
    return 'Newsletter / E-mail';
  }
  if (utmSource.includes('whatsapp') || query.includes('utm_source=whatsapp')) {
    return 'WhatsApp';
  }
  if (utmSource.includes('facebook') || utmSource === 'fb' || query.includes('fbclid=')) {
    return 'Facebook';
  }
  if (utmSource === 'twitter' || utmSource === 'x' || utmSource.includes('x.com')) {
    return 'X / Twitter';
  }
  if (utmSource.includes('instagram') || query.includes('igshid=')) {
    return 'Instagram';
  }
  if (utmSource.includes('tiktok')) return 'TikTok';
  if (utmSource.includes('telegram') || utmSource === 't.me') return 'Telegram';
  if (utmSource.includes('linkedin')) return 'LinkedIn';
  if (utmSource.includes('youtube')) return 'YouTube';
  if (utmSource.includes('discover')) return 'Google Discover';
  if (utmSource.includes('google') || query.includes('gclid=')) return 'Google Search';

  const host = parseHostname(input.referrer);
  if (!host || SELF_HOSTS.has(host) || SELF_HOSTS.has(`www.${host}`)) {
    if (utmSource) return utmSource.slice(0, 48);
    return 'Direct';
  }

  if (host === 'news.google.com' || host.endsWith('.news.google.com')) return 'Google News';
  if (host.includes('google.') || host === 'gstatic.com') return 'Google Search';
  if (host.includes('facebook.com') || host === 'fb.com' || host.endsWith('.fb.com') || host.includes('messenger.com')) {
    return 'Facebook';
  }
  if (host.includes('whatsapp.com') || host === 'wa.me') return 'WhatsApp';
  if (host === 't.co' || host.includes('twitter.com') || host === 'x.com') return 'X / Twitter';
  if (host.includes('instagram.com')) return 'Instagram';
  if (host.includes('youtube.com') || host === 'youtu.be') return 'YouTube';
  if (host.includes('linkedin.com') || host === 'lnkd.in') return 'LinkedIn';
  if (host.includes('tiktok.com')) return 'TikTok';
  if (host === 't.me' || host.includes('telegram.org')) return 'Telegram';
  if (host.includes('bing.com') || host.includes('yahoo.') || host.includes('duckduckgo.com') || host.includes('yandex.')) {
    return 'Bing / Autres moteurs';
  }

  return host.slice(0, 48);
}

export function kinshasaDayKey(now = new Date()): string {
  const shifted = new Date(now.getTime() + 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildVisitorHash(day: string, ip?: string, userAgent?: string): string {
  const raw = `${day}:${(ip || 'anon').trim()}:${(userAgent || '').slice(0, 140)}`;
  return createHash('sha256').update(raw).digest('hex').slice(0, 40);
}

let schemaReadyPromise: Promise<void> | null = null;

async function ensureTrafficSchema(knex: Knex): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const hasDaily = await knex.schema.hasTable('web_traffic_daily');
      if (!hasDaily) {
        await knex.schema.createTable('web_traffic_daily', (t) => {
          t.date('day').notNullable();
          t.string('source', 64).notNullable();
          t.string('country', 64).notNullable();
          t.string('surface', 24).notNullable();
          t.integer('views').notNullable().defaultTo(0);
          t.integer('uniques').notNullable().defaultTo(0);
          t.primary(['day', 'source', 'country', 'surface']);
        });
      }
      const hasPages = await knex.schema.hasTable('web_traffic_pages_daily');
      if (!hasPages) {
        await knex.schema.createTable('web_traffic_pages_daily', (t) => {
          t.date('day').notNullable();
          t.string('path', 240).notNullable();
          t.string('title', 240).notNullable().defaultTo('');
          t.integer('views').notNullable().defaultTo(0);
          t.primary(['day', 'path']);
        });
      }
      const hasUniques = await knex.schema.hasTable('web_traffic_uniques_daily');
      if (!hasUniques) {
        await knex.schema.createTable('web_traffic_uniques_daily', (t) => {
          t.date('day').notNullable();
          t.string('visitor_hash', 64).notNullable();
          t.primary(['day', 'visitor_hash']);
        });
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export async function recordTrafficHit(
  knex: Knex,
  input: TrafficHitInput
): Promise<{ recorded: boolean; source?: string; country?: string }> {
  if (isAutomatedBot(input.userAgent)) {
    return { recorded: false };
  }

  await ensureTrafficSchema(knex);
  const day = kinshasaDayKey();
  const source = classifyTrafficSource(input);
  const country = countryLabelFromIso(input.countryCode);
  const surface: TrafficSurface = input.surface ?? 'other';
  const cleanPath = (input.path || '/').split('?')[0].slice(0, 240) || '/';
  const cleanTitle = (input.title || cleanPath).trim().slice(0, 240);
  const visitorHash = buildVisitorHash(day, input.ip, input.userAgent);

  let isNewUnique = 0;
  try {
    const inserted = await knex.raw(
      `INSERT INTO web_traffic_uniques_daily (day, visitor_hash)
       VALUES (?, ?)
       ON CONFLICT (day, visitor_hash) DO NOTHING
       RETURNING visitor_hash`,
      [day, visitorHash]
    );
    const rows = (inserted as { rows?: unknown[] })?.rows;
    if (Array.isArray(rows) && rows.length > 0) isNewUnique = 1;
  } catch {
    // Fallback cross-SGBD si SQLite en dev
    try {
      await knex('web_traffic_uniques_daily').insert({ day, visitor_hash: visitorHash });
      isNewUnique = 1;
    } catch {
      isNewUnique = 0;
    }
  }

  await knex.raw(
    `INSERT INTO web_traffic_daily (day, source, country, surface, views, uniques)
     VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT (day, source, country, surface)
     DO UPDATE SET
       views = web_traffic_daily.views + 1,
       uniques = web_traffic_daily.uniques + EXCLUDED.uniques`,
    [day, source, country, surface, isNewUnique]
  );

  await knex.raw(
    `INSERT INTO web_traffic_pages_daily (day, path, title, views)
     VALUES (?, ?, ?, 1)
     ON CONFLICT (day, path)
     DO UPDATE SET
       views = web_traffic_pages_daily.views + 1,
       title = CASE WHEN EXCLUDED.title <> '' THEN EXCLUDED.title ELSE web_traffic_pages_daily.title END`,
    [day, cleanPath, cleanTitle]
  );

  return { recorded: true, source, country };
}

export interface TrafficSummaryResult {
  hasData: boolean;
  totalViews: number;
  totalUniques: number;
  timeline: Array<{ date: string; views: number; uniques: number }>;
  sources: Array<{ name: string; views: number; uniques: number }>;
  countries: Array<{ name: string; views: number }>;
  topPages: Array<{ path: string; title: string; views: number }>;
}

export async function getTrafficSummary(knex: Knex, days: number): Promise<TrafficSummaryResult> {
  await ensureTrafficSchema(knex);
  const safeDays = days === 7 || days === 30 || days === 90 || days === 365 ? days : 30;
  const now = new Date();
  const startDate = new Date(now.getTime() - (safeDays - 1) * 86_400_000);
  const fromDay = kinshasaDayKey(startDate);

  const [dailyRows, sourceRows, countryRows, pageRows] = (await Promise.all([
    knex('web_traffic_daily')
      .where('day', '>=', fromDay)
      .groupBy('day')
      .orderBy('day', 'asc')
      .select('day')
      .sum({ views: 'views', uniques: 'uniques' }),
    knex('web_traffic_daily')
      .where('day', '>=', fromDay)
      .groupBy('source')
      .orderBy('views', 'desc')
      .limit(10)
      .select('source')
      .sum({ views: 'views', uniques: 'uniques' }),
    knex('web_traffic_daily')
      .where('day', '>=', fromDay)
      .groupBy('country')
      .orderBy('views', 'desc')
      .limit(12)
      .select('country')
      .sum({ views: 'views' }),
    knex('web_traffic_pages_daily')
      .where('day', '>=', fromDay)
      .groupBy('path')
      .orderBy('views', 'desc')
      .limit(12)
      .select('path')
      .max({ title: 'title' })
      .sum({ views: 'views' }),
  ])) as [
    Array<{ day: Date | string; views: string | number | null; uniques: string | number | null }>,
    Array<{ source: string | null; views: string | number | null; uniques: string | number | null }>,
    Array<{ country: string | null; views: string | number | null }>,
    Array<{ path: string | null; title: string | null; views: string | number | null }>,
  ];

  let totalViews = 0;
  let totalUniques = 0;

  const timeline = dailyRows.map((r) => {
    const rawDay = r.day instanceof Date ? r.day.toISOString().slice(0, 10) : String(r.day).slice(0, 10);
    const views = Number(r.views ?? 0);
    const uniques = Number(r.uniques ?? 0);
    totalViews += views;
    totalUniques += uniques;
    return { date: rawDay, views, uniques };
  });

  return {
    hasData: totalViews > 0,
    totalViews,
    totalUniques,
    timeline,
    sources: sourceRows.map((r) => ({
      name: String(r.source || 'Direct'),
      views: Number(r.views ?? 0),
      uniques: Number(r.uniques ?? 0),
    })),
    countries: countryRows.map((r) => ({
      name: String(r.country || 'Non déterminé'),
      views: Number(r.views ?? 0),
    })),
    topPages: pageRows.map((r) => ({
      path: String(r.path || '/'),
      title: String(r.title || r.path || '/'),
      views: Number(r.views ?? 0),
    })),
  };
}
