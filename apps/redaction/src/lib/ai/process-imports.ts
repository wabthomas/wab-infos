import { getRedactionAiConfig } from '@/lib/ai/config';
import { reformulateImportedArticle, type ReformulateResult } from '@/lib/ai/reformulate-import';
import { listDraftsForAi, purgeStaleDraftsForAi } from '@/lib/ai/strapi-ai';
import { loadAiRuntime } from '@/lib/ai/stored-settings';

export interface ProcessImportsResult {
  ok: boolean;
  skipped?: string;
  breakingQueueEmpty?: boolean;
  purgedDrafts?: number;
  processed: ReformulateResult[];
  errors: Array<{ documentId: string; error: string }>;
}

let running = false;

export async function processImportedDraftsWithAi(
  limit?: number,
  options?: { breakingOnly?: boolean; autoDetectBreaking?: boolean; purgeOnly?: boolean }
): Promise<ProcessImportsResult> {
  if (running) {
    return { ok: true, skipped: 'busy', processed: [], errors: [] };
  }

  if (options?.purgeOnly) {
    running = true;
    try {
      const purge = await purgeStaleDraftsForAi({ limit: limit ?? 50 });
      return {
        ok: true,
        purgedDrafts: purge.deleted,
        processed: [],
        errors: purge.errors,
      };
    } finally {
      running = false;
    }
  }

  const config = await getRedactionAiConfig();
  if (!config.enabled) {
    return { ok: true, skipped: 'disabled', processed: [], errors: [] };
  }
  const runtime = await loadAiRuntime();
  if (runtime.chain.length === 0) {
    return { ok: true, skipped: 'no_provider', processed: [], errors: [] };
  }

  running = true;
  try {
    const errors: Array<{ documentId: string; error: string }> = [];
    const purge = await purgeStaleDraftsForAi({ limit: 25 }).catch((error) => ({
      deleted: 0,
      documentIds: [] as string[],
      errors: [
        {
          documentId: 'purge',
          error: error instanceof Error ? error.message : 'erreur purge',
        },
      ],
    }));
    errors.push(...purge.errors);

    const max = Math.min(Math.max(limit ?? config.maxPerRun, 1), 10);
    let drafts = await listDraftsForAi(max, { breakingOnly: options?.breakingOnly });
    let breakingQueueEmpty = false;

    if (options?.breakingOnly && drafts.length === 0) {
      if (options.autoDetectBreaking) {
        drafts = await listDraftsForAi(1, { breakingOnly: false });
      }
      if (drafts.length === 0) {
        breakingQueueEmpty = true;
      }
    }

    const processed: ReformulateResult[] = [];

    for (const draft of drafts) {
      try {
        const result = await reformulateImportedArticle(draft.documentId, {
          treatAsBreaking: Boolean(draft.isBreaking || options?.breakingOnly),
        });
        processed.push(result);
      } catch (error) {
        errors.push({
          documentId: draft.documentId,
          error: error instanceof Error ? error.message : 'erreur',
        });
      }
    }

    return {
      ok: true,
      ...(breakingQueueEmpty ? { breakingQueueEmpty: true } : {}),
      purgedDrafts: purge.deleted,
      processed,
      errors,
    };
  } finally {
    running = false;
  }
}

export function triggerAiImportProcessingIfIdle(): void {
  if (running) return;
  void (async () => {
    const config = await getRedactionAiConfig();
    if (!config.enabled) return;
    await processImportedDraftsWithAi();
  })().catch((error) => {
    console.error('[ai-imports]', error instanceof Error ? error.message : error);
  });
}
