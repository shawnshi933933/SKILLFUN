/**
 * GET /api/stats
 *
 * Public aggregate stats for the landing page.
 * Cached in-memory for 60 seconds — no auth required.
 */
import { Router } from "express";
import { db } from "@workspace/db";
import { skillsTable, invocationLogsTable, bundlesTable } from "@workspace/db";
import { and, count, inArray, isNotNull } from "drizzle-orm";
import { getSkillMinter } from "../services/chain.js";
import { logger } from "../lib/logger.js";

const router = Router();

interface StatsCache {
  totalSkills:      number;
  totalBundles:     number;
  totalInvocations: number;
  cachedAt:         number;
}

let cache: StatsCache | null = null;
const CACHE_TTL_MS = 60_000; // 60 s

export interface LeaderboardEntry {
  rank:      number;
  wallet:    string;
  mintCount: number;
}

interface LeaderboardResponse {
  entries:       LeaderboardEntry[];
  totalMints:    number;
  totalMinters:  number;
  unresolved:    number;
  cachedAt:      number;
}

let leaderboardCache: LeaderboardResponse | null = null;
let leaderboardRefresh: Promise<LeaderboardResponse> | null = null;

router.get("/stats", async (_req, res) => {
  if (cache && Date.now() - cache.cachedAt < CACHE_TTL_MS) {
    res.json(cache);
    return;
  }

  const [[skills], [bundles], [invocations]] = await Promise.all([
    db.select({ total: count() }).from(skillsTable)
      .where(inArray(skillsTable.mintStatus, ["minted", "claimed"])),
    db.select({ total: count() }).from(bundlesTable),
    db.select({ total: count() }).from(invocationLogsTable),
  ]);

  cache = {
    totalSkills:      skills.total,
    totalBundles:     bundles.total,
    totalInvocations: invocations.total,
    cachedAt:         Date.now(),
  };

  res.json(cache);
});

/**
 * GET /api/leaderboard
 *
 * Public Mint leaderboard. Eligibility deliberately matches the Market's
 * public Skill list: only confirmed minted/claimed rows with a token ID.
 * Attribution comes exclusively from SkillNFT.minter(tokenId), which is the
 * same on-chain value shown as "Minted by" on the Skill detail page.
 */
async function buildLeaderboard(): Promise<LeaderboardResponse> {
  const eligibleSkills = await db
    .select({ tokenId: skillsTable.tokenId })
    .from(skillsTable)
    .where(and(
      inArray(skillsTable.mintStatus, ["minted", "claimed"]),
      isNotNull(skillsTable.tokenId),
    ));

  const minterResults: PromiseSettledResult<string | null>[] = [];
  const RPC_CONCURRENCY = 6;
  for (let index = 0; index < eligibleSkills.length; index += RPC_CONCURRENCY) {
    const batch = eligibleSkills.slice(index, index + RPC_CONCURRENCY);
    minterResults.push(...await Promise.allSettled(
      batch.map(({ tokenId }) => getSkillMinter(tokenId!)),
    ));
  }

  const counts = new Map<string, number>();
  let unresolved = 0;

  for (const result of minterResults) {
    if (result.status === "rejected") {
      unresolved++;
      logger.warn({ err: result.reason }, "leaderboard: failed to resolve minter");
      continue;
    }
    const wallet = result.value?.toLowerCase();
    if (!wallet) {
      unresolved++;
      continue;
    }
    counts.set(wallet, (counts.get(wallet) ?? 0) + 1);
  }

  const ranked = Array.from(counts.entries())
    .map(([wallet, mintCount]) => ({ wallet, mintCount }))
    .sort((a, b) => b.mintCount - a.mintCount || a.wallet.localeCompare(b.wallet))
    .map((entry, index) => ({ rank: index + 1, ...entry }));

  const response = {
    entries: ranked,
    totalMints: ranked.reduce((sum, entry) => sum + entry.mintCount, 0),
    totalMinters: ranked.length,
    unresolved,
    cachedAt: Date.now(),
  };
  leaderboardCache = response;
  return response;
}

router.get("/leaderboard", async (_req, res, next) => {
  if (leaderboardCache && Date.now() - leaderboardCache.cachedAt < CACHE_TTL_MS) {
    res.json(leaderboardCache);
    return;
  }

  if (!leaderboardRefresh) {
    leaderboardRefresh = buildLeaderboard().finally(() => {
      leaderboardRefresh = null;
    });
  }

  try {
    res.json(await leaderboardRefresh);
  } catch (error) {
    next(error);
  }
});

export default router;
