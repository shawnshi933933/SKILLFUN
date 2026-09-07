import { Router } from "express";
import { db } from "@workspace/db";
import {
  bundlesTable,
  invocationLogsTable,
  mintLeaderboardTotalsTable,
  skillMintRecordsTable,
  skillsTable,
} from "@workspace/db";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

const router = Router();

const LEADERBOARD_TTL_MS = 60_000;
const DEFAULT_LEADERBOARD_LIMIT = 100;
const MAX_LEADERBOARD_LIMIT = 500;
const MAX_CACHED_LEADERBOARD_PAGES = 200;

interface StatsCache {
  totalSkills: number;
  totalBundles: number;
  totalInvocations: number;
  cachedAt: number;
}

export interface LeaderboardEntry {
  rank: number;
  wallet: string;
  mintCount: number;
}

interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  totalMints: number;
  totalMinters: number;
  unresolved: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  cachedAt: number;
}

let statsCache: StatsCache | null = null;
let marketTagsCache: {
  skillTags: { tag: string; count: number }[];
  bundleTags: { tag: string; count: number }[];
  expiresAt: number;
} | null = null;
const leaderboardCache = new Map<string, {
  payload: LeaderboardResponse;
  expiresAt: number;
}>();
const leaderboardInFlight = new Map<string, Promise<LeaderboardResponse>>();

router.get("/stats", async (_req, res) => {
  if (statsCache && Date.now() - statsCache.cachedAt < LEADERBOARD_TTL_MS) {
    res.json(statsCache);
    return;
  }

  const [[skills], [bundles], [invocations]] = await Promise.all([
    db.select({ total: count() }).from(skillsTable)
      .where(and(
        inArray(skillsTable.mintStatus, ["minted", "claimed"]),
        isNotNull(skillsTable.tokenId),
      )),
    db.select({ total: count() }).from(bundlesTable),
    db.select({ total: count() }).from(invocationLogsTable),
  ]);

  statsCache = {
    totalSkills: skills.total,
    totalBundles: bundles.total,
    totalInvocations: invocations.total,
    cachedAt: Date.now(),
  };
  res.json(statsCache);
});

router.get("/market/tags", async (_req, res) => {
  if (marketTagsCache && marketTagsCache.expiresAt > Date.now()) {
    res.json(marketTagsCache);
    return;
  }
  const publicSkill = and(
    inArray(skillsTable.mintStatus, ["minted", "claimed"]),
    isNotNull(skillsTable.tokenId),
  );
  const normalizedSkillTag = sql<string>`lower(skill_tag.value)`;
  const normalizedBundleTag = sql<string>`lower(bundle_tag.value)`;
  const [skillTags, bundleTags] = await Promise.all([
    db.select({
      tag: normalizedSkillTag,
      count: sql<number>`count(*)::int`,
    })
      .from(skillsTable)
      .innerJoin(
        sql`LATERAL jsonb_array_elements_text(coalesce(${skillsTable.meta}->'tags', '[]'::jsonb)) AS skill_tag(value)`,
        sql`true`,
      )
      .where(publicSkill)
      .groupBy(normalizedSkillTag)
      .orderBy(desc(sql`count(*)`), asc(normalizedSkillTag)),
    db.select({
      tag: normalizedBundleTag,
      count: sql<number>`count(*)::int`,
    })
      .from(bundlesTable)
      .innerJoin(
        sql`LATERAL jsonb_array_elements_text(coalesce(${bundlesTable.meta}->'tags', '[]'::jsonb)) AS bundle_tag(value)`,
        sql`true`,
      )
      .groupBy(normalizedBundleTag)
      .orderBy(desc(sql`count(*)`), asc(normalizedBundleTag)),
  ]);
  marketTagsCache = { skillTags, bundleTags, expiresAt: Date.now() + LEADERBOARD_TTL_MS };
  res.json(marketTagsCache);
});

function parsePageParam(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(parsed, max);
}

async function buildLeaderboard(limit: number, offset: number): Promise<LeaderboardResponse> {
  const [[summary], entries, [unresolved]] = await Promise.all([
    db
      .select({
        totalMints: sql<number>`coalesce(sum(${mintLeaderboardTotalsTable.mintCount}), 0)::int`,
        totalMinters: sql<number>`count(*)::int`,
      })
      .from(mintLeaderboardTotalsTable),
    db
      .select({
        walletAddress: mintLeaderboardTotalsTable.walletAddress,
        mintCount: mintLeaderboardTotalsTable.mintCount,
      })
      .from(mintLeaderboardTotalsTable)
      .orderBy(
        desc(mintLeaderboardTotalsTable.mintCount),
        asc(mintLeaderboardTotalsTable.walletAddress),
      )
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(skillMintRecordsTable)
      .where(and(
        eq(skillMintRecordsTable.marketEligible, true),
        isNull(skillMintRecordsTable.countedAt),
      )),
  ]);

  const rankedEntries = entries.map((row, index) => ({
    rank: offset + index + 1,
    wallet: row.walletAddress,
    mintCount: row.mintCount,
  }));

  return {
    entries: rankedEntries,
    totalMints: summary?.totalMints ?? 0,
    totalMinters: summary?.totalMinters ?? 0,
    unresolved: unresolved?.count ?? 0,
    limit,
    offset,
    hasMore: offset + rankedEntries.length < (summary?.totalMinters ?? 0),
    cachedAt: Date.now(),
  };
}

async function getLeaderboard(limit: number, offset: number): Promise<LeaderboardResponse> {
  const now = Date.now();
  const cacheKey = `${limit}:${offset}`;
  const cached = leaderboardCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.payload;
  }
  const existingRequest = leaderboardInFlight.get(cacheKey);
  if (existingRequest) return existingRequest;

  const request = buildLeaderboard(limit, offset)
    .then((payload) => {
      if (leaderboardCache.size >= MAX_CACHED_LEADERBOARD_PAGES) {
        const oldestKey = leaderboardCache.keys().next().value;
        if (oldestKey) leaderboardCache.delete(oldestKey);
      }
      leaderboardCache.set(cacheKey, {
        payload,
        expiresAt: Date.now() + LEADERBOARD_TTL_MS,
      });
      return payload;
    })
    .finally(() => {
      leaderboardInFlight.delete(cacheKey);
    });

  leaderboardInFlight.set(cacheKey, request);
  return request;
}

router.get("/leaderboard", async (req, res) => {
  try {
    const limit = parsePageParam(
      req.query.limit,
      DEFAULT_LEADERBOARD_LIMIT,
      1,
      MAX_LEADERBOARD_LIMIT,
    );
    const offset = parsePageParam(req.query.offset, 0, 0, 1_000_000);
    res.json(await getLeaderboard(limit, offset));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load leaderboard";
    res.status(500).json({ message });
  }
});

export default router;