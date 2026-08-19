import { db, skillsTable } from "@workspace/db";
import { logger } from "../lib/logger.js";

const MAX_VOCABULARY_TAGS = 60;
const DEFAULT_REFRESH_INTERVAL_MS = 10 * 60 * 1_000;

const configuredRefreshInterval = Number(process.env.TAG_VOCABULARY_REFRESH_MS);
const REFRESH_INTERVAL_MS =
  Number.isFinite(configuredRefreshInterval) && configuredRefreshInterval > 0
    ? configuredRefreshInterval
    : DEFAULT_REFRESH_INTERVAL_MS;

interface VocabularySnapshot {
  tags: string[];
  generation: number;
  refreshedAt: Date;
}

export class TagVocabularyUnavailableError extends Error {
  constructor() {
    super("Marketplace tag vocabulary is not ready");
    this.name = "TagVocabularyUnavailableError";
  }
}

let snapshot: VocabularySnapshot | null = null;
let generation = 0;
let refreshPromise: Promise<string[]> | null = null;
let refreshTimer: ReturnType<typeof setInterval> | null = null;

function collectVocabularyTags(rows: Array<{ meta: Record<string, unknown> | null }>): string[] {
  const usage = new Map<string, number>();

  for (const { meta } of rows) {
    const tags = meta?.tags;
    if (!Array.isArray(tags)) continue;

    for (const tag of tags) {
      const normalized = String(tag).toLowerCase().trim();
      if (normalized) usage.set(normalized, (usage.get(normalized) ?? 0) + 1);
    }
  }

  return [...usage.entries()]
    .sort(([leftTag, leftCount], [rightTag, rightCount]) =>
      rightCount - leftCount || leftTag.localeCompare(rightTag)
    )
    .slice(0, MAX_VOCABULARY_TAGS)
    .map(([tag]) => tag);
}

/**
 * Rebuild the derived vocabulary from the authoritative Skill metadata.
 * A generation check prevents an in-flight refresh from publishing a snapshot
 * that became stale while a tag write was being committed.
 */
export async function refreshMarketplaceTagVocabulary(reason: string): Promise<string[]> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    for (;;) {
      const refreshGeneration = generation;
      const rows = await db.select({ meta: skillsTable.meta }).from(skillsTable);
      const tags = collectVocabularyTags(rows);

      if (refreshGeneration !== generation) continue;

      snapshot = {
        tags,
        generation: refreshGeneration,
        refreshedAt: new Date(),
      };
      logger.info(
        { reason, tagCount: tags.length, refreshGeneration },
        "tag vocabulary refreshed"
      );
      return tags;
    }
  })();

  try {
    return await refreshPromise;
  } catch (err) {
    // Do not serve an earlier snapshot after a failed refresh: callers receive
    // a visible "not ready" error instead of silently getting stale tags.
    snapshot = null;
    logger.error({ err, reason }, "tag vocabulary refresh failed");
    throw err;
  } finally {
    refreshPromise = null;
  }
}

/** Returns the prepared snapshot without reading the database on an AI request. */
export function getMarketplaceTagVocabulary(): string[] {
  if (!snapshot || snapshot.generation !== generation) {
    throw new TagVocabularyUnavailableError();
  }
  return [...snapshot.tags];
}

/**
 * Call only after a committed change to Skill metadata that may affect tags.
 * The source of truth remains skills.meta.tags; this cache is never edited directly.
 */
export async function syncMarketplaceTagVocabulary(reason: string): Promise<void> {
  generation++;
  snapshot = null;

  try {
    await refreshMarketplaceTagVocabulary(reason);
  } catch {
    // The refresh function emits the detailed error. Keeping the cache empty
    // makes a subsequent AI request fail explicitly instead of using stale data.
  }
}

/** Start the background refresh after the initial warm-up attempt has completed. */
export function startTagVocabularyRefresh(): void {
  if (refreshTimer) return;

  refreshTimer = setInterval(() => {
    void refreshMarketplaceTagVocabulary("scheduled refresh").catch(() => undefined);
  }, REFRESH_INTERVAL_MS);
}