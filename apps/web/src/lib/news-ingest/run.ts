import {
  countImportedToday,
  createImportedDraft,
  findArticleBySourceUrl,
} from './strapi';
import { NEWS_SOURCES, discoverSourceItems, parseSourceArticle } from './sources';
import type { IngestRunResult, IngestSourceResult, NewsSourceConfig } from './types';

let ingestInFlight = false;

export function isNewsIngestEnabled(): boolean {
  return process.env.NEWS_INGEST_ENABLED !== 'false';
}

function dailyQuota(): number {
  const n = Number(process.env.NEWS_INGEST_DAILY_QUOTA || 48);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 48;
}

/** Plafond par passage cron (évite timeout si le cron tourne chaque minute). */
function maxPerRun(): number {
  const n = Number(process.env.NEWS_INGEST_MAX_PER_RUN || 3);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 3;
}

function maxIngestAgeHours(): number {
  const n = Number(process.env.NEWS_INGEST_MAX_AGE_HOURS || 24);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 168) : 24;
}

function isTooOld(publishedAt?: string, maxHours = maxIngestAgeHours()): boolean {
  if (!publishedAt?.trim()) return false;
  const ts = Date.parse(publishedAt.trim());
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts > maxHours * 3_600_000;
}

async function ingestOneSource(
  source: NewsSourceConfig,
  dailyCap: number,
  runCap: number
): Promise<IngestSourceResult> {
  const result: IngestSourceResult = {
    sourceId: source.id,
    discovered: 0,
    created: 0,
    skipped: 0,
    errors: [],
    underQuota: false,
  };

  if (!source.enabled) {
    result.underQuota = true;
    return result;
  }

  let alreadyToday = 0;
  try {
    alreadyToday = await countImportedToday(source.name);
  } catch (err) {
    result.errors.push(
      `countToday: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const remainingToday = Math.max(0, dailyCap - alreadyToday);
  const importBudget = Math.min(remainingToday, runCap);
  if (importBudget === 0) {
    return result;
  }

  let items = [];
  try {
    items = await discoverSourceItems(source);
    result.discovered = items.length;
  } catch (err) {
    result.errors.push(
      `discover: ${err instanceof Error ? err.message : String(err)}`
    );
    result.underQuota = true;
    return result;
  }

  const maxAgeHours = maxIngestAgeHours();
  for (const item of items) {
    if (result.created >= importBudget) break;
    if (isTooOld(item.publishedAt, maxAgeHours)) {
      result.skipped += 1;
      continue;
    }
    try {
      const exists = await findArticleBySourceUrl(item.url);
      if (exists) {
        result.skipped += 1;
        continue;
      }
      const parsed = await parseSourceArticle(source, item);
      if (isTooOld(parsed.publishedAt, maxAgeHours)) {
        result.skipped += 1;
        continue;
      }
      await createImportedDraft(parsed);
      result.created += 1;
    } catch (err) {
      result.skipped += 1;
      result.errors.push(
        `${item.url}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const totalToday = alreadyToday + result.created;
  result.underQuota = totalToday < dailyCap;
  return result;
}

export async function runNewsIngest(options?: {
  sourceIds?: string[];
  dryRun?: boolean;
}): Promise<IngestRunResult> {
  const dailyCap = dailyQuota();
  const runCap = maxPerRun();
  const selected = NEWS_SOURCES.filter((source) => {
    if (!source.enabled) return false;
    if (!options?.sourceIds?.length) return true;
    return options.sourceIds.includes(source.id);
  });

  const sources: IngestSourceResult[] = [];
  for (const source of selected) {
    if (options?.dryRun) {
      try {
        const items = await discoverSourceItems(source);
        sources.push({
          sourceId: source.id,
          discovered: items.length,
          created: 0,
          skipped: 0,
          errors: [],
          underQuota: items.length < dailyCap,
        });
      } catch (err) {
        sources.push({
          sourceId: source.id,
          discovered: 0,
          created: 0,
          skipped: 0,
          errors: [err instanceof Error ? err.message : String(err)],
          underQuota: true,
        });
      }
      continue;
    }
    sources.push(await ingestOneSource(source, dailyCap, runCap));
  }

  return {
    ok: true,
    quotaPerSource: dailyCap,
    maxPerRun: runCap,
    sources,
    createdTotal: sources.reduce((sum, s) => sum + s.created, 0),
  };
}

/**
 * Déclenché par le cron minute (publish-scheduled) — import dès parution RSS.
 * Non bloquant : ignore si un passage est déjà en cours.
 */
export function triggerNewsIngestIfIdle(): void {
  if (!isNewsIngestEnabled() || ingestInFlight) return;
  ingestInFlight = true;
  void runNewsIngest()
    .then((result) => {
      if (result.createdTotal > 0) {
        console.info('[news-ingest] cron', result.createdTotal, 'brouillon(s)', result.sources);
      }
    })
    .catch((err) => {
      console.error('[news-ingest] cron failed', err);
    })
    .finally(() => {
      ingestInFlight = false;
    });
}
