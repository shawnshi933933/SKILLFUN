import { Router, type NextFunction, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { pendingClaimsTable, skillsTable, bundlesTable } from "@workspace/db";
import { eq, and, count } from "drizzle-orm";
import { getAddresses, SkillFunOracle_ABI, SkillNFTV3_ABI } from "@workspace/abi";
import { apiError, ErrorCode } from "../lib/errors.js";
import { authMiddleware } from "../middleware/auth.js";
import { getOnChainOwner, mintSkillOnChain } from "../services/chain.js";
import { uploadSkillManifest } from "../services/storage.js";
import { invalidatePrefix, cacheKey } from "../services/cache.js";
import { logger } from "../lib/logger.js";
import { isAdminWallet, isGovernanceAdminWallet } from "../lib/admin-auth.js";
import { indexConfirmedSkillMint } from "../services/mint-index.js";
import { syncMarketplaceTagVocabulary } from "../services/tag-vocabulary.js";
import {
  getPublicClient,
  getStorageUploaderStatus,
  isAdminSignerConfigured,
} from "../services/wallet.js";
import {
  AiModelUnavailableError,
  getAiRuntimeStatus,
  refreshAiRuntimeSelection,
} from "../services/ai.js";
import {
  createRankedMintRun, dryRunRankedMint, executeRankedMint, pauseRankedMint,
  failRankedMintRun, getRankedMintDetail, getRankedMintOverview, rankedMintReport,
  RankedMintActionConflictError, reconcileRankedMintRun, recoverRankedMintDryRun, retryRankedMintCandidate, retryRankedMintRun,
  setRankedMintCandidateFutureExclusion,
} from "../services/ranked-mint.js";

const router = Router();
const CHAIN_ID = 16661;
const addresses = getAddresses(CHAIN_ID);
const RANKED_MINT_SESSION_MS = 8 * 60 * 60 * 1000;

async function recordRankedWorkerFailure(runId: string, error: unknown, operation: string): Promise<void> {
  if (error instanceof RankedMintActionConflictError) {
    logger.warn({ err: error, runId }, `ranked ${operation} ignored because the run state changed`);
    return;
  }
  logger.error({ err: error, runId }, `ranked ${operation} failed`);
  await failRankedMintRun(runId, error)
    .catch(recordError => logger.error({ err: recordError, runId }, `failed to persist ranked ${operation} error`));
}

async function waitForRankedRunTransition(runId: string, previousStatus: string) {
  const deadline = Date.now() + 1_500;
  let detail = await getRankedMintDetail(runId);
  while (detail.status === previousStatus && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
    detail = await getRankedMintDetail(runId);
  }
  return detail;
}

function rankedMintSessionMiddleware(
  req: Request & { walletAddress?: string },
  res: Response,
  next: NextFunction,
): void {
  const wallet = req.session.rankedMintAdminWallet;
  const expiresAt = req.session.rankedMintAdminExpiresAt ?? 0;
  if (!wallet || expiresAt <= Date.now()) {
    req.session.rankedMintAdminWallet = undefined;
    req.session.rankedMintAdminExpiresAt = undefined;
    apiError(res, ErrorCode.UNAUTHORIZED, "Ranked Mint admin session expired");
    return;
  }
  req.walletAddress = wallet;
  next();
}

// Ranked imports are intentionally isolated here: requests only enqueue durable
// work; each worker operation re-reads its persisted state before every item.
router.get("/admin/ranked-mint/session", async (req, res) => {
  const wallet = req.session.rankedMintAdminWallet;
  const expiresAt = req.session.rankedMintAdminExpiresAt ?? 0;
  const authorized = Boolean(wallet && expiresAt > Date.now() && await isAdminWallet(wallet));
  res.json({ authorized, walletAddress: authorized ? wallet : null, expiresAt: authorized ? new Date(expiresAt).toISOString() : null });
});
router.post("/admin/ranked-mint/session", authMiddleware("admin:ranked-mint-session"), async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  const expiresAt = Date.now() + RANKED_MINT_SESSION_MS;
  req.session.rankedMintAdminWallet = req.walletAddress!;
  req.session.rankedMintAdminExpiresAt = expiresAt;
  await new Promise<void>((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
  res.json({ authorized: true, walletAddress: req.walletAddress, expiresAt: new Date(expiresAt).toISOString() });
});
router.get("/admin/ranked-mint/overview", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Admin access required");
  res.json(await getRankedMintOverview());
});
router.get("/admin/ranked-mint/runs/:id", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Admin access required");
  try { res.json({ run: await getRankedMintDetail(req.params.id as string) }); } catch (e) { apiError(res, ErrorCode.NOT_FOUND, (e as Error).message); }
});
router.post("/admin/ranked-mint/runs", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  try {
    const body = req.body as { limit: number; budgetW0G?: string };
    const created = await createRankedMintRun({ limit: body.limit, budgetWei: body.budgetW0G, createdBy: req.walletAddress! });
    res.status(201).json({ run: await getRankedMintDetail(created.id) });
  }
  catch (e) { apiError(res, ErrorCode.INVALID_INPUT, (e as Error).message); }
});
router.post("/admin/ranked-mint/runs/:id/dry-run", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  const runId = req.params.id as string;
  void dryRunRankedMint(runId).catch(err => recordRankedWorkerFailure(runId, err, "dry run"));
  res.status(202).json({ run: await getRankedMintDetail(runId) });
});
router.post("/admin/ranked-mint/runs/:id/dry-run/recover", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  try {
    res.status(202).json({ run: await recoverRankedMintDryRun(req.params.id as string) });
  } catch (e) {
    apiError(res, e instanceof RankedMintActionConflictError ? ErrorCode.CONFLICT : ErrorCode.RPC_ERROR, (e as Error).message);
  }
});
router.post("/admin/ranked-mint/runs/:id/start-sample", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  const runId = req.params.id as string;
  const sampleSize = Math.max(1, Math.min(Number((req.body as any)?.sampleSize ?? 1), 10));
  void executeRankedMint(runId, "sample", sampleSize)
    .catch(err => recordRankedWorkerFailure(runId, err, "sample"));
  res.status(202).json({ run: await waitForRankedRunTransition(runId, "ready") });
});
router.post("/admin/ranked-mint/runs/:id/start", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  const runId = req.params.id as string;
  const run = await getRankedMintDetail(runId);
  void executeRankedMint(runId, "auto", run.limit)
    .catch(err => recordRankedWorkerFailure(runId, err, "automatic run"));
  res.status(202).json({ run: await waitForRankedRunTransition(runId, "ready") });
});
router.post("/admin/ranked-mint/runs/:id/continue", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  const runId = req.params.id as string;
  const batchSize = Number((req.body as any)?.batchSize ?? 10);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    return void apiError(res, ErrorCode.INVALID_INPUT, "batchSize must be an integer from 1 through 100");
  }
  void executeRankedMint(runId, "continue", batchSize)
    .catch(err => recordRankedWorkerFailure(runId, err, "continuation"));
  res.status(202).json({ run: await waitForRankedRunTransition(runId, "paused") });
});
router.post("/admin/ranked-mint/runs/:id/reconcile", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  try {
    res.json({ run: await reconcileRankedMintRun(req.params.id as string) });
  } catch (e) {
    apiError(res, e instanceof RankedMintActionConflictError ? ErrorCode.CONFLICT : ErrorCode.RPC_ERROR, (e as Error).message);
  }
});
router.post("/admin/ranked-mint/runs/:id/pause", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  const runId = req.params.id as string;
  await pauseRankedMint(runId); res.json({ run: await getRankedMintDetail(runId) });
});
router.post("/admin/ranked-mint/runs/:id/candidates/:candidateId/retry", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  try { res.status(202).json({ run: await retryRankedMintCandidate(req.params.id as string, req.params.candidateId as string) }); } catch (e) { apiError(res, ErrorCode.CONFLICT, (e as Error).message); }
});
router.patch("/admin/ranked-mint/runs/:id/candidates/:candidateId/future-exclusion", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  try {
    const excluded = (req.body as { excluded?: unknown }).excluded;
    if (typeof excluded !== "boolean") return void apiError(res, ErrorCode.INVALID_INPUT, "excluded must be a boolean");
    res.json({ run: await setRankedMintCandidateFutureExclusion({
      runId: req.params.id as string,
      candidateId: req.params.candidateId as string,
      excluded,
      excludedBy: req.walletAddress!,
    }) });
  } catch (e) {
    apiError(res, ErrorCode.CONFLICT, (e as Error).message);
  }
});
router.post("/admin/ranked-mint/runs/:id/retry", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isGovernanceAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
  const runId = req.params.id as string;
  void retryRankedMintRun(runId).catch(err => logger.error({ err, runId }, "ranked retry failed"));
  res.status(202).json({ run: await getRankedMintDetail(runId) });
});
router.get("/admin/ranked-mint/runs/:id/report", rankedMintSessionMiddleware, async (req, res) => {
  if (!await isAdminWallet(req.walletAddress)) return void apiError(res, ErrorCode.FORBIDDEN, "Admin access required");
  try {
    const report = await rankedMintReport(req.params.id as string);
    if (req.query.format === "csv") {
      const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, "\"\"")}"`;
      res.type("text/csv").send(["rank,name,repo,status,reason,excludedFromFutureRuns,excludedAt,excludedBy,tokenId,txHash,spendWei", ...report.candidates.map(c => [c.rank,c.skillName,c.repoUrl,c.status,c.reason,c.excludeFutureRuns,c.excludedAt?.toISOString(),c.excludedBy,c.tokenId,c.txHash,c.spendWei].map(q).join(","))].join("\n"));
    } else res.json(report);
  } catch (e) { apiError(res, ErrorCode.NOT_FOUND, (e as Error).message); }
});

router.get(
  "/admin/overview",
  authMiddleware("admin:overview"),
  async (req, res): Promise<void> => {
    if (!await isAdminWallet(req.walletAddress)) {
      apiError(res, ErrorCode.FORBIDDEN, "Admin access required");
      return;
    }

    const client = getPublicClient();
    const [skillCount, bundleCount, pendingClaimCount, storage] = await Promise.all([
      db.select({ value: count() }).from(skillsTable),
      db.select({ value: count() }).from(bundlesTable),
      db.select({ value: count() }).from(pendingClaimsTable).where(eq(pendingClaimsTable.status, "pending")),
      getStorageUploaderStatus(),
    ]);

    let oracleOwner: string | null = null;
    let skillNftAddress: string | null = null;
    let skillNftOwner: string | null = null;
    let isOperator = false;
    let chainHealthy = true;
    try {
      const [owner, skillNFT, operator] = await Promise.all([
        client.readContract({
          address: addresses.SkillFunOracle as `0x${string}`,
          abi: SkillFunOracle_ABI,
          functionName: "owner",
        }),
        client.readContract({
          address: addresses.SkillFunOracle as `0x${string}`,
          abi: SkillFunOracle_ABI,
          functionName: "skillNFT",
        }),
        client.readContract({
          address: addresses.SkillFunOracle as `0x${string}`,
          abi: SkillFunOracle_ABI,
          functionName: "operators",
          args: [req.walletAddress as `0x${string}`],
        }),
      ]);
      oracleOwner = String(owner);
      skillNftAddress = String(skillNFT);
      isOperator = Boolean(operator);
      if (!/^0x0{40}$/i.test(skillNftAddress)) {
        const ownerOfSkillNft = await client.readContract({
          address: skillNftAddress as `0x${string}`,
          abi: SkillNFTV3_ABI,
          functionName: "owner",
        });
        skillNftOwner = String(ownerOfSkillNft);
      }
    } catch (error) {
      chainHealthy = false;
      req.log.warn({ err: error }, "admin overview: chain state unavailable");
    }

    let ai;
    try {
      ai = await getAiRuntimeStatus();
    } catch (error) {
      req.log.warn({ err: error }, "admin overview: AI runtime state unavailable");
      ai = {
        routerBaseUrl: "unavailable",
        source: "unavailable" as const,
        modelId: null,
        validatedAt: null,
        status: "needs_verification" as const,
      };
    }

    const governance = await isGovernanceAdminWallet(req.walletAddress);
    const isOwner = Boolean(
      oracleOwner && req.walletAddress
      && oracleOwner.toLowerCase() === req.walletAddress.toLowerCase(),
    );
    const isSkillNftOwner = Boolean(
      skillNftOwner && req.walletAddress
      && skillNftOwner.toLowerCase() === req.walletAddress.toLowerCase(),
    );
    res.json({
      role: isOwner
        ? "oracle_owner"
        : governance
          ? "platform_admin"
          : isSkillNftOwner
            ? "skill_nft_owner"
            : isOperator
              ? "oracle_operator"
              : "read_only",
      network: { chainId: CHAIN_ID, name: "0G Mainnet", healthy: chainHealthy },
      contracts: {
        oracleAddress: addresses.SkillFunOracle,
        oracleOwner,
        skillNftAddress,
        skillNftOwner,
      },
      counts: {
        skills: skillCount[0]?.value ?? 0,
        bundles: bundleCount[0]?.value ?? 0,
        pendingClaims: pendingClaimCount[0]?.value ?? 0,
      },
      governance: { serverAdminSignerConfigured: isAdminSignerConfigured() },
      storage,
      ai,
      refreshedAt: new Date().toISOString(),
    });
  },
);

router.post(
  "/admin/ai/refresh",
  authMiddleware("admin:refresh-ai"),
  async (req, res): Promise<void> => {
    if (!await isGovernanceAdminWallet(req.walletAddress)) {
      apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
      return;
    }
    try {
      const ai = await refreshAiRuntimeSelection();
      req.log.info({ modelId: ai.modelId, source: ai.source }, "admin AI runtime verified");
      res.json({ ai });
    } catch (error) {
      req.log.warn({ err: error }, "admin AI runtime verification failed");
      if (error instanceof AiModelUnavailableError) {
        apiError(res, ErrorCode.CONFIGURATION, error.message);
        return;
      }
      apiError(res, ErrorCode.RPC_ERROR, "AI runtime verification failed. Check the server logs and try again.");
    }
  },
);

router.post(
  "/admin/storage/validate",
  authMiddleware("admin:validate-storage"),
  async (req, res): Promise<void> => {
    if (!await isAdminWallet(req.walletAddress)) {
      apiError(res, ErrorCode.FORBIDDEN, "Admin access required");
      return;
    }
    const storage = await getStorageUploaderStatus();
    res.json({ storage, checkedAt: new Date().toISOString() });
  },
);

/**
 * POST /api/admin/claims/:id/complete
 *
 * Trusted admin action: verify on-chain that the token has been transferred
 * to the claimant's wallet, then mark the DB claim as `completed`.
 */
router.post(
  "/admin/claims/:id/complete",
  authMiddleware("admin:complete-claim"),
  async (req, res) => {
    if (!await isGovernanceAdminWallet(req.walletAddress)) {
      apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
      return;
    }

    const claimId = req.params.id as string;

    const [claim] = await db
      .select()
      .from(pendingClaimsTable)
      .where(eq(pendingClaimsTable.id, claimId))
      .limit(1);

    if (!claim) {
      apiError(res, ErrorCode.NOT_FOUND, "Claim not found");
      return;
    }

    if (claim.status !== "approved") {
      apiError(res, ErrorCode.INVALID_INPUT, `Claim must be in 'approved' status (current: '${claim.status}')`);
      return;
    }

    const onChainOwner = await getOnChainOwner(claim.tokenId).catch(() => null);
    if (!onChainOwner) {
      apiError(res, ErrorCode.RPC_ERROR, "Failed to read on-chain owner");
      return;
    }

    if (onChainOwner.toLowerCase() !== claim.walletAddress.toLowerCase()) {
      apiError(
        res, ErrorCode.FORBIDDEN,
        `On-chain token owner (${onChainOwner}) does not match claim wallet (${claim.walletAddress}).`
      );
      return;
    }

    const [updated] = await db
      .update(pendingClaimsTable)
      .set({ status: "completed", updatedAt: new Date() })
      .where(
        and(
          eq(pendingClaimsTable.id, claimId),
          eq(pendingClaimsTable.status, "approved")
        )
      )
      .returning();

    if (!updated) {
      apiError(res, ErrorCode.CONFLICT, "Claim status changed concurrently; please retry");
      return;
    }

    const [claimedSkill] = await db
      .update(skillsTable)
      .set({ mintStatus: "claimed", ownerAddress: claim.walletAddress, updatedAt: new Date() })
      .where(eq(skillsTable.tokenId, claim.tokenId))
      .returning({ skillId: skillsTable.skillId });

    invalidatePrefix(cacheKey(16661, "getSkillOnChain", claim.tokenId));
    invalidatePrefix(cacheKey(16661, "getOnChainOwner", claim.tokenId));

    if (claimedSkill) {
      try {
        await indexConfirmedSkillMint({
          skillId: claimedSkill.skillId,
          tokenId: claim.tokenId,
        });
      } catch (err) {
        logger.warn(
          { err, skillId: claimedSkill.skillId, tokenId: claim.tokenId },
          "admin claim: deferred Mint index repair to event listener",
        );
      }
    }

    logger.info({ claimId, tokenId: claim.tokenId, walletAddress: claim.walletAddress }, "claim completed");
    res.json({ claim: updated });
  }
);

/**
 * POST /api/admin/skills/:id/mint
 *
 * Uploads the skill manifest to 0G Storage, then calls SkillNFT.registerSkill()
 * on-chain using an explicitly configured admin signer. Updates the DB with tokenId + skillUri + rootHash.
 *
 * Security: requires a governance-admin EIP-712 signature (admin:mint-skill).
 *
 * Body (optional overrides):
 *   { name?, description?, category?, basePrice?, version?, capabilities? }
 */
router.post(
  "/admin/skills/:id/mint",
  authMiddleware("admin:mint-skill"),
  async (req, res) => {
    if (!await isGovernanceAdminWallet(req.walletAddress)) {
      apiError(res, ErrorCode.FORBIDDEN, "Governance admin access required");
      return;
    }

    if (!isAdminSignerConfigured()) {
      apiError(
        res,
        ErrorCode.CONFIGURATION,
        "Server-side minting is disabled because ADMIN_PRIVATE_KEY is not configured. Use the standard Create Skill self-mint flow, or configure a dedicated admin signer.",
      );
      return;
    }

    const skillId = req.params.id as string;

    const [skill] = await db
      .select()
      .from(skillsTable)
      .where(eq(skillsTable.skillId, skillId))
      .limit(1);

    if (!skill) {
      apiError(res, ErrorCode.NOT_FOUND, "Skill not found");
      return;
    }

    if (skill.mintStatus === "minted" || skill.mintStatus === "claimed") {
      apiError(res, ErrorCode.CONFLICT, `Skill is already in '${skill.mintStatus}' state`);
      return;
    }

    // Mark as 'minting' to prevent double-mint races
    const [locked] = await db
      .update(skillsTable)
      .set({ mintStatus: "minting", updatedAt: new Date() })
      .where(and(
        eq(skillsTable.skillId, skillId),
        eq(skillsTable.mintStatus, "pending")  // only advance from pending
      ))
      .returning();

    // If another request already moved it to 'minting', that's fine — continue;
    // if it was already 'minted'/'claimed' the check above would have caught it.
    if (!locked && skill.mintStatus !== "minting") {
      apiError(res, ErrorCode.CONFLICT, "Skill state changed concurrently; retry");
      return;
    }

    // ── Build manifest ────────────────────────────────────────────────────
    const meta = (skill.meta ?? {}) as Record<string, unknown>;
    const overrides = req.body as Record<string, unknown>;
    const manifest: Record<string, unknown> = {
      skillId:       skill.skillId,
      repoUrl:       skill.repoUrl,
      manifestOwner: skill.manifestOwner,
      name:          overrides.name          ?? meta.name          ?? skill.repoUrl.split("/").pop(),
      description:   overrides.description   ?? meta.description   ?? "",
      category:      overrides.category      ?? meta.category      ?? "Code",
      version:       overrides.version       ?? meta.version       ?? "1.0.0",
      basePrice:     overrides.basePrice     ?? meta.basePrice     ?? 0,
      capabilities:  overrides.capabilities  ?? meta.capabilities  ?? [],
      mintedAt:      new Date().toISOString(),
      chainId:       16661,
    };

    // ── Upload to 0G Storage ──────────────────────────────────────────────
    let uploadResult;
    try {
      uploadResult = await uploadSkillManifest(manifest);
    } catch (err) {
      // Roll back minting lock
      await db
        .update(skillsTable)
        .set({ mintStatus: "pending", updatedAt: new Date() })
        .where(eq(skillsTable.skillId, skillId));
      logger.error({ err, skillId }, "storage upload failed");
      apiError(res, ErrorCode.RPC_ERROR, "Failed to upload manifest to 0G Storage");
      return;
    }

    // ── On-chain mint ─────────────────────────────────────────────────────
    let tokenId: number;
    let mintTxHash: string;
    try {
      const result = await mintSkillOnChain(
        skill.manifestOwner,
        uploadResult.skillUri,
        uploadResult.rootHash
      );
      tokenId = result.tokenId;
      mintTxHash = result.txHash;
      logger.info({ skillId, tokenId, txHash: result.txHash, uploaded: uploadResult.uploaded }, "skill minted on-chain");
    } catch (err) {
      // Roll back minting lock
      await db
        .update(skillsTable)
        .set({ mintStatus: "pending", updatedAt: new Date() })
        .where(eq(skillsTable.skillId, skillId));
      logger.error({ err, skillId }, "on-chain mint failed");
      apiError(res, ErrorCode.RPC_ERROR, `On-chain registerSkill failed: ${(err as Error).message}`);
      return;
    }

    // ── Update DB ─────────────────────────────────────────────────────────
    const [updated] = await db
      .update(skillsTable)
      .set({
        mintStatus: "minted",
        tokenId,
        skillUri:  uploadResult.skillUri,
        rootHash:  uploadResult.rootHash,
        meta:      { ...meta, ...manifest } as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(skillsTable.skillId, skillId))
      .returning();

    // Invalidate any cached on-chain data for this tokenId
    invalidatePrefix(cacheKey(16661, "getSkillOnChain", tokenId));

    try {
      await indexConfirmedSkillMint({ skillId, tokenId, txHash: mintTxHash });
    } catch (err) {
      logger.warn({ err, skillId, tokenId }, "admin mint: deferred Mint index repair to event listener");
    }

    res.json({
      skill: updated,
      storage: { uploaded: uploadResult.uploaded, rootHash: uploadResult.rootHash },
    });
  }
);

/**
 * GET /api/admin/skills
 * List all skills (any status) — admin view for the mint dashboard.
 */
router.get(
  "/admin/skills",
  authMiddleware("admin:list-skills"),
  async (req, res) => {
    if (!await isAdminWallet(req.walletAddress)) {
      apiError(res, ErrorCode.FORBIDDEN, "Admin access required");
      return;
    }

    const skills = await db.select().from(skillsTable).orderBy(skillsTable.createdAt);
    res.json({ skills });
  }
);

/**
 * GET /api/admin/tags
 *
 * Returns every unique tag across ALL skills and bundles (no status/limit filter),
 * with per-tag skill and bundle counts. Admin-only.
 */
router.get(
  "/admin/tags",
  authMiddleware("admin:list-tags"),
  async (req, res) => {
    if (!await isAdminWallet(req.walletAddress)) {
      apiError(res, ErrorCode.FORBIDDEN, "Admin access required");
      return;
    }

    const [allSkills, allBundles] = await Promise.all([
      db.select({ skillId: skillsTable.skillId, meta: skillsTable.meta }).from(skillsTable),
      db.select({ bundleId: bundlesTable.bundleId, meta: bundlesTable.meta }).from(bundlesTable),
    ]);

    const counts = new Map<string, { skillCount: number; bundleCount: number }>();
    for (const skill of allSkills) {
      const tags = ((skill.meta as Record<string, unknown>)?.tags as string[] | undefined) ?? [];
      for (const t of tags) {
        if (typeof t !== "string") continue;
        const prev = counts.get(t) ?? { skillCount: 0, bundleCount: 0 };
        counts.set(t, { ...prev, skillCount: prev.skillCount + 1 });
      }
    }
    for (const bundle of allBundles) {
      const tags = ((bundle.meta as Record<string, unknown>)?.tags as string[] | undefined) ?? [];
      for (const t of tags) {
        if (typeof t !== "string") continue;
        const prev = counts.get(t) ?? { skillCount: 0, bundleCount: 0 };
        counts.set(t, { ...prev, bundleCount: prev.bundleCount + 1 });
      }
    }

    const tags = Array.from(counts.entries())
      .map(([tag, c]) => ({ tag, skillCount: c.skillCount, bundleCount: c.bundleCount, total: c.skillCount + c.bundleCount }))
      .sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag));

    res.json({ tags });
  }
);

/**
 * POST /api/admin/tags/merge
 *
 * Merges one or more tags into a single canonical name across all Skills and Bundles.
 * Body: { fromTags: string[], toTag: string }
 * Returns: { updatedSkills: number, updatedBundles: number }
 * The entire operation runs inside a single DB transaction.
 */
router.post(
  "/admin/tags/merge",
  authMiddleware("admin:tag-merge"),
  async (req, res) => {
    if (!await isAdminWallet(req.walletAddress)) {
      apiError(res, ErrorCode.FORBIDDEN, "Admin access required");
      return;
    }

    const { fromTags, toTag } = req.body as { fromTags: unknown; toTag: unknown };

    if (!Array.isArray(fromTags) || fromTags.length === 0 || fromTags.some(t => typeof t !== "string")) {
      apiError(res, ErrorCode.INVALID_INPUT, "fromTags must be a non-empty array of strings");
      return;
    }
    if (typeof toTag !== "string" || !toTag.trim()) {
      apiError(res, ErrorCode.INVALID_INPUT, "toTag must be a non-empty string");
      return;
    }

    const fromSet = new Set(fromTags as string[]);
    const canonical = (toTag as string).trim();

    function recomputeTags(currentTags: unknown): string[] | null {
      if (!Array.isArray(currentTags)) return null;
      const tags = currentTags.filter((t): t is string => typeof t === "string");
      const hasOverlap = tags.some(t => fromSet.has(t));
      if (!hasOverlap) return null; // no overlap — row unchanged
      const filtered = tags.filter(t => !fromSet.has(t));
      if (!filtered.includes(canonical)) filtered.push(canonical);
      return filtered;
    }

    // ── Execute inside a transaction so partial failures roll back ────────────
    const { updatedSkills, updatedBundles } = await db.transaction(async (tx) => {
      const [allSkills, allBundles] = await Promise.all([
        tx.select().from(skillsTable),
        tx.select().from(bundlesTable),
      ]);

      let updatedSkills = 0;
      for (const skill of allSkills) {
        const meta = (skill.meta ?? {}) as Record<string, unknown>;
        const newTags = recomputeTags(meta.tags);
        if (newTags === null) continue;
        await tx
          .update(skillsTable)
          .set({ meta: { ...meta, tags: newTags }, updatedAt: new Date() })
          .where(eq(skillsTable.skillId, skill.skillId));
        updatedSkills++;
      }

      let updatedBundles = 0;
      for (const bundle of allBundles) {
        const meta = (bundle.meta ?? {}) as Record<string, unknown>;
        const newTags = recomputeTags(meta.tags);
        if (newTags === null) continue;
        await tx
          .update(bundlesTable)
          .set({ meta: { ...meta, tags: newTags }, updatedAt: new Date() })
          .where(eq(bundlesTable.bundleId, bundle.bundleId));
        updatedBundles++;
      }

      return { updatedSkills, updatedBundles };
    });

    if (updatedSkills > 0) {
      await syncMarketplaceTagVocabulary("admin tag merge");
    }
    logger.info({ fromTags, toTag: canonical, updatedSkills, updatedBundles }, "tags merged");
    res.json({ updatedSkills, updatedBundles });
  }
);

export default router;
