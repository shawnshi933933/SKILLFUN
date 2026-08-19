/**
 * Durable on-chain event listener for SkillNFT V3.
 *
 * Existing curator/content-cache projections and the Mint leaderboard use
 * separate finalized block cursors so historical Mint backfill never replays
 * old content-version updates.
 */
import { createPublicClient, http, parseAbi } from "viem";
import { db } from "@workspace/db";
import {
  curatorAuthorizationsTable,
  skillContentCacheTable,
  skillsTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { ZEROG_MAINNET, getAddresses } from "@workspace/abi";
import { logger } from "../lib/logger.js";
import { nanoid } from "nanoid";
import {
  getIndexerCheckpoint,
  indexSkillRegisteredEvent,
  reconcileExistingMarketMints,
  saveIndexerCheckpoint,
} from "./mint-index.js";

const CHAIN_ID = 16661;
const SKILL_NFT_ADDRESS = getAddresses(CHAIN_ID).SkillNFT as `0x${string}`;
const POLL_INTERVAL_MS = 30_000;
const BLOCK_CHUNK = 2_000n;
const CONFIRMATION_BLOCKS = BigInt(process.env.EVENT_CONFIRMATION_BLOCKS ?? "12");
// Safely predates the first known SkillRegistered event on this V3 proxy.
const DEFAULT_START_BLOCK = BigInt(process.env.SKILL_NFT_START_BLOCK ?? "41300000");
const PROJECTION_STREAM_ID = `${CHAIN_ID}:${SKILL_NFT_ADDRESS.toLowerCase()}:projections-v1`;
const MINT_STREAM_ID = `${CHAIN_ID}:${SKILL_NFT_ADDRESS.toLowerCase()}:mints-v1`;

const client = createPublicClient({
  chain: ZEROG_MAINNET,
  transport: http(process.env.ZEROG_RPC_URL ?? "https://evmrpc.0g.ai"),
});

const EVENTS_ABI = parseAbi([
  "event Authorization(address indexed _from, address indexed _to, uint256 indexed _tokenId)",
  "event AuthorizationsPurged(uint256 indexed tokenId)",
  "event DataHashUpdated(uint256 indexed tokenId, bytes32 oldHash, bytes32 newHash)",
  "event SkillRegistered(uint256 indexed tokenId, string repoUrl, string skillURI, bytes32 rootHash)",
]);

const AUTH_EVENT = EVENTS_ABI[0];
const AUTH_PURGED_EVENT = EVENTS_ABI[1];
const DATA_UPDATED_EVENT = EVENTS_ABI[2];
const SKILL_REGISTERED_EVENT = EVENTS_ABI[3];

let lastProjectionBlock: bigint | null = null;
let lastMintBlock: bigint | null = null;
let running = false;
let projectionPolling = false;
let mintPolling = false;
let reconciling = false;
let interval: ReturnType<typeof setInterval> | null = null;

async function processRange(
  fromBlock: bigint,
  toBlock: bigint,
  options: { projections: boolean; mints: boolean },
): Promise<void> {
  const [authLogs, purgedLogs, dataLogs, mintLogs] = await Promise.all([
    options.projections
      ? client.getLogs({ address: SKILL_NFT_ADDRESS, event: AUTH_EVENT, fromBlock, toBlock })
      : Promise.resolve([]),
    options.projections
      ? client.getLogs({ address: SKILL_NFT_ADDRESS, event: AUTH_PURGED_EVENT, fromBlock, toBlock })
      : Promise.resolve([]),
    options.projections
      ? client.getLogs({ address: SKILL_NFT_ADDRESS, event: DATA_UPDATED_EVENT, fromBlock, toBlock })
      : Promise.resolve([]),
    options.mints
      ? client.getLogs({ address: SKILL_NFT_ADDRESS, event: SKILL_REGISTERED_EVENT, fromBlock, toBlock })
      : Promise.resolve([]),
  ]);

  for (const log of authLogs) {
    const curatorWallet = log.args._to?.toLowerCase();
    const tokenIdBig = log.args._tokenId;
    if (!curatorWallet || tokenIdBig == null) continue;
    const tokenId = Number(tokenIdBig);
    const authEpoch = 0;

    await db.insert(curatorAuthorizationsTable)
      .values({
        id: `ca_${nanoid(20)}`,
        tokenId,
        curatorWallet,
        authEpoch,
        revokedAt: null,
      })
      .onConflictDoUpdate({
        target: [curatorAuthorizationsTable.tokenId, curatorAuthorizationsTable.curatorWallet],
        set: { authEpoch, revokedAt: null, authorizedAt: new Date() },
      });
    logger.info({ tokenId, curatorWallet, authEpoch }, "event-listener: Authorization upserted");
  }

  for (const log of purgedLogs) {
    const tokenIdBig = log.args.tokenId;
    if (tokenIdBig == null) continue;
    const tokenId = Number(tokenIdBig);

    await db.update(curatorAuthorizationsTable)
      .set({ revokedAt: new Date() })
      .where(eq(curatorAuthorizationsTable.tokenId, tokenId));
    await db.delete(skillContentCacheTable)
      .where(eq(skillContentCacheTable.tokenId, tokenId));
    logger.info({ tokenId }, "event-listener: AuthorizationsPurged — cache cleared, auths revoked");
  }

  for (const log of dataLogs) {
    const tokenIdBig = log.args.tokenId;
    const newHash = log.args.newHash;
    if (tokenIdBig == null) continue;
    const tokenId = Number(tokenIdBig);

    await db.delete(skillContentCacheTable)
      .where(eq(skillContentCacheTable.tokenId, tokenId));

    let mintStatus: string | null = null;
    if (newHash) {
      const [existing] = await db
        .select({
          contentVersion: skillsTable.contentVersion,
          mintStatus: skillsTable.mintStatus,
        })
        .from(skillsTable)
        .where(eq(skillsTable.tokenId, tokenId))
        .limit(1);

      if (existing) {
        mintStatus = existing.mintStatus;
        await db.update(skillsTable)
          .set({
            rootHash: newHash,
            contentVersion: existing.contentVersion + 1,
            updatedAt: new Date(),
          })
          .where(eq(skillsTable.tokenId, tokenId));
      }
    }

    let curatorsMarked = 0;
    if (mintStatus !== "minted") {
      const { rowCount } = await db
        .update(curatorAuthorizationsTable)
        .set({ authEpoch: -1 })
        .where(eq(curatorAuthorizationsTable.tokenId, tokenId));
      curatorsMarked = rowCount ?? 0;
    }

    logger.info(
      {
        tokenId,
        newHash,
        mintStatus,
        curatorsMarked,
        skippedReason: mintStatus === "minted"
          ? "unclaimed — prepare-sync handles re-auth"
          : undefined,
      },
      "event-listener: DataHashUpdated — cache cleared",
    );
  }

  const blockTimestamps = new Map<bigint, Date>();
  for (const log of mintLogs) {
    const tokenIdBig = log.args.tokenId;
    if (tokenIdBig == null) continue;

    let mintedAt = blockTimestamps.get(log.blockNumber);
    if (!mintedAt) {
      const block = await client.getBlock({ blockNumber: log.blockNumber });
      mintedAt = new Date(Number(block.timestamp) * 1_000);
      blockTimestamps.set(log.blockNumber, mintedAt);
    }

    await indexSkillRegisteredEvent({
      tokenId: Number(tokenIdBig),
      txHash: log.transactionHash,
      blockNumber: log.blockNumber,
      blockHash: log.blockHash,
      logIndex: log.logIndex,
      mintedAt,
      rootHash: log.args.rootHash,
      skillUri: log.args.skillURI,
    });
  }

  const total = authLogs.length + purgedLogs.length + dataLogs.length + mintLogs.length;
  if (total > 0) {
    logger.info(
      {
        fromBlock: fromBlock.toString(),
        toBlock: toBlock.toString(),
        auth: authLogs.length,
        purged: purgedLogs.length,
        data: dataLogs.length,
        mints: mintLogs.length,
      },
      "event-listener: processed",
    );
  }
}

async function pollProjectionEvents(): Promise<void> {
  if (!running || projectionPolling) return;
  projectionPolling = true;
  try {
    const currentBlock = await client.getBlockNumber();
    const safeBlock = currentBlock > CONFIRMATION_BLOCKS
      ? currentBlock - CONFIRMATION_BLOCKS
      : 0n;

    if (lastProjectionBlock === null) {
      lastProjectionBlock = await getIndexerCheckpoint(PROJECTION_STREAM_ID)
        ?? (safeBlock > 1_000n ? safeBlock - 1_000n : 0n);
      logger.info(
        {
          stream: "projections",
          fromBlock: (lastProjectionBlock + 1n).toString(),
          safeBlock: safeBlock.toString(),
          confirmationBlocks: CONFIRMATION_BLOCKS.toString(),
        },
        "event-listener: durable cursor initialized",
      );
    }
    if (safeBlock <= lastProjectionBlock) return;

    let from = lastProjectionBlock + 1n;
    while (running && from <= safeBlock) {
      const to = from + BLOCK_CHUNK - 1n < safeBlock
        ? from + BLOCK_CHUNK - 1n
        : safeBlock;
      await processRange(from, to, { projections: true, mints: false });
      await saveIndexerCheckpoint(PROJECTION_STREAM_ID, to);
      lastProjectionBlock = to;
      from = to + 1n;
    }
  } catch (err) {
    logger.warn({ err }, "event-listener: projection poll error");
  } finally {
    projectionPolling = false;
  }
}

async function pollMintEvents(): Promise<void> {
  if (!running || mintPolling) return;
  mintPolling = true;
  try {
    const currentBlock = await client.getBlockNumber();
    const safeBlock = currentBlock > CONFIRMATION_BLOCKS
      ? currentBlock - CONFIRMATION_BLOCKS
      : 0n;

    if (lastMintBlock === null) {
      lastMintBlock = await getIndexerCheckpoint(MINT_STREAM_ID)
        ?? (DEFAULT_START_BLOCK - 1n);
      logger.info(
        {
          stream: "mints",
          fromBlock: (lastMintBlock + 1n).toString(),
          safeBlock: safeBlock.toString(),
          confirmationBlocks: CONFIRMATION_BLOCKS.toString(),
        },
        "event-listener: durable cursor initialized",
      );
    }
    if (safeBlock <= lastMintBlock) return;

    let from = lastMintBlock + 1n;
    while (running && from <= safeBlock) {
      const to = from + BLOCK_CHUNK - 1n < safeBlock
        ? from + BLOCK_CHUNK - 1n
        : safeBlock;
      await processRange(from, to, { projections: false, mints: true });
      await saveIndexerCheckpoint(MINT_STREAM_ID, to);
      lastMintBlock = to;
      from = to + 1n;
    }
  } catch (err) {
    logger.warn({ err }, "event-listener: Mint poll error");
  } finally {
    mintPolling = false;
  }
}

async function reconcileMarketMints(): Promise<void> {
  if (!running || reconciling) return;
  reconciling = true;
  try {
    while (running) {
      const result = await reconcileExistingMarketMints();
      if (result.processed > 0) {
        logger.info(
          { processed: result.processed },
          "mint-index: Market reconciliation batch completed",
        );
      }
      if (!result.hasMore) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } catch (err) {
    logger.warn({ err }, "mint-index: Market reconciliation failed");
  } finally {
    reconciling = false;
  }
}

export function startEventListener(): void {
  if (running) return;
  running = true;
  logger.info(
    { address: SKILL_NFT_ADDRESS, interval: POLL_INTERVAL_MS },
    "event-listener: starting",
  );

  void pollProjectionEvents();
  void pollMintEvents();
  void reconcileMarketMints();
  interval = setInterval(() => {
    void pollProjectionEvents();
    void pollMintEvents();
    void reconcileMarketMints();
  }, POLL_INTERVAL_MS);
  interval.unref();
}

export function stopEventListener(): void {
  running = false;
  if (interval) {
    clearInterval(interval);
    interval = null;
  }
  logger.info("event-listener: stopped");
}