/**
 * Durable, deliberately fail-closed importer for the public skills.sh ranking.
 * Raw SKILL.md bytes only live in memory; they are never put in ranked tables.
 */
import crypto from "node:crypto";
import { nanoid } from "nanoid";
import { parseEther } from "viem";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import {
  db, rankedMintCandidatesTable, rankedMintEventsTable, rankedMintRunsTable,
  skillsTable,
} from "@workspace/db";
import { analyzeSkillContent } from "./ai.js";
import { getMintEventMetadata, mintSkillOnChain } from "./chain.js";
import { indexConfirmedSkillMint } from "./mint-index.js";
import { uploadSkillManifest } from "./storage.js";
import {
  assertBatchMintSignerIsLowPrivilege, getPublicClient, getStorageUploaderAccount,
  getBatchMintAccount, getBatchMintSignerStatus, isBatchMintSignerConfigured,
} from "./wallet.js";
import { getAddresses } from "@workspace/abi";
import { getMarketplaceTagVocabulary } from "./tag-vocabulary.js";

const SOURCE = "https://skills.sh/";
const MAX_BUDGET = parseEther("10");
const ESTIMATED_ITEM_COST = parseEther("0.02");
const ITEM_RESERVATION = parseEther("0.05");
const LEASE_MS = 2 * 60_000;
const PERMISSIVE = new Set(["mit", "apache-2.0", "bsd-2-clause", "bsd-3-clause", "isc", "0bsd", "unlicense", "cc0-1.0", "mpl-2.0"]);
import { parseSkillsShHtml, scanSkillContent } from "./ranked-mint-parser.js";
export { parseSkillsShHtml, scanSkillContent } from "./ranked-mint-parser.js";
function canonicalRepo(repo: string): { owner: string; repo: string; canonical: string } | null {
  const m = repo.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|$)/);
  return m ? { owner: m[1], repo: m[2], canonical: `${m[1].toLowerCase()}/${m[2].toLowerCase()}` } : null;
}
async function githubJson(url: string): Promise<any> {
  const response = await fetch(url, { headers: { Accept: "application/vnd.github+json", "User-Agent": "skillfun-ranked-mint" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
  return response.json();
}
async function addEvent(runId: string, label: string, detail?: string, candidateId?: string) {
  await db.insert(rankedMintEventsTable).values({ id: nanoid(), runId, candidateId, label, detail });
}
async function getRun(id: string) {
  const [run] = await db.select().from(rankedMintRunsTable).where(eq(rankedMintRunsTable.id, id)).limit(1);
  if (!run) throw new Error("Ranked mint run not found");
  return run;
}

export async function createRankedMintRun(input: { limit: number; budgetWei?: string; createdBy: string }) {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 1000) throw new Error("limit must be an integer from 1 through 1000");
  const budget = input.budgetWei ? BigInt(input.budgetWei) : MAX_BUDGET;
  if (budget <= 0n || budget > MAX_BUDGET) throw new Error("budget must be positive and is hard capped at 10 W0G");
  const response = await fetch(SOURCE, { headers: { "User-Agent": "skillfun-ranked-mint" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`skills.sh snapshot failed (${response.status})`);
  const rows = parseSkillsShHtml(await response.text()).slice(0, input.limit);
  const id = `rmr_${nanoid()}`;
  await db.transaction(async tx => {
    await tx.insert(rankedMintRunsTable).values({ id, source: SOURCE, snapshotAt: new Date(), limit: input.limit, target: rows.length, budgetLimitWei: budget.toString(), createdBy: input.createdBy });
    if (rows.length) await tx.insert(rankedMintCandidatesTable).values(rows.map(r => ({
      id: `rmc_${nanoid()}`, runId: id, rank: r.rank, skillName: r.skillName, repoUrl: r.repoUrl,
      skillPath: new URL(r.skillsShUrl).pathname.split("/").filter(Boolean).slice(2).join("/"),
      sourceIdentity: `${r.repoUrl.toLowerCase()}:${new URL(r.skillsShUrl).pathname.split("/").filter(Boolean).slice(2).join("/").toLowerCase()}`,
      skillsShUrl: r.skillsShUrl, installCount: r.installCount,
    })));
  });
  await addEvent(id, "snapshot", `Persisted ${rows.length}/${input.limit} ranked rows${rows.length < input.limit ? "; source shortfall" : ""}`);
  return getRun(id);
}

async function stageCandidate(candidate: typeof rankedMintCandidatesTable.$inferSelect) {
  const repo = canonicalRepo(candidate.repoUrl);
  if (!repo) return skip(candidate, "Repository is not an owner/repo GitHub source");
  try {
    const info = await githubJson(`https://api.github.com/repos/${repo.owner}/${repo.repo}`);
    const license = String(info.license?.spdx_id ?? "").toLowerCase();
    if (!PERMISSIVE.has(license)) return skip(candidate, `License rejected: ${license || "missing/unknown"}`);
    const commit = String(info.default_branch ? (await githubJson(`https://api.github.com/repos/${repo.owner}/${repo.repo}/commits/${encodeURIComponent(info.default_branch)}`)).sha : "");
    if (!/^[0-9a-f]{40}$/i.test(commit)) return skip(candidate, "Could not resolve immutable commit");
    const slug = candidate.skillPath.replace(/^\/+|\/+$/g, "");
    const paths = [...new Set([
      `${slug}/SKILL.md`,
      `skills/${slug}/SKILL.md`,
      `${slug}/skill.md`,
      "SKILL.md",
    ])];
    let file: any;
    let path = "";
    for (const candidatePath of paths) {
      const response = await fetch(`https://api.github.com/repos/${repo.owner}/${repo.repo}/contents/${candidatePath}?ref=${commit}`, { headers: { Accept: "application/vnd.github.raw", "User-Agent": "skillfun-ranked-mint" }, signal: AbortSignal.timeout(20_000) });
      if (response.ok) { file = await response.text(); path = candidatePath; break; }
      if (response.status !== 404) throw new Error(`GitHub content returned ${response.status}`);
    }
    if (!file) return skip(candidate, "Exact SKILL.md was not found at the frozen commit");
    const redFlag = scanSkillContent(file);
    if (redFlag) return skip(candidate, `Security review rejected content (${redFlag})`);
    const sha = crypto.createHash("sha256").update(file).digest("hex");
    const identity = `${repo.canonical}:${path.toLowerCase()}`;
    const duplicate = await db.select({ id: rankedMintCandidatesTable.id }).from(rankedMintCandidatesTable)
      .where(and(eq(rankedMintCandidatesTable.sourceIdentity, identity), ne(rankedMintCandidatesTable.id, candidate.id))).limit(1);
    const canonicalSource = `${repo.canonical}/tree/${commit}/${path.replace(/\/?SKILL\.md$/i, "")}`.replace(/\/$/, "");
    const existingSkill = await db.select({ id: skillsTable.skillId }).from(skillsTable).where(eq(skillsTable.repoUrl, canonicalSource)).limit(1);
    if (duplicate.length || existingSkill.length) return skip(candidate, "Canonical source already imported");
    const ai = await analyzeSkillContent(file, path, canonicalSource, getMarketplaceTagVocabulary());
    await db.update(rankedMintCandidatesTable).set({
      repoUrl: canonicalSource, skillPath: path, sourceIdentity: identity, sourceCommit: commit, sourceFile: path,
      contentSha256: sha, license, licenseUrl: typeof info.license?.url === "string" ? info.license.url : null,
      aiMeta: ai as unknown as Record<string, unknown>, aiStatus: "complete", status: "staged", reason: null, updatedAt: new Date(),
    }).where(eq(rankedMintCandidatesTable.id, candidate.id));
  } catch (error) { await skip(candidate, `Fail closed: ${error instanceof Error ? error.message : "source validation failed"}`, "failed"); }
}
async function skip(candidate: typeof rankedMintCandidatesTable.$inferSelect, reason: string, status: "skipped" | "failed" = "skipped") {
  await db.update(rankedMintCandidatesTable).set({ status, reason, aiStatus: status === "failed" ? "failed" : "skipped", updatedAt: new Date() }).where(eq(rankedMintCandidatesTable.id, candidate.id));
  await addEvent(candidate.runId, status, reason, candidate.id);
}
export async function dryRunRankedMint(runId: string) {
  const run = await getRun(runId);
  if (!["pending", "paused", "ready", "failed"].includes(run.status)) throw new Error(`Cannot dry-run ${run.status} run`);
  await db.update(rankedMintRunsTable).set({ status: "dry_running", error: null, updatedAt: new Date() }).where(eq(rankedMintRunsTable.id, runId));
  const candidates = await db.select().from(rankedMintCandidatesTable).where(and(eq(rankedMintCandidatesTable.runId, runId), inArray(rankedMintCandidatesTable.status, ["discovered", "failed"]))).orderBy(asc(rankedMintCandidatesTable.rank));
  for (let i = 0; i < candidates.length; i += 4) await Promise.all(candidates.slice(i, i + 4).map(stageCandidate));
  await db.update(rankedMintRunsTable).set({ status: "ready", updatedAt: new Date() }).where(eq(rankedMintRunsTable.id, runId));
  await addEvent(runId, "dry_run_complete", `Checked ${candidates.length} candidates; no transactions were sent`);
  return getRun(runId);
}

async function refetchFrozen(candidate: typeof rankedMintCandidatesTable.$inferSelect): Promise<string> {
  const repo = canonicalRepo(candidate.repoUrl);
  if (!repo || !candidate.sourceCommit || !candidate.sourceFile || !candidate.contentSha256) throw new Error("Candidate lacks frozen source");
  const url = `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/${candidate.sourceCommit}/${candidate.sourceFile}`;
  const response = await fetch(url, { headers: { "User-Agent": "skillfun-ranked-mint" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Frozen source fetch returned ${response.status}`);
  const text = await response.text();
  if (crypto.createHash("sha256").update(text).digest("hex") !== candidate.contentSha256 || scanSkillContent(text)) throw new Error("Frozen content verification failed");
  return text;
}

async function claimNextCandidate(runId: string) {
  const result = await db.execute(sql`
    UPDATE ranked_mint_candidates
    SET status = CASE WHEN skill_uri IS NULL THEN 'uploading'::ranked_mint_candidate_status
                      ELSE 'minting'::ranked_mint_candidate_status END,
        updated_at = now()
    WHERE id = (
      SELECT id FROM ranked_mint_candidates
      WHERE run_id = ${runId} AND status = 'staged'
      ORDER BY rank
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    AND status = 'staged'
    RETURNING id
  `);
  const id = (result as unknown as { rows?: Array<{ id: string }> }).rows?.[0]?.id;
  if (!id) return null;
  const [candidate] = await db.select().from(rankedMintCandidatesTable)
    .where(eq(rankedMintCandidatesTable.id, id)).limit(1);
  return candidate ?? null;
}

async function reconcileSubmittedMints(runId: string) {
  const ambiguous = await db.select().from(rankedMintCandidatesTable)
    .where(and(eq(rankedMintCandidatesTable.runId, runId), eq(rankedMintCandidatesTable.status, "minting")));
  for (const candidate of ambiguous) {
    if (!candidate.skillId) continue;
    const [skill] = await db.select().from(skillsTable)
      .where(eq(skillsTable.skillId, candidate.skillId)).limit(1);
    let tokenId = skill?.tokenId ?? null;
    let actualSpend = 0n;
    if (tokenId === null && candidate.txHash) {
      const event = await getMintEventMetadata(candidate.txHash).catch(() => null);
      tokenId = event?.tokenId ?? null;
    }
    if (candidate.txHash) {
      const receipt = await getPublicClient().getTransactionReceipt({ hash: candidate.txHash as `0x${string}` }).catch(() => null);
      if (receipt) actualSpend = receipt.gasUsed * receipt.effectiveGasPrice;
    }
    if (tokenId === null) continue; // Ambiguous: never auto-resubmit.
    await db.transaction(async tx => {
      await tx.update(skillsTable).set({ mintStatus: "minted", tokenId, updatedAt: new Date() })
        .where(eq(skillsTable.skillId, candidate.skillId!));
      await tx.update(rankedMintCandidatesTable).set({
        status: "minted", tokenId, spendWei: actualSpend.toString(), reason: null, updatedAt: new Date(),
      }).where(eq(rankedMintCandidatesTable.id, candidate.id));
      await tx.execute(sql`
        UPDATE ranked_mint_runs
        SET spent_wei = ((spent_wei::numeric + ${actualSpend.toString()}::numeric))::text,
            reserved_wei = GREATEST(0, reserved_wei::numeric - ${ITEM_RESERVATION.toString()}::numeric)::text,
            updated_at = now()
        WHERE id = ${runId}
      `);
    });
    await indexConfirmedSkillMint({ skillId: candidate.skillId, tokenId, txHash: candidate.txHash });
    await addEvent(runId, "mint_reconciled", candidate.txHash ?? `token ${tokenId}`, candidate.id);
  }
}

export async function executeRankedMint(runId: string, mode: "sample" | "continue", requested = 100) {
  const run = await getRun(runId);
  if (!isBatchMintSignerConfigured()) throw new Error("COMMUNITY_MINT_PRIVATE_KEY is required before live execution");
  await assertBatchMintSignerIsLowPrivilege();
  const storageAccount = getStorageUploaderAccount();
  const [batchBalance, storageBalance] = await Promise.all([
    getPublicClient().getBalance({ address: getBatchMintAccount().address }),
    getPublicClient().getBalance({ address: storageAccount.address }),
  ]);
  if (batchBalance + storageBalance > BigInt(run.budgetLimitWei) - BigInt(run.spentWei)) {
    throw new Error(
      "Hard budget preflight failed: dedicated Community Mint and Storage signer balances exceed the run's remaining budget. Fund these isolated wallets only within the approved cap.",
    );
  }
  if (mode === "continue" && !run.sampleCompletedAt) {
    const eligible = await db.select({ id: rankedMintCandidatesTable.id }).from(rankedMintCandidatesTable).where(and(eq(rankedMintCandidatesTable.runId, runId), eq(rankedMintCandidatesTable.status, "staged"))).limit(1);
    if (eligible.length) throw new Error("A successful sample is required before continue");
  }
  const take = Math.min(mode === "sample" ? 20 : Math.max(1, Math.min(requested, 100)), 100);
  const workerId = crypto.randomUUID();
  const leaseUntil = new Date(Date.now() + LEASE_MS);
  const expectedStatus = mode === "sample" ? "ready" : "paused";
  const acquired = await db.execute(sql`
    UPDATE ranked_mint_runs
    SET status = 'running', worker_id = ${workerId}, lease_until = ${leaseUntil},
        updated_at = now(), error = NULL
    WHERE id = ${runId}
      AND (
        status = ${expectedStatus}::ranked_mint_run_status
        OR (status = 'running' AND (lease_until IS NULL OR lease_until < now()))
      )
    RETURNING id
  `);
  if (!(acquired as unknown as { rows?: unknown[] }).rows?.length) {
    throw new Error(`Run is not ${expectedStatus}, or another worker already owns it`);
  }
  await reconcileSubmittedMints(runId);
  let claimedCount = 0;
  for (; claimedCount < take; claimedCount++) {
    const fresh = await getRun(runId); if (fresh.status !== "running") break;
    if (fresh.workerId !== workerId) break;
    await db.update(rankedMintRunsTable).set({ leaseUntil: new Date(Date.now() + LEASE_MS), updatedAt: new Date() })
      .where(and(eq(rankedMintRunsTable.id, runId), eq(rankedMintRunsTable.workerId, workerId)));
    const reservation = await db.execute(sql`
      UPDATE ranked_mint_runs
      SET reserved_wei = ((reserved_wei::numeric + ${ITEM_RESERVATION.toString()}::numeric))::text
      WHERE id = ${runId}
        AND worker_id = ${workerId}
        AND (spent_wei::numeric + reserved_wei::numeric + ${ITEM_RESERVATION.toString()}::numeric)
            <= budget_limit_wei::numeric
      RETURNING id
    `);
    if (!(reservation as unknown as { rows?: unknown[] }).rows?.length) {
      await pauseRankedMint(runId, "Insufficient remaining budget for the per-item hard reservation");
      break;
    }
    const candidate = await claimNextCandidate(runId);
    if (!candidate) {
      await db.execute(sql`UPDATE ranked_mint_runs SET reserved_wei = GREATEST(0, reserved_wei::numeric - ${ITEM_RESERVATION.toString()}::numeric)::text WHERE id = ${runId}`);
      break;
    }
    try {
      // The uploader is a separate low-privilege wallet. Its measurable native
      // balance decrease is part of this run's hard budget, not an ignored fee.
      const storageBefore = await getPublicClient().getBalance({ address: storageAccount.address }).catch(() => null);
      const content = await refetchFrozen(candidate);
      const skillId = candidate.skillId ?? `sk_${nanoid()}`;
      let uri = candidate.skillUri, root = candidate.rootHash, aesKey = candidate.aesKey, txSeq = candidate.storageTxSeq;
      if (!uri || !root) {
        const uploaded = await uploadSkillManifest({ skillId, repoUrl: candidate.repoUrl, name: candidate.skillName, ...(candidate.aiMeta as object) }, content);
        if (!uploaded.uploaded) throw new Error("Storage upload was not confirmed; refusing fallback hash");
        uri = uploaded.skillUri; root = uploaded.rootHash; aesKey = uploaded.aesKey; txSeq = uploaded.txSeq;
        // Keep the row exclusively claimed. It must never become claimable
        // between a confirmed upload and transaction submission.
        await db.update(rankedMintCandidatesTable).set({ skillId, skillUri: uri, rootHash: root, aesKey, storageTxSeq: txSeq, status: "minting", updatedAt: new Date() }).where(eq(rankedMintCandidatesTable.id, candidate.id));
      }
      await db.insert(skillsTable).values({ skillId, repoUrl: candidate.repoUrl, manifestOwner: candidate.repoUrl, skillUri: uri, rootHash: root, aesKey, meta: { ...(candidate.aiMeta as object), rankedMintRunId: runId } }).onConflictDoNothing();
      await db.update(rankedMintCandidatesTable).set({ status: "minting", updatedAt: new Date() }).where(eq(rankedMintCandidatesTable.id, candidate.id));
      const storageAfter = await getPublicClient().getBalance({ address: storageAccount.address }).catch(() => null);
      const storageSpend = storageBefore !== null && storageAfter !== null && storageBefore > storageAfter
        ? storageBefore - storageAfter : 0n;
      if (storageSpend >= ITEM_RESERVATION) {
        throw new Error("Storage cost consumed the complete per-item reservation; Mint was not submitted");
      }
      const mint = await mintSkillOnChain(
        candidate.repoUrl,
        uri,
        root as `0x${string}`,
        undefined,
        0n,
        "community_batch",
        async txHash => {
          await db.update(rankedMintCandidatesTable).set({
            txHash, status: "minting", reason: "Transaction submitted; awaiting confirmation", updatedAt: new Date(),
          }).where(eq(rankedMintCandidatesTable.id, candidate.id));
        },
        ITEM_RESERVATION - storageSpend,
      );
      const actualSpend = BigInt(mint.spendWei) + storageSpend;
      await db.transaction(async tx => {
        await tx.update(skillsTable).set({ mintStatus: "minted", tokenId: mint.tokenId, updatedAt: new Date() }).where(eq(skillsTable.skillId, skillId));
        await tx.update(rankedMintCandidatesTable).set({ status: "minted", tokenId: mint.tokenId, txHash: mint.txHash, spendWei: actualSpend.toString(), updatedAt: new Date() }).where(eq(rankedMintCandidatesTable.id, candidate.id));
        await tx.execute(sql`
          UPDATE ranked_mint_runs
          SET spent_wei = ((spent_wei::numeric + ${actualSpend.toString()}::numeric))::text,
              reserved_wei = GREATEST(0, reserved_wei::numeric - ${ITEM_RESERVATION.toString()}::numeric)::text,
              updated_at = now()
          WHERE id = ${runId}
        `);
      });
      await indexConfirmedSkillMint({ skillId, tokenId: mint.tokenId, txHash: mint.txHash });
      await addEvent(runId, "minted", mint.txHash, candidate.id);
    } catch (error) {
      const [latest] = await db.select().from(rankedMintCandidatesTable)
        .where(eq(rankedMintCandidatesTable.id, candidate.id)).limit(1);
      // Once a row enters uploading/minting, the external side effect may have
      // happened even when persisting its receipt/hash failed. Never return
      // such a row to an automatically retryable state. The chain event
      // listener can reconcile it through the pre-persisted skill/rootHash.
      const ambiguous = latest?.status === "minting" || latest?.status === "uploading";
      await db.update(rankedMintCandidatesTable).set({
        status: ambiguous ? latest!.status : "failed",
        reason: ambiguous
          ? `Automatic retry blocked pending reconciliation: ${error instanceof Error ? error.message : "operation interrupted"}`
          : error instanceof Error ? error.message : "mint failed",
        retryCount: candidate.retryCount + 1,
        updatedAt: new Date(),
      }).where(eq(rankedMintCandidatesTable.id, candidate.id));
      if (!ambiguous) {
        await db.execute(sql`
          UPDATE ranked_mint_runs
          SET reserved_wei = GREATEST(0, reserved_wei::numeric - ${ITEM_RESERVATION.toString()}::numeric)::text
          WHERE id = ${runId}
        `);
      }
    }
  }
  const remaining = await db.select({ id: rankedMintCandidatesTable.id }).from(rankedMintCandidatesTable)
    .where(and(eq(rankedMintCandidatesTable.runId, runId), eq(rankedMintCandidatesTable.status, "staged"))).limit(1);
  if (mode === "sample") {
    const minted = await db.select({ id: rankedMintCandidatesTable.id }).from(rankedMintCandidatesTable)
      .where(and(eq(rankedMintCandidatesTable.runId, runId), eq(rankedMintCandidatesTable.status, "minted"))).limit(1);
    const sampleSucceeded = minted.length > 0 || claimedCount === 0;
    await db.update(rankedMintRunsTable).set({
      status: sampleSucceeded ? "paused" : "failed",
      sampleCompletedAt: sampleSucceeded ? new Date() : null,
      error: sampleSucceeded ? "20-item sample completed; administrator approval is required before continuing" : "Sample did not produce a confirmed Mint",
      updatedAt: new Date(),
    }).where(eq(rankedMintRunsTable.id, runId));
  } else {
    const ambiguous = await db.select({ id: rankedMintCandidatesTable.id }).from(rankedMintCandidatesTable)
      .where(and(eq(rankedMintCandidatesTable.runId, runId), inArray(rankedMintCandidatesTable.status, ["uploading", "minting"]))).limit(1);
    await db.update(rankedMintRunsTable).set({
      status: remaining.length || ambiguous.length ? "paused" : "completed",
      error: ambiguous.length ? "Paused pending reconciliation of an ambiguous external operation" : null,
      currentBatch: run.currentBatch + 1,
      updatedAt: new Date(),
    }).where(eq(rankedMintRunsTable.id, runId));
  }
  return getRun(runId);
}
export async function pauseRankedMint(runId: string, reason = "Paused by administrator") {
  await db.update(rankedMintRunsTable).set({ status: "paused", error: reason, updatedAt: new Date() }).where(eq(rankedMintRunsTable.id, runId));
  await addEvent(runId, "paused", reason);
}
export async function retryRankedMintCandidate(runId: string, candidateId: string) {
  await db.update(rankedMintCandidatesTable).set({ status: "discovered", reason: null, updatedAt: new Date() }).where(and(eq(rankedMintCandidatesTable.id, candidateId), eq(rankedMintCandidatesTable.runId, runId), inArray(rankedMintCandidatesTable.status, ["failed", "skipped"])));
  return dryRunRankedMint(runId);
}
export async function rankedMintReport(runId: string) {
  const [run, candidates, events] = await Promise.all([getRun(runId), db.select().from(rankedMintCandidatesTable).where(eq(rankedMintCandidatesTable.runId, runId)).orderBy(asc(rankedMintCandidatesTable.rank)), db.select().from(rankedMintEventsTable).where(eq(rankedMintEventsTable.runId, runId)).orderBy(asc(rankedMintEventsTable.createdAt))]);
  return { run, candidates, events };
}

function summarize(run: typeof rankedMintRunsTable.$inferSelect, candidates: (typeof rankedMintCandidatesTable.$inferSelect)[]) {
  const count = (statuses: string[]) => candidates.filter(c => statuses.includes(c.status)).length;
  return {
    id: run.id, status: run.status, source: run.source, limit: run.limit, target: run.target,
    eligible: count(["staged", "uploading", "minting", "minted"]), staged: count(["staged"]),
    minted: count(["minted"]), failed: count(["failed"]), skipped: count(["skipped"]),
    currentBatch: run.currentBatch, batchSize: run.batchSize,
    budgetLimitW0G: run.budgetLimitWei, spentW0G: run.spentWei,
    createdAt: run.createdAt.toISOString(), updatedAt: run.updatedAt.toISOString(),
  };
}

export async function getRankedMintDetail(runId: string) {
  const report = await rankedMintReport(runId);
  return {
    ...summarize(report.run, report.candidates),
    candidates: report.candidates.map(c => ({
      id: c.id, rank: c.rank, skillName: c.skillName, repoUrl: c.repoUrl,
      skillPath: c.skillPath, installCount: c.installCount, license: c.license ?? "unknown",
      status: c.status, reason: c.reason ?? undefined, aiStatus: c.aiStatus,
      tokenId: c.tokenId ?? undefined, txHash: c.txHash ?? undefined,
    })),
    events: report.events.map(e => ({ at: e.createdAt.toISOString(), label: e.label, detail: e.detail ?? undefined })),
  };
}

export async function getRankedMintOverview() {
  const runs = await db.select().from(rankedMintRunsTable).orderBy(desc(rankedMintRunsTable.createdAt)).limit(20);
  const details = await Promise.all(runs.map(async run => {
    const candidates = await db.select().from(rankedMintCandidatesTable).where(eq(rankedMintCandidatesTable.runId, run.id));
    return summarize(run, candidates);
  }));
  const signer = await getBatchMintSignerStatus();
  const spent = runs.reduce((sum, run) => sum + BigInt(run.spentWei), 0n);
  return {
    runs: details,
    signer: { configured: signer.configured && signer.lowPrivilege === true, address: signer.address, balance0G: signer.balance0G, detail: signer.detail },
    budget: { limitW0G: MAX_BUDGET.toString(), spentW0G: spent.toString(), remainingW0G: (MAX_BUDGET > spent ? MAX_BUDGET - spent : 0n).toString() },
  };
}

export async function retryRankedMintRun(runId: string) {
  await db.update(rankedMintCandidatesTable).set({ status: "discovered", reason: null, updatedAt: new Date() })
    .where(and(eq(rankedMintCandidatesTable.runId, runId), eq(rankedMintCandidatesTable.status, "failed")));
  return dryRunRankedMint(runId);
}