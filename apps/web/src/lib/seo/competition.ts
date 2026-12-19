import type {
  SeoCompetitionGap,
  SeoCompetitionSnapshot,
  SeoCompetitorSource,
  SeoHeadline,
  SeoKeywordCount,
} from '@wab-infos/shared';
import { normalizeSiteSeoSettings } from '@wab-infos/shared';
import { getArticlePath, siteConfig } from '@/config/site';
import { discoverFromRssList } from '@/lib/news-ingest/discover';
import { NEWS_SOURCES } from '@/lib/news-ingest/sources';
import type { NewsSourceConfig } from '@/lib/news-ingest/types';
import { getIndexingHealth } from '@/lib/seo/health';
import { getSiteSettings } from '@/lib/site-settings.server';
import { getArticles } from '@/lib/strapi';
import { getArticleDisplayDate } from '@/lib/utils';

const CACHE_TTL_MS = 10 * 60 * 1000;
let cachedSnapshot: { key: string; expiresAt: number; data: SeoCompetitionSnapshot } | null = null;

/** Flux additionnels dédiés à la veille concurrence (sans impacter l'ingestion d'articles). */
const COMPETITION_EXTRA_SOURCES: {
  id: string;
  name: string;
  homeUrl: string;
  rssUrls: string[];
}[] = [
  {
    id: 'politico-cd',
    name: 'Politico.cd',
    homeUrl: 'https://www.politico.cd/',
    rssUrls: ['https://www.politico.cd/feed/'],
  },
];

const COMPETITION_RSS_OVERRIDES: Record<string, string[]> = {
  '7sur7': [
    'https://news.google.com/rss/search?q=site:7sur7.cd&hl=fr&gl=CD&ceid=CD:fr',
    'https://www.7sur7.cd/rss.xml',
    'https://7sur7.cd/feed',
  ],
  'opinion-info': [
    'https://news.google.com/rss/search?q=site:opinion-info.cd&hl=fr&gl=CD&ceid=CD:fr',
    'https://www.opinion-info.cd/rss.xml',
    'https://opinion-info.cd/feed',
  ],
};

const STOP_WORDS = new Set([
  'alors', 'ainsi', 'apres', 'aucun', 'aussi', 'autre', 'autres', 'avant', 'avec', 'avoir',
  'beaucoup', 'bilan', 'cette', 'ceux', 'chez', 'cinq', 'comme', 'contre', 'dans', 'declare',
  'declarent', 'depuis', 'deux', 'devant', 'doit', 'dont', 'elle', 'elles', 'encore', 'entre',
  'etat', 'etats', 'etre', 'exclusif', 'face', 'fait', 'faits', 'faut', 'fois', 'grand', 'grande',
  'haut', 'heure', 'heures', 'hier', 'huit', 'info', 'infos', 'jour', 'jours', 'leur', 'leurs',
  'lors', 'mais', 'meme', 'memes', 'ministre', 'moins', 'mois', 'monde', 'neuf', 'nouveau',
  'nouvelle', 'nouvelles', 'nous', 'nouvel', 'parce', 'parmi', 'part', 'passe', 'pays', 'pendant',
  'personne', 'petit', 'plus', 'plusieurs', 'point', 'pour', 'premier', 'premiere', 'pres',
  'quand', 'quatre', 'quel', 'quelle', 'quelles', 'quels', 'sans', 'selon', 'sept', 'sera',
  'seront', 'situation', 'sont', 'sous', 'suite', 'sujet', 'tous', 'tout', 'toute', 'toutes',
  'trois', 'trop', 'urgent', 'vers', 'veut', 'voir', 'vous', 'votre', 'annonce', 'annoncent',
  'appelle', 'appellent', 'demande', 'demandent', 'denonce', 'denoncent', 'mise', 'place',
  'president', 'republique', 'democratique', 'congo', 'kinshasa', 'article', 'articles', 'video',
  'radiookapi', 'actualite', '7sur7', 'opinion', 'politico', 'potentiel', 'wab',
]);

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/** Supprime le suffixe « - NomMédia » ajouté par Google News RSS. */
export function cleanCompetitorHeadline(title: string): string {
  return title
    .replace(/\s+[-–|]\s+(?:7sur7\.cd|opinion-info(?:\.cd)?|actualite\.cd|radio okapi|le potentiel|politico\.cd)$/i, '')
    .trim();
}

export function extractKeywords(titles: string[], limit = 8): SeoKeywordCount[] {
  const counts = new Map<string, number>();

  for (const title of titles) {
    const cleaned = cleanCompetitorHeadline(title);
    const seenInTitle = new Set<string>();
    const words = cleaned.split(/[\s’'"«»()[\]:;,.!?/\\–—-]+/);
    for (const rawWord of words) {
      const token = normalizeToken(rawWord);
      if (token.length < 4 || /^\d+$/.test(token) || STOP_WORDS.has(token)) continue;
      if (seenInTitle.has(token)) continue;
      seenInTitle.add(token);
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term, count]) => ({ term, count }));
}

function isWithinHours(isoOrDate: string | undefined, cutoffMs: number): boolean {
  if (!isoOrDate) return true;
  const ts = Date.parse(isoOrDate);
  if (!Number.isFinite(ts)) return true;
  return ts >= cutoffMs;
}

async function fetchCompetitor(
  source: { id: string; name: string; homeUrl: string; rssUrls: string[] },
  cutoffMs: number
): Promise<SeoCompetitorSource> {
  try {
    const rssUrls = COMPETITION_RSS_OVERRIDES[source.id] ?? source.rssUrls;
    const discovered = await discoverFromRssList(rssUrls, 30, { timeoutMs: 8_000 });
    const recentItems = discovered.filter((item) => isWithinHours(item.publishedAt, cutoffMs));
    const titles = recentItems
      .map((item) => cleanCompetitorHeadline(item.title || ''))
      .filter(Boolean);

    const headlines: SeoHeadline[] = recentItems
      .filter((item) => item.title && item.url)
      .slice(0, 6)
      .map((item) => ({
        title: cleanCompetitorHeadline(item.title!),
        url: item.url,
        publishedAt: item.publishedAt,
      }));

    const latestTs = discovered
      .map((item) => (item.publishedAt ? Date.parse(item.publishedAt) : 0))
      .filter((ts) => Number.isFinite(ts) && ts > 0)
      .sort((a, b) => b - a)[0];

    return {
      id: source.id,
      name: source.name,
      homeUrl: source.homeUrl,
      reachable: discovered.length > 0,
      items: discovered.length,
      recent: recentItems.length,
      lastPublishedAt: latestTs ? new Date(latestTs).toISOString() : undefined,
      topKeywords: extractKeywords(titles, 10),
      headlines,
      ...(discovered.length === 0 ? { error: 'Flux RSS vide ou indisponible' } : {}),
    };
  } catch (err) {
    return {
      id: source.id,
      name: source.name,
      homeUrl: source.homeUrl,
      reachable: false,
      items: 0,
      recent: 0,
      topKeywords: [],
      headlines: [],
      error: err instanceof Error ? err.message : 'Erreur RSS',
    };
  }
}

export async function getCompetitionSnapshot(options?: {
  windowHours?: number;
  force?: boolean;
}): Promise<SeoCompetitionSnapshot> {
  const windowHours = Math.min(168, Math.max(6, Math.round(options?.windowHours ?? 24)));
  const cacheKey = `h:${windowHours}`;
  const now = Date.now();

  if (!options?.force && cachedSnapshot && cachedSnapshot.key === cacheKey && cachedSnapshot.expiresAt > now) {
    return cachedSnapshot.data;
  }

  const cutoffMs = now - windowHours * 60 * 60 * 1000;
  const competitorConfigs = [
    ...NEWS_SOURCES.filter((s) => s.enabled),
    ...COMPETITION_EXTRA_SOURCES,
  ];

  const [oursResult, siteSettingsResult, ...competitors] = await Promise.all([
    getArticles({ pageSize: 50, page: 1 }).catch((err) => ({
      articles: [],
      error: err instanceof Error ? err.message : 'Strapi indisponible',
    })),
    getSiteSettings().catch(() => null),
    ...competitorConfigs.map((source) => fetchCompetitor(source, cutoffMs)),
  ]);

  const ourRecent = ('articles' in oursResult ? oursResult.articles : []).filter((article) =>
    isWithinHours(getArticleDisplayDate(article), cutoffMs)
  );
  const ourTitles = ourRecent.map((article) => article.title).filter(Boolean);
  const ourKeywords = extractKeywords(ourTitles, 20);
  const ourCountByTerm = new Map(ourKeywords.map((k) => [k.term, k.count]));

  // Compter chaque terme chez tous nos titres récents (même si count=1) pour un vrai calcul de trou.
  const allOurTermCount = new Map<string, number>();
  for (const title of ourTitles) {
    const seen = new Set<string>();
    for (const rawWord of title.split(/[\s’'"«»()[\]:;,.!?/\\–—-]+/)) {
      const token = normalizeToken(rawWord);
      if (token.length < 4 || STOP_WORDS.has(token) || seen.has(token)) continue;
      seen.add(token);
      allOurTermCount.set(token, (allOurTermCount.get(token) ?? 0) + 1);
    }
  }

  const compAgg = new Map<string, { count: number; sources: Set<string> }>();
  for (const source of competitors) {
    if (!source.reachable) continue;
    for (const kw of source.topKeywords) {
      const cur = compAgg.get(kw.term) ?? { count: 0, sources: new Set<string>() };
      cur.count += kw.count;
      cur.sources.add(source.name);
      compAgg.set(kw.term, cur);
    }
  }

  const gaps: SeoCompetitionGap[] = [];
  const overlap: SeoCompetitionGap[] = [];

  for (const [term, agg] of compAgg.entries()) {
    const ourCount = allOurTermCount.get(term) ?? ourCountByTerm.get(term) ?? 0;
    const row: SeoCompetitionGap = {
      term,
      competitorCount: agg.count,
      ourCount,
      sources: [...agg.sources],
    };
    if (ourCount === 0) {
      gaps.push(row);
    } else {
      overlap.push(row);
    }
  }

  gaps.sort(
    (a, b) =>
      b.sources.length - a.sources.length ||
      b.competitorCount - a.competitorCount ||
      a.term.localeCompare(b.term)
  );
  overlap.sort(
    (a, b) => b.competitorCount + b.ourCount - (a.competitorCount + a.ourCount)
  );

  const totalCompetitorArticles = competitors.reduce((sum, item) => sum + item.recent, 0);
  const ratio =
    ourRecent.length > 0 ? Number((totalCompetitorArticles / ourRecent.length).toFixed(2)) : 0;

  const baseHealth = getIndexingHealth();
  const liveSeo = siteSettingsResult
    ? normalizeSiteSeoSettings(siteSettingsResult.chrome.seo)
    : null;

  const snapshot: SeoCompetitionSnapshot = {
    generatedAt: new Date().toISOString(),
    windowHours,
    ours: {
      recent: ourRecent.length,
      topKeywords: ourKeywords.slice(0, 10),
      headlines: ourRecent.slice(0, 6).map((article) => ({
        title: article.title,
        url: `${siteConfig.url}${getArticlePath(article)}`,
        publishedAt: getArticleDisplayDate(article),
      })),
      ...('error' in oursResult && oursResult.error ? { error: String(oursResult.error) } : {}),
    },
    competitors,
    gaps: gaps.slice(0, 12),
    overlap: overlap.slice(0, 10),
    totals: {
      ours: ourRecent.length,
      competitors: totalCompetitorArticles,
      ratio,
    },
    indexing: {
      ...baseHealth,
      ...(liveSeo?.googleNewsPublication
        ? { newsPublication: liveSeo.googleNewsPublication }
        : {}),
    },
  };

  cachedSnapshot = {
    key: cacheKey,
    expiresAt: now + CACHE_TTL_MS,
    data: snapshot,
  };

  return snapshot;
}
