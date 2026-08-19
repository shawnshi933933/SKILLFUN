import { db } from "@workspace/db";
import {
  indexerCheckpointsTable,
  mintLeaderboardTotalsTable,
  skillMintRecordsTable,
  skillsTable,
} from "@workspace/db";
import { and, asc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { getAddresses } from "@workspace/abi";
import { getMintEventMetadata, getSkillMinterStrict } from "./chain.js";
import { logger } from "../lib/logger.js";

const CHAIN_ID = 16661;
const SKILL_NFT_ADDRESS = getAddresses(CHAIN_ID).SkillNFT.toLowerCase();
const MARKET_STATUSES = ["minted", "claimed"] as const;
const MARKET_BACKFILL_STREAM = `${CHAIN_ID}:${SKILL_NFT_ADDRESS}:market-skills-v1`;

export interface IndexedMintInput {
  tokenId:        number;
  skillId?:       string | null;
  minterAddress?: string | null;
  txHash?:        string | null;
  blockNumber?:   bigint | null;
  blockHash?:     string | null;
  logIndex?:      number | null;
  mintedAt?:      Date | null;
  marketEligible?: boolean;
}

function normalizeMinter(address: string | null | undefined): string | null {
  if (!address) return null;
  const normalized = address.toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(normalized)) return null;
  return normalized === "0x0000000000000000000000000000000000000000"
    ? null
    : normalized;
}

/**
 * Idempotently persist one chain Mint and, once Market eligibility is known,
 * claim the right to increment its wallet total exactly once.
 */
export async function upsertIndexedMint(input: IndexedMintInput): Promise<{ counted: boolean }> {
  const minterAddress = normalizeMinter(input.minterAddress);
  const now = new Date();

  return db.transaction(async (tx) => {
    await tx.insert(skillMintRecordsTable)
      .values({
        tokenId: input.tokenId,
        skillId: input.skillId ?? null,
        minterAddress,
        txHash: input.txHash ?? null,
        blockNumber: input.blockNumber ?? null,
        blockHash: input.blockHash ?? null,
        logIndex: input.logIndex ?? null,
        mintedAt: input.mintedAt ?? null,
        marketEligible: input.marketEligible ?? false,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: skillMintRecordsTable.tokenId });

    const updates: Partial<typeof skillMintRecordsTable.$inferInsert> = {
      updatedAt: now,
    };
    if (input.skillId !== undefined && input.skillId !== null) updates.skillId = input.skillId;
    if (input.minterAddress !== undefined) updates.minterAddress = minterAddress;
    if (input.txHash !== undefined && input.txHash !== null) updates.txHash = input.txHash;
    if (input.blockNumber !== undefined && input.blockNumber !== null) updates.blockNumber = input.blockNumber;
    if (input.blockHash !== undefined && input.blockHash !== null) updates.blockHash = input.blockHash;
    if (input.logIndex !== undefined && input.logIndex !== null) updates.logIndex = input.logIndex;
    if (input.mintedAt !== undefined && input.mintedAt !== null) updates.mintedAt = input.mintedAt;
    if (input.marketEligible) updates.marketEligible = true;

    await tx.update(skillMintRecordsTable)
      .set(updates)
      .where(eq(skillMintRecordsTable.tokenId, input.tokenId));

    const [claimed] = await tx.update(skillMintRecordsTable)
      .set({ countedAt: now, updatedAt: now })
      .where(and(
        eq(skillMintRecordsTable.tokenId, input.tokenId),
        eq(skillMintRecordsTable.marketEligible, true),
        isNull(skillMintRecordsTable.countedAt),
        isNotNull(skillMintRecordsTable.minterAddress),
      ))
      .returning({ walletAddress: skillMintRecordsTable.minterAddress });

    const walletAddress = normalizeMinter(claimed?.walletAddress);
    if (!walletAddress) return { counted: false };

    await tx.insert(mintLeaderboardTotalsTable)
      .values({ walletAddress, mintCount: 1, updatedAt: now })
      .onConflictDoUpdate({
        target: mintLeaderboardTotalsTable.walletAddress,
        set: {
          mintCount: sql`${mintLeaderboardTotalsTable.mintCount} + 1`,
          updatedAt: now,
        },
      });

    return { counted: true };
  });
}

async function findRelatedSkill(input: {
  tokenId: number;
  skillId?: string | null;
  rootHash?: string | null;
  skillUri?: string | null;
}) {
  if (input.skillId) {
    const [skill] = await db.select()
      .from(skillsTable)
      .where(eq(skillsTable.skillId, input.skillId))
      .limit(1);
    if (skill) return skill;
  }

  const [byToken] = await db.select()
    .from(skillsTable)
    .where(eq(skillsTable.tokenId, input.tokenId))
    .limit(1);
  if (byToken) return byToken;

  if (input.rootHash) {
    const [byRootHash] = await db.select()
      .from(skillsTable)
      .where(eq(skillsTable.rootHash, input.rootHash))
      .limit(1);
    if (byRootHash) return byRootHash;
  }

  if (input.skillUri) {
    const [bySkillUri] = await db.select()
      .from(skillsTable)
      .where(eq(skillsTable.skillUri, input.skillUri))
      .limit(1);
    if (bySkillUri) return bySkillUri;
  }

  return null;
}

function isMarketEligible(
  skill: typeof skillsTable.$inferSelect | null,
  tokenId: number,
): boolean {
  return !!skill
    && skill.tokenId === tokenId
    && MARKET_STATUSES.includes(skill.mintStatus as (typeof MARKET_STATUSES)[number]);
}

export async function indexSkillRegisteredEvent(input: {
  tokenId: number;
  txHash: string;
  blockNumber: bigint;
  blockHash: string;
  logIndex: number;
  mintedAt: Date;
  rootHash?: string | null;
  skillUri?: string | null;
}): Promise<void> {
  const [minterAddress, skill] = await Promise.all([
    getSkillMinterStrict(input.tokenId),
    findRelatedSkill(input),
  ]);

  const result = await upsertIndexedMint({
    ...input,
    skillId: skill?.skillId ?? null,
    minterAddress,
    marketEligible: isMarketEligible(skill, input.tokenId),
  });

  logger.info(
    {
      tokenId: input.tokenId,
      minterAddress,
      skillId: skill?.skillId,
      marketEligible: isMarketEligible(skill, input.tokenId),
      counted: result.counted,
    },
    "mint-index: SkillRegistered indexed",
  );
}

/**
 * Fast path after the application confirms a Mint. Any receipt/RPC failure is
 * repaired later by the block listener, so callers may safely catch failures.
 */
export async function indexConfirmedSkillMint(input: {
  skillId: string;
  tokenId: number;
  txHash?: string | null;
}): Promise<void> {
  const [minterAddress, metadata] = await Promise.all([
    getSkillMinterStrict(input.tokenId),
    input.txHash
      ? getMintEventMetadata(input.txHash, input.tokenId).catch(() => null)
      : Promise.resolve(null),
  ]);

  const result = await upsertIndexedMint({
    tokenId: input.tokenId,
    skillId: input.skillId,
    minterAddress,
    txHash: metadata?.txHash ?? null,
    blockNumber: metadata?.blockNumber ?? null,
    blockHash: metadata?.blockHash ?? null,
    logIndex: metadata?.logIndex ?? null,
    mintedAt: metadata?.mintedAt ?? null,
    marketEligible: true,
  });

  logger.info(
    { ...input, minterAddress, counted: result.counted },
    "mint-index: confirmed Skill indexed",
  );
}

export async function getIndexerCheckpoint(streamId: string): Promise<bigint | null> {
  const [checkpoint] = await db.select({ cursorValue: indexerCheckpointsTable.cursorValue })
    .from(indexerCheckpointsTable)
    .where(eq(indexerCheckpointsTable.streamId, streamId))
    .limit(1);
  return checkpoint?.cursorValue ?? null;
}

export async function saveIndexerCheckpoint(streamId: string, cursorValue: bigint): Promise<void> {
  const now = new Date();
  await db.insert(indexerCheckpointsTable)
    .values({
      streamId,
      chainId: CHAIN_ID,
      contractAddress: SKILL_NFT_ADDRESS,
      cursorValue,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: indexerCheckpointsTable.streamId,
      set: {
        cursorValue: sql`greatest(${indexerCheckpointsTable.cursorValue}, excluded.cursor_value)`,
        updatedAt: now,
      },
    });
}

/**
 * Resumable one-time reconciliation for legacy/imported tokens that may not
 * have emitted SkillRegistered on the current proxy. Subsequent confirmations
 * are indexed synchronously and do not rely on this scan.
 */
export async function reconcileExistingMarketMints(batchSize = 250): Promise<{
  processed: number;
  hasMore: boolean;
}> {
  const cursor = await getIndexerCheckpoint(MARKET_BACKFILL_STREAM) ?? -1n;
  const rows = await db.select({
    skillId: skillsTable.skillId,
    tokenId: skillsTable.tokenId,
    meta: skillsTable.meta,
    updatedAt: skillsTable.updatedAt,
  })
    .from(skillsTable)
    .where(and(
      inArray(skillsTable.mintStatus, [...MARKET_STATUSES]),
      isNotNull(skillsTable.tokenId),
      gt(skillsTable.tokenId, Number(cursor)),
    ))
    .orderBy(asc(skillsTable.tokenId))
    .limit(batchSize);

  const RPC_CONCURRENCY = 6;
  for (let index = 0; index < rows.length; index += RPC_CONCURRENCY) {
    const batch = rows.slice(index, index + RPC_CONCURRENCY);
    await Promise.all(batch.map(async (skill) => {
      const tokenId = skill.tokenId!;
      const minterAddress = await getSkillMinterStrict(tokenId);
      const meta = (skill.meta ?? {}) as Record<string, unknown>;
      const mintedAtValue = typeof meta.mintedAt === "string"
        ? new Date(meta.mintedAt)
        : skill.updatedAt;
      const mintedAt = Number.isNaN(mintedAtValue.getTime()) ? skill.updatedAt : mintedAtValue;

      await upsertIndexedMint({
        tokenId,
        skillId: skill.skillId,
        minterAddress,
        mintedAt,
        marketEligible: true,
      });
    }));
  }

  if (rows.length > 0) {
    await saveIndexerCheckpoint(MARKET_BACKFILL_STREAM, BigInt(rows.at(-1)!.tokenId!));
  }

  return { processed: rows.length, hasMore: rows.length === batchSize };
}