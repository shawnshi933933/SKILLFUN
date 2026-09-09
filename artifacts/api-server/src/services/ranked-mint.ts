/**
 * Durable, deliberately fail-closed importer for the public skills.sh ranking.
 * Raw SKILL.md bytes only live in memory; they are never put in ranked tables.
 */
import crypto from "node:crypto";
import { gunzipSync } from "node:zlib";
import { nanoid } from "nanoid";
import { parseEther } from "viem";
import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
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
import {
  buildImportedSourceIndex,
  filterRankedRows,
  hashSkillContent,
  matchesFrozenSkillContent,
  rankedCandidateExclusionIdentity,
  rankedCandidateSource,
} from "./ranked-mint-filter.js";
import {
  getMarketplaceTagVocabulary,
  refreshMarketplaceTagVocabulary,
  TagVocabularyUnavailableError,
} from "./tag-vocabulary.js";
import { rankedMintExecutionStatus } from "./ranked-mint-execution.js";
import { scanSkillsShApi, scanSkillsShSitemaps } from "./ranked-mint-source.js";
import {
  isRankedMintDryRunRecoverable,
  RANKED_MINT_DRY_RUN_HEARTBEAT_MS,
  RANKED_MINT_DRY_RUN_LEASE_MS,
} from "./ranked-mint-dry-run.js";

const SOURCE = "https://skills.sh/";
const DEFAULT_BUDGET = parseEther("100");
const ESTIMATED_ITEM_COST = parseEther("0.02");
const ITEM_RESERVATION = parseEther("0.05");
const LEASE_MS = 2 * 60_000;
import { parseSkillsShApi, parseSkillsShHtml, resolveLicenseForManifest, selectSkillManifestPath } from "./ranked-mint-parser.js";
export { parseSkillsShApi, parseSkillsShHtml, resolveLicenseForManifest, selectSkillManifestPath } from "./ranked-mint-parser.js";

export class RankedMintActionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RankedMintActionConflictError";
  }
}

export function getRankedMintExecutionStatus() {
  return rankedMintExecutionStatus(process.env.NODE_ENV);
}

function assertRankedMintLiveExecutionEnabled() {
  const status = getRankedMintExecutionStatus();
  if (!status.enabled) {
    throw new Error(status.detail);
  }
}

function canonicalRepo(repo: string): { owner: string; repo: string; canonical: string } | null {
  const m = repo.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|$)/);
  return m ? { owner: m[1], repo: m[2], canonical: `${m[1].toLowerCase()}/${m[2].toLowerCase()}` } : null;
}
async function addEvent(runId: string, label: string, detail?: string, candidateId?: string) {
  await db.insert(rankedMintEventsTable).values({ id: nanoid(), runId, candidateId, label, detail });
}
async function getRun(id: string) {
  const [run] = await db.select().from(rankedMintRunsTable).where(eq(rankedMintRunsTable.id, id)).limit(1);
  if (!run) throw new Error("Ranked mint run not found");
  return run;
}

async function getImportedSourceRecords() {
  const [skills, candidates] = await Promise.all([
    db.select({ repoUrl: skillsTable.repoUrl, manifestOwner: skillsTable.manifestOwner }).from(skillsTable),
    db.select({
      repoUrl: rankedMintCandidatesTable.repoUrl,
      sourceIdentity: rankedMintCandidatesTable.sourceIdentity,
      skillPath: rankedMintCandidatesTable.skillPath,
      status: rankedMintCandidatesTable.status,
      excludeFutureRuns: rankedMintCandidatesTable.excludeFutureRuns,
    }).from(rankedMintCandidatesTable),
  ]);
  return [...skills, ...candidates];
}

export async function createRankedMintRun(input: { limit: number; budgetWei?: string; createdBy: string }) {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 10000) throw new Error("limit must be an integer from 1 through 10000");
  const budget = input.budgetWei ? BigInt(input.budgetWei) : DEFAULT_BUDGET;
  if (budget <= 0n) throw new Error("budget must be positive");
  const oidc = process.env.VERCEL_OIDC_TOKEN?.trim();
  const importedIndex = buildImportedSourceIndex(await getImportedSourceRecords());
  let rows: ReturnType<typeof parseSkillsShHtml> = [];
  let source = SOURCE;
  let scanned = 0;
  let excluded = 0;
  let duplicateRows = 0;
  let pagesOrSitemaps = 0;
  let advertisedRows = 0;
  let highestRank = 0;
  let sourceExhausted = false;
  const seenRows = new Set<string>();
  const selectNewRows = (batch: ReturnType<typeof parseSkillsShHtml>) => {
    const result = filterRankedRows(batch, input.limit - rows.length, importedIndex, seenRows);
    rows.push(...result.rows);
    scanned += result.scanned;
    excluded += result.excluded;
    duplicateRows += result.duplicateRows;
  };
  if (oidc) {
    const scan = await scanSkillsShApi({
      oidcToken: oidc,
      onRows: selectNewRows,
      shouldContinue: () => rows.length < input.limit,
    });
    source = scan.source;
    pagesOrSitemaps = scan.fetchedPages;
    advertisedRows = scan.advertisedRows;
    highestRank = scan.highestRank;
    sourceExhausted = scan.exhausted;
  } else {
    const scan = await scanSkillsShSitemaps({
      onRows: selectNewRows,
      shouldContinue: () => rows.length < input.limit,
    });
    source = scan.source;
    pagesOrSitemaps = scan.scannedSitemaps;
    advertisedRows = scan.advertisedRows;
    highestRank = scan.highestRank;
    sourceExhausted = scan.exhausted;
  }
  const deduped = rows.slice(0, input.limit);
  const id = `rmr_${nanoid()}`;
  await db.transaction(async tx => {
    await tx.insert(rankedMintRunsTable).values({ id, source, snapshotAt: new Date(), limit: input.limit, target: deduped.length, budgetLimitWei: budget.toString(), createdBy: input.createdBy });
    if (deduped.length) await tx.insert(rankedMintCandidatesTable).values(deduped.map(r => {
      const source = rankedCandidateSource(r);
      return {
        id: `rmc_${nanoid()}`, runId: id, rank: r.rank, skillName: r.skillName,
        repoUrl: source.repoUrl, skillPath: source.skillPath, sourceIdentity: source.sourceIdentity,
        skillsShUrl: r.skillsShUrl, installCount: r.installCount,
      };
    }));
  });
  const detail = [
    `Persisted ${deduped.length}/${input.limit} new ranked rows`,
    `scanned ${scanned}`,
    `excluded ${excluded} already imported`,
    duplicateRows ? `deduplicated ${duplicateRows}` : "",
    `${pagesOrSitemaps} ${oidc ? "API pages" : "Skill sitemaps"}`,
    `${advertisedRows} source rows advertised`,
    `highest rank ${highestRank}`,
    sourceExhausted ? "source fully scanned" : "stopped after request target was filled",
    deduped.length < input.limit ? "source exhausted before request target" : "",
  ].filter(Boolean).join("; ");
  await addEvent(id, "snapshot", detail);
  return getRun(id);
}

export async function failRankedMintRun(runId: string, error: unknown) {
  const detail = error instanceof Error ? error.message : String(error);
  const [failed] = await db.update(rankedMintRunsTable)
    .set({ status: "failed", error: detail.slice(0, 1000), workerId: null, leaseUntil: null, updatedAt: new Date() })
    .where(and(
      eq(rankedMintRunsTable.id, runId),
      ne(rankedMintRunsTable.status, "running"),
    ))
    .returning({ id: rankedMintRunsTable.id });
  if (failed) await addEvent(runId, "run_failed", detail.slice(0, 1000));
}

type RepoSnapshot = {
  commit: string;
  paths: string[];
  files: Map<string, string>;
};
const repoSnapshotCache = new Map<string, Promise<RepoSnapshot>>();

function tarString(buffer: Buffer, start: number, length: number): string {
  return buffer.subarray(start, start + length).toString("utf8").replace(/\0.*$/s, "");
}

function parseRepositoryArchive(compressed: Buffer): { paths: string[]; files: Map<string, string> } {
  const archive = gunzipSync(compressed, { maxOutputLength: 96 * 1024 * 1024 });
  const paths: string[] = [];
  const files = new Map<string, string>();
  for (let offset = 0; offset + 512 <= archive.length;) {
    const header = archive.subarray(offset, offset + 512);
    if (header.every(byte => byte === 0)) break;
    const rawName = `${tarString(header, 345, 155)}${tarString(header, 345, 155) ? "/" : ""}${tarString(header, 0, 100)}`;
    const size = Number.parseInt(tarString(header, 124, 12).trim() || "0", 8);
    const type = tarString(header, 156, 1);
    if (!Number.isSafeInteger(size) || size < 0) throw new Error("Invalid GitHub archive entry");
    const contentStart = offset + 512;
    const contentEnd = contentStart + size;
    if (contentEnd > archive.length) throw new Error("Truncated GitHub archive");
    const path = rawName.split("/").slice(1).join("/");
    if (path && (type === "" || type === "0")) {
      paths.push(path);
      if (
        /(^|\/)SKILL\.md$/i.test(path) ||
        /(^|\/)(LICENSE|LICENSE\.md|LICENSE\.txt|COPYING|COPYING\.md)$/i.test(path)
      ) {
        files.set(path, archive.subarray(contentStart, contentEnd).toString("utf8"));
      }
    }
    offset = contentStart + Math.ceil(size / 512) * 512;
  }
  return { paths, files };
}

async function getRepoSnapshot(repo: { owner: string; repo: string; canonical: string }): Promise<RepoSnapshot> {
  let cached = repoSnapshotCache.get(repo.canonical);
  if (!cached) {
    cached = (async () => {
      const redirect = await fetch(`https://github.com/${repo.owner}/${repo.repo}/archive/HEAD.tar.gz`, {
        redirect: "manual",
        headers: { "User-Agent": "skillfun-ranked-mint" },
        signal: AbortSignal.timeout(20_000),
      });
      const archiveUrl = redirect.headers.get("location");
      const commit = archiveUrl?.match(/\/tar\.gz\/([0-9a-f]{40})(?:$|\?)/i)?.[1] ?? "";
      if (!/^[0-9a-f]{40}$/i.test(commit)) throw new Error("Could not resolve immutable commit");
      const response = await fetch(archiveUrl!, {
        headers: { "User-Agent": "skillfun-ranked-mint" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`GitHub archive returned ${response.status}`);
      const contentLength = Number(response.headers.get("content-length") ?? "0");
      if (contentLength > 32 * 1024 * 1024) throw new Error("GitHub repository archive exceeds 32MiB");
      const compressed = Buffer.from(await response.arrayBuffer());
      if (compressed.length > 32 * 1024 * 1024) throw new Error("GitHub repository archive exceeds 32MiB");
      const parsed = parseRepositoryArchive(compressed);
      return {
        commit,
        paths: parsed.paths,
        files: parsed.files,
      };
    })();
    repoSnapshotCache.set(repo.canonical, cached);
  }
  return cached;
}

function dryRunWorkerFence(runId: string, workerId: string) {
  return sql`EXISTS (
    SELECT 1 FROM ranked_mint_runs AS dry_run
    WHERE dry_run.id = ${runId}
      AND dry_run.status = 'dry_running'
      AND dry_run.worker_id = ${workerId}
      AND dry_run.lease_until >= now()
  )`;
}

async function stageCandidate(candidate: typeof rankedMintCandidatesTable.$inferSelect, workerId?: string) {
  const repo = canonicalRepo(candidate.repoUrl);
  if (!repo) return skip(candidate, "Repository is not an owner/repo GitHub source", "skipped", workerId);
  try {
    const checking = await db.update(rankedMintCandidatesTable).set({
      status: "checking",
      aiStatus: "pending",
      reason: null,
      updatedAt: new Date(),
    }).where(and(
      eq(rankedMintCandidatesTable.id, candidate.id),
      ...(workerId ? [
        inArray(rankedMintCandidatesTable.status, ["discovered", "failed"]),
        dryRunWorkerFence(candidate.runId, workerId),
      ] : []),
    )).returning({ id: rankedMintCandidatesTable.id });
    if (workerId && checking.length === 0) {
      throw new RankedMintActionConflictError("Dry-run worker lost ownership before checking candidate");
    }
    const { commit, paths, files } = await getRepoSnapshot(repo);
    const path = selectSkillManifestPath(paths, candidate.skillPath);
    const file = path ? files.get(path) : null;
    if (!path || !file) return skip(candidate, "Exact SKILL.md was not found at the frozen commit", "skipped", workerId);
    const licenseResult = resolveLicenseForManifest(files, path);
    const sha = hashSkillContent(file);
    const identity = `${repo.canonical}:${path.toLowerCase()}`;
    const [duplicate, duplicateContent, existingContent] = await Promise.all([
      db.select({ id: rankedMintCandidatesTable.id }).from(rankedMintCandidatesTable)
        .where(and(eq(rankedMintCandidatesTable.sourceIdentity, identity), ne(rankedMintCandidatesTable.id, candidate.id))).limit(1),
      db.select({ id: rankedMintCandidatesTable.id }).from(rankedMintCandidatesTable)
        .where(and(eq(rankedMintCandidatesTable.contentSha256, sha), ne(rankedMintCandidatesTable.id, candidate.id))).limit(1),
      db.select({ id: skillsTable.skillId }).from(skillsTable)
        .where(and(
          sql`${skillsTable.meta}->>'contentSha256' = ${sha}`,
          inArray(skillsTable.mintStatus, ["minted", "claimed"]),
          isNotNull(skillsTable.tokenId),
        )).limit(1),
    ]);
    const canonicalSource = `${repo.canonical}/tree/${commit}/${path.replace(/\/?SKILL\.md$/i, "")}`.replace(/\/$/, "");
    const existingSkill = await db.select({ id: skillsTable.skillId }).from(skillsTable).where(eq(skillsTable.repoUrl, canonicalSource)).limit(1);
    if (duplicate.length || existingSkill.length) return skip(candidate, "Canonical source already imported", "skipped", workerId);
    if (duplicateContent.length || existingContent.length) return skip(candidate, "Identical Skill content already imported", "skipped", workerId);
    let vocabulary: string[];
    try {
      vocabulary = getMarketplaceTagVocabulary();
    } catch (error) {
      if (!(error instanceof TagVocabularyUnavailableError)) throw error;
      vocabulary = await refreshMarketplaceTagVocabulary("ranked mint worker warm-up");
    }
    const ai = await analyzeSkillContent(file, path, canonicalSource, vocabulary);
    const staged = await db.update(rankedMintCandidatesTable).set({
      repoUrl: canonicalSource, skillPath: path, sourceIdentity: identity, sourceCommit: commit, sourceFile: path,
      contentSha256: sha, license: licenseResult.license,
      licenseUrl: licenseResult.path ? `https://github.com/${repo.owner}/${repo.repo}/blob/${commit}/${licenseResult.path}` : null,
      aiMeta: ai as unknown as Record<string, unknown>, aiStatus: "complete", status: "staged",
      reason: licenseResult.reason, updatedAt: new Date(),
    }).where(and(
      eq(rankedMintCandidatesTable.id, candidate.id),
      ...(workerId ? [
        eq(rankedMintCandidatesTable.status, "checking"),
        dryRunWorkerFence(candidate.runId, workerId),
      ] : []),
    )).returning({ id: rankedMintCandidatesTable.id });
    if (workerId && staged.length === 0) {
      throw new RankedMintActionConflictError("Dry-run worker lost ownership before staging candidate");
    }
    if (licenseResult.reason) await addEvent(candidate.runId, "license_warning", licenseResult.reason, candidate.id);
  } catch (error) {
    if (error instanceof RankedMintActionConflictError) throw error;
    await skip(candidate, `Fail closed: ${error instanceof Error ? error.message : "source validation failed"}`, "failed", workerId);
  }
}
async function skip(
  candidate: typeof rankedMintCandidatesTable.$inferSelect,
  reason: string,
  status: "skipped" | "failed" = "skipped",
  workerId?: string,
) {
  const updated = await db.update(rankedMintCandidatesTable).set({
    status,
    reason,
    aiStatus: status === "failed" ? "failed" : "skipped",
    updatedAt: new Date(),
  }).where(and(
    eq(rankedMintCandidatesTable.id, candidate.id),
    ...(workerId ? [
      inArray(rankedMintCandidatesTable.status, ["discovered", "checking"]),
      dryRunWorkerFence(candidate.runId, workerId),
    ] : []),
  )).returning({ id: rankedMintCandidatesTable.id });
  if (workerId && updated.length === 0) {
    throw new RankedMintActionConflictError("Dry-run worker lost ownership before recording candidate result");
  }
  await addEvent(candidate.runId, status, reason, candidate.id);
}

async function renewDryRunLease(runId: string, workerId: string): Promise<boolean> {
  const [renewed] = await db.update(rankedMintRunsTable).set({
    leaseUntil: new Date(Date.now() + RANKED_MINT_DRY_RUN_LEASE_MS),
    updatedAt: new Date(),
  }).where(and(
    eq(rankedMintRunsTable.id, runId),
    eq(rankedMintRunsTable.status, "dry_running"),
    eq(rankedMintRunsTable.workerId, workerId),
    sql`${rankedMintRunsTable.leaseUntil} >= now()`,
  )).returning({ id: rankedMintRunsTable.id });
  return Boolean(renewed);
}

async function runDryRunWorker(runId: string, workerId: string, includeFailed: boolean) {
  const statuses = includeFailed ? ["discovered", "failed"] as const : ["discovered"] as const;
  const candidates = await db.select().from(rankedMintCandidatesTable).where(and(
    eq(rankedMintCandidatesTable.runId, runId),
    inArray(rankedMintCandidatesTable.status, statuses),
  )).orderBy(asc(rankedMintCandidatesTable.rank));
  try {
    for (const candidate of candidates) {
      if (!await renewDryRunLease(runId, workerId)) {
        throw new RankedMintActionConflictError("Dry-run lease is no longer owned by this worker");
      }
      let heartbeatFailed = false;
      const heartbeat = setInterval(() => {
        void renewDryRunLease(runId, workerId)
          .then(renewed => { if (!renewed) heartbeatFailed = true; })
          .catch(() => { heartbeatFailed = true; });
      }, RANKED_MINT_DRY_RUN_HEARTBEAT_MS);
      try {
        await stageCandidate(candidate, workerId);
      } finally {
        clearInterval(heartbeat);
      }
      if (heartbeatFailed || !await renewDryRunLease(runId, workerId)) {
        throw new RankedMintActionConflictError("Dry-run heartbeat failed or lease expired");
      }
    }
    const [completed] = await db.update(rankedMintRunsTable).set({
      status: "ready",
      workerId: null,
      leaseUntil: null,
      updatedAt: new Date(),
    }).where(and(
      eq(rankedMintRunsTable.id, runId),
      eq(rankedMintRunsTable.status, "dry_running"),
      eq(rankedMintRunsTable.workerId, workerId),
    )).returning({ id: rankedMintRunsTable.id });
    if (!completed) throw new RankedMintActionConflictError("Dry-run lease was lost before completion");
    await addEvent(runId, "dry_run_complete", `Checked ${candidates.length} candidates; no transactions were sent`);
    return getRun(runId);
  } catch (error) {
    if (!(error instanceof RankedMintActionConflictError)) {
      await db.update(rankedMintRunsTable).set({
        status: "failed",
        error: error instanceof Error ? error.message : "Dry run failed",
        workerId: null,
        leaseUntil: null,
        updatedAt: new Date(),
      }).where(and(
        eq(rankedMintRunsTable.id, runId),
        eq(rankedMintRunsTable.status, "dry_running"),
        eq(rankedMintRunsTable.workerId, workerId),
      ));
    }
    throw error;
  }
}

export async function dryRunRankedMint(runId: string) {
  const workerId = crypto.randomUUID();
  const leaseUntil = new Date(Date.now() + RANKED_MINT_DRY_RUN_LEASE_MS);
  const acquired = await db.execute(sql`
    UPDATE ranked_mint_runs
    SET status = 'dry_running', worker_id = ${workerId}, lease_until = ${leaseUntil},
        error = NULL, updated_at = now()
    WHERE id = ${runId}
      AND status IN ('pending', 'paused', 'ready', 'failed', 'completed')
    RETURNING id
  `);
  if (!(acquired as unknown as { rows?: unknown[] }).rows?.length) {
    throw new RankedMintActionConflictError("Run cannot start a dry run, or another worker already owns it");
  }
  return runDryRunWorker(runId, workerId, true);
}

export async function recoverRankedMintDryRun(runId: string) {
  const workerId = crypto.randomUUID();
  const leaseUntil = new Date(Date.now() + RANKED_MINT_DRY_RUN_LEASE_MS);
  const acquired = await db.execute(sql`
    UPDATE ranked_mint_runs
    SET worker_id = ${workerId}, lease_until = ${leaseUntil}, error = NULL, updated_at = now()
    WHERE id = ${runId}
      AND status = 'dry_running'
      AND (lease_until IS NULL OR lease_until < now())
    RETURNING id
  `);
  if (!(acquired as unknown as { rows?: unknown[] }).rows?.length) {
    throw new RankedMintActionConflictError("Dry run is active, already recovering, or is not recoverable");
  }
  const reset = await db.update(rankedMintCandidatesTable).set({
    status: "discovered",
    aiStatus: "pending",
    reason: null,
    updatedAt: new Date(),
  }).where(and(
    eq(rankedMintCandidatesTable.runId, runId),
    eq(rankedMintCandidatesTable.status, "checking"),
    dryRunWorkerFence(runId, workerId),
  )).returning({ id: rankedMintCandidatesTable.id });
  if (!await renewDryRunLease(runId, workerId)) {
    throw new RankedMintActionConflictError("Dry-run recovery lease expired before stale candidates were reset");
  }
  await addEvent(runId, "dry_run_recovered", `Recovered ${reset.length} stale checking candidate(s); completed results were preserved`);
  void runDryRunWorker(runId, workerId, false).catch(() => undefined);
  return getRankedMintDetail(runId);
}

async function refetchFrozen(candidate: typeof rankedMintCandidatesTable.$inferSelect): Promise<string> {
  const repo = canonicalRepo(candidate.repoUrl);
  if (!repo || !candidate.sourceCommit || !candidate.sourceFile || !candidate.contentSha256) throw new Error("Candidate lacks frozen source");
  const url = `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/${candidate.sourceCommit}/${candidate.sourceFile}`;
  const response = await fetch(url, { headers: { "User-Agent": "skillfun-ranked-mint" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Frozen source fetch returned ${response.status}`);
  const text = await response.text();
  if (!matchesFrozenSkillContent(text, candidate.contentSha256)) throw new Error("Frozen content verification failed");
  return text;
}

async function reserveAndClaimNextCandidate(runId: string, workerId: string) {
  const result = await db.execute(sql`
    WITH next_candidate AS (
      SELECT id FROM ranked_mint_candidates
      WHERE run_id = ${runId}
        AND status = 'staged'
      ORDER BY rank
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    ),
    reservation AS (
      UPDATE ranked_mint_runs
      SET reserved_wei = ((reserved_wei::numeric + ${ITEM_RESERVATION.toString()}::numeric))::text,
          updated_at = now()
      WHERE id = ${runId}
        AND status = 'running'
        AND worker_id = ${workerId}
        AND lease_until > now()
        AND EXISTS (SELECT 1 FROM next_candidate)
        AND (spent_wei::numeric + reserved_wei::numeric + ${ITEM_RESERVATION.toString()}::numeric)
            <= budget_limit_wei::numeric
      RETURNING id
    ),
    claimed AS (
      UPDATE ranked_mint_candidates
      SET status = CASE WHEN skill_uri IS NULL THEN 'uploading'::ranked_mint_candidate_status
                        ELSE 'minting'::ranked_mint_candidate_status END,
          updated_at = now()
      WHERE id = (SELECT id FROM next_candidate)
        AND status = 'staged'
        AND EXISTS (SELECT 1 FROM reservation)
      RETURNING id
    )
    SELECT id FROM claimed
  `);
  const id = (result as unknown as { rows?: Array<{ id: string }> }).rows?.[0]?.id;
  if (!id) return null;
  const [candidate] = await db.select().from(rankedMintCandidatesTable)
    .where(eq(rankedMintCandidatesTable.id, id)).limit(1);
  return candidate ?? null;
}

async function workerOwnsRun(runId: string, workerId: string): Promise<boolean> {
  const result = await db.execute(sql`
    SELECT 1
    FROM ranked_mint_runs
    WHERE id = ${runId}
      AND status = 'running'
      AND worker_id = ${workerId}
      AND lease_until > now()
    LIMIT 1
  `);
  return Boolean((result as unknown as { rows?: unknown[] }).rows?.length);
}

async function releaseUnstartedCandidate(
  runId: string,
  candidateId: string,
  expectedStatus: "uploading" | "minting",
) {
  await db.execute(sql`
    WITH released AS (
      UPDATE ranked_mint_candidates
      SET status = 'staged', reason = NULL, updated_at = now()
      WHERE id = ${candidateId}
        AND run_id = ${runId}
        AND status = ${expectedStatus}::ranked_mint_candidate_status
        AND tx_hash IS NULL
      RETURNING id
    )
    UPDATE ranked_mint_runs
    SET reserved_wei = GREATEST(0, reserved_wei::numeric - ${ITEM_RESERVATION.toString()}::numeric)::text,
        updated_at = now()
    WHERE id = ${runId}
      AND EXISTS (SELECT 1 FROM released)
  `);
}

async function settleUploadedCandidateForResume(runId: string, candidateId: string) {
  await db.execute(sql`
    WITH uploaded AS (
      SELECT id, spend_wei
      FROM ranked_mint_candidates
      WHERE id = ${candidateId}
        AND run_id = ${runId}
        AND status = 'minting'
        AND tx_hash IS NULL
        AND skill_uri IS NOT NULL
        AND root_hash IS NOT NULL
      FOR UPDATE
    ),
    released AS (
      UPDATE ranked_mint_candidates
      SET status = 'staged', reason = 'Storage confirmed; Mint not submitted and safe to resume',
          spend_wei = '0', updated_at = now()
      WHERE id = (SELECT id FROM uploaded)
      RETURNING id
    )
    UPDATE ranked_mint_runs
    SET spent_wei = ((spent_wei::numeric + COALESCE((SELECT spend_wei::numeric FROM uploaded), 0)))::text,
        reserved_wei = GREATEST(0, reserved_wei::numeric - ${ITEM_RESERVATION.toString()}::numeric)::text,
        updated_at = now()
    WHERE id = ${runId}
      AND EXISTS (SELECT 1 FROM released)
  `);
}

async function finalizeConfirmedCandidate(input: {
  runId: string;
  candidateId: string;
  skillId: string;
  tokenId: number;
  txHash: string | null;
  actualSpend: bigint;
}) {
  return db.transaction(async tx => {
    const [transitioned] = await tx.update(rankedMintCandidatesTable).set({
      status: "minted",
      tokenId: input.tokenId,
      txHash: input.txHash,
      spendWei: input.actualSpend.toString(),
      reason: sql`CASE
        WHEN ${rankedMintCandidatesTable.reason} LIKE 'License warning:%'
        THEN ${rankedMintCandidatesTable.reason}
        ELSE NULL
      END`,
      updatedAt: new Date(),
    }).where(and(
      eq(rankedMintCandidatesTable.id, input.candidateId),
      eq(rankedMintCandidatesTable.status, "minting"),
    )).returning({ id: rankedMintCandidatesTable.id });
    if (!transitioned) return false;

    await tx.update(skillsTable).set({
      mintStatus: "minted",
      tokenId: input.tokenId,
      updatedAt: new Date(),
    }).where(eq(skillsTable.skillId, input.skillId));
    await tx.execute(sql`
      UPDATE ranked_mint_runs
      SET spent_wei = ((spent_wei::numeric + ${input.actualSpend.toString()}::numeric))::text,
          reserved_wei = GREATEST(0, reserved_wei::numeric - ${ITEM_RESERVATION.toString()}::numeric)::text,
          updated_at = now()
      WHERE id = ${input.runId}
    `);
    return true;
  });
}

async function reconcileSubmittedMints(runId: string) {
  let reconciled = 0;
  const ambiguous = await db.select().from(rankedMintCandidatesTable)
    .where(and(eq(rankedMintCandidatesTable.runId, runId), eq(rankedMintCandidatesTable.status, "minting")));
  for (const candidate of ambiguous) {
    if (!candidate.skillId) continue;
    const [skill] = await db.select().from(skillsTable)
      .where(eq(skillsTable.skillId, candidate.skillId)).limit(1);
    let tokenId = skill?.tokenId ?? null;
    let actualSpend = BigInt(candidate.spendWei);
    if (tokenId === null && candidate.txHash) {
      const event = await getMintEventMetadata(candidate.txHash).catch(() => null);
      tokenId = event?.tokenId ?? null;
    }
    if (candidate.txHash) {
      const receipt = await getPublicClient().getTransactionReceipt({ hash: candidate.txHash as `0x${string}` }).catch(() => null);
      if (receipt) actualSpend += receipt.gasUsed * receipt.effectiveGasPrice;
    }
    if (tokenId === null) continue; // Ambiguous: never auto-resubmit.
    const applied = await finalizeConfirmedCandidate({
      runId,
      candidateId: candidate.id,
      skillId: candidate.skillId,
      tokenId,
      txHash: candidate.txHash,
      actualSpend,
    });
    if (!applied) continue;
    try {
      await indexConfirmedSkillMint({ skillId: candidate.skillId, tokenId, txHash: candidate.txHash });
    } catch (error) {
      // The confirmed chain/Skill state is authoritative. Indexing is an
      // idempotent projection and must never roll a confirmed Mint backwards.
      await addEvent(runId, "index_pending", error instanceof Error ? error.message : "Market indexing deferred", candidate.id);
    }
    await addEvent(runId, "mint_reconciled", candidate.txHash ?? `token ${tokenId}`, candidate.id);
    reconciled++;
  }
  return reconciled;
}

export async function reconcileRankedMintRun(runId: string) {
  const run = await getRun(runId);
  if (run.status === "running") {
    throw new RankedMintActionConflictError("Pause the active worker before manual reconciliation");
  }
  const reconciled = await reconcileSubmittedMints(runId);
  if (reconciled > 0 && run.status === "failed") {
    await db.update(rankedMintRunsTable).set({
      status: "paused",
      sampleCompletedAt: run.sampleCompletedAt ?? new Date(),
      error: `Recovered ${reconciled} confirmed Mint${reconciled === 1 ? "" : "s"}; review and continue when ready`,
      updatedAt: new Date(),
    }).where(and(eq(rankedMintRunsTable.id, runId), eq(rankedMintRunsTable.status, "failed")));
  }
  await addEvent(runId, "reconcile_complete", reconciled
    ? `Recovered ${reconciled} confirmed Mint${reconciled === 1 ? "" : "s"}`
    : "No newly confirmed transactions were found");
  return getRankedMintDetail(runId);
}

export async function executeRankedMint(runId: string, mode: "sample" | "continue" | "auto", requested = 1) {
  assertRankedMintLiveExecutionEnabled();
  const run = await getRun(runId);
  if (!isBatchMintSignerConfigured()) {
    throw new Error(
      "COMMUNITY_MINT_PRIVATE_KEY is required before live execution (or explicitly enable COMMUNITY_MINT_ALLOW_DEPLOYER_FALLBACK=true)",
    );
  }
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
  if (mode !== "sample" && !run.sampleCompletedAt) {
    const eligible = await db.select({ id: rankedMintCandidatesTable.id }).from(rankedMintCandidatesTable).where(and(eq(rankedMintCandidatesTable.runId, runId), eq(rankedMintCandidatesTable.status, "staged"))).limit(1);
    if (eligible.length) throw new RankedMintActionConflictError("A successful sample is required before continue");
  }
  if (!Number.isInteger(requested) || requested < 1) throw new Error("Batch size must be a positive integer");
  const take = Math.max(1, Math.min(requested, mode === "auto" ? run.limit : 100));
  const workerId = crypto.randomUUID();
  const leaseUntil = new Date(Date.now() + LEASE_MS);
  const expectedStatus = mode === "continue" ? "paused" : "ready";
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
    throw new RankedMintActionConflictError(`Run is not ${expectedStatus}, or another worker already owns it`);
  }
  await reconcileSubmittedMints(runId);
  let claimedCount = 0;
  for (; claimedCount < take; claimedCount++) {
    const fresh = await getRun(runId); if (fresh.status !== "running") break;
    if (fresh.workerId !== workerId) break;
    const [renewed] = await db.update(rankedMintRunsTable).set({ leaseUntil: new Date(Date.now() + LEASE_MS), updatedAt: new Date() })
      .where(and(
        eq(rankedMintRunsTable.id, runId),
        eq(rankedMintRunsTable.status, "running"),
        eq(rankedMintRunsTable.workerId, workerId),
      )).returning({ id: rankedMintRunsTable.id });
    if (!renewed) break;
    const candidate = await reserveAndClaimNextCandidate(runId, workerId);
    if (!candidate) {
      break;
    }
    try {
      // The uploader is a separate low-privilege wallet. Its measurable native
      // balance decrease is part of this run's hard budget, not an ignored fee.
      const storageBefore = await getPublicClient().getBalance({ address: storageAccount.address }).catch(() => null);
      const content = await refetchFrozen(candidate);
      if (!await workerOwnsRun(runId, workerId)) {
        await releaseUnstartedCandidate(runId, candidate.id, candidate.status as "uploading" | "minting");
        break;
      }
      const skillId = candidate.skillId ?? `sk_${nanoid()}`;
      let uri = candidate.skillUri, root = candidate.rootHash, aesKey = candidate.aesKey, txSeq = candidate.storageTxSeq;
      let storageSpend = BigInt(candidate.spendWei);
      if (!uri || !root) {
        const uploaded = await uploadSkillManifest({ skillId, repoUrl: candidate.repoUrl, name: candidate.skillName, ...(candidate.aiMeta as object) }, content);
        if (!uploaded.uploaded) throw new Error("Storage upload was not confirmed; refusing fallback hash");
        uri = uploaded.skillUri; root = uploaded.rootHash; aesKey = uploaded.aesKey; txSeq = uploaded.txSeq;
        // The candidate's skill_id is a foreign key. Persist the parent Skill
        // before recording the confirmed upload on the claimed candidate.
        await db.insert(skillsTable).values({
          skillId,
          repoUrl: candidate.repoUrl,
          manifestOwner: candidate.repoUrl,
          skillUri: uri,
          rootHash: root,
          aesKey,
          meta: { ...(candidate.aiMeta as object), rankedMintRunId: runId },
        }).onConflictDoNothing();
        // Keep the row exclusively claimed. It must never become claimable
        // between a confirmed upload and transaction submission.
        await db.update(rankedMintCandidatesTable).set({ skillId, skillUri: uri, rootHash: root, aesKey, storageTxSeq: txSeq, status: "minting", updatedAt: new Date() }).where(eq(rankedMintCandidatesTable.id, candidate.id));
        const storageAfter = await getPublicClient().getBalance({ address: storageAccount.address }).catch(() => null);
        storageSpend = storageBefore !== null && storageAfter !== null && storageBefore > storageAfter
          ? storageBefore - storageAfter : 0n;
        await db.update(rankedMintCandidatesTable).set({
          spendWei: storageSpend.toString(),
          updatedAt: new Date(),
        }).where(and(
          eq(rankedMintCandidatesTable.id, candidate.id),
          eq(rankedMintCandidatesTable.status, "minting"),
        ));
      }
      await db.insert(skillsTable).values({ skillId, repoUrl: candidate.repoUrl, manifestOwner: candidate.repoUrl, skillUri: uri, rootHash: root, aesKey, meta: { ...(candidate.aiMeta as object), rankedMintRunId: runId } }).onConflictDoNothing();
      await db.update(rankedMintCandidatesTable).set({ status: "minting", updatedAt: new Date() }).where(eq(rankedMintCandidatesTable.id, candidate.id));
      if (storageSpend >= ITEM_RESERVATION) {
        throw new Error("Storage cost consumed the complete per-item reservation; Mint was not submitted");
      }
      if (!await workerOwnsRun(runId, workerId)) {
        await settleUploadedCandidateForResume(runId, candidate.id);
        break;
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
      const finalized = await finalizeConfirmedCandidate({
        runId,
        candidateId: candidate.id,
        skillId,
        tokenId: mint.tokenId,
        txHash: mint.txHash,
        actualSpend,
      });
      if (!finalized) continue;
      try {
        await indexConfirmedSkillMint({ skillId, tokenId: mint.tokenId, txHash: mint.txHash });
      } catch (indexError) {
        await addEvent(runId, "index_pending", indexError instanceof Error ? indexError.message : "Market indexing deferred", candidate.id);
      }
      await addEvent(runId, "minted", mint.txHash, candidate.id).catch(() => undefined);
    } catch (error) {
      const [latest] = await db.select().from(rankedMintCandidatesTable)
        .where(eq(rankedMintCandidatesTable.id, candidate.id)).limit(1);
      // Once a row enters uploading/minting, the external side effect may have
      // happened even when persisting its receipt/hash failed. Never return
      // such a row to an automatically retryable state. The chain event
      // listener can reconcile it through the pre-persisted skill/rootHash.
      if (latest?.status === "minted") continue;
      const ambiguous = latest?.status === "minting" || latest?.status === "uploading";
      await db.update(rankedMintCandidatesTable).set({
        status: ambiguous ? latest!.status : "failed",
        reason: ambiguous
          ? `Automatic retry blocked pending reconciliation: ${error instanceof Error ? error.message : "operation interrupted"}`
          : error instanceof Error ? error.message : "mint failed",
        retryCount: candidate.retryCount + 1,
        updatedAt: new Date(),
      }).where(and(
        eq(rankedMintCandidatesTable.id, candidate.id),
        inArray(rankedMintCandidatesTable.status, ["uploading", "minting", "failed"]),
      ));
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
    const sampleSucceeded = minted.length > 0;
    await db.update(rankedMintRunsTable).set({
      status: sampleSucceeded ? "paused" : "failed",
      sampleCompletedAt: sampleSucceeded ? new Date() : null,
      error: sampleSucceeded ? `${take}-item sample completed; administrator approval is required before continuing` : "Sample did not produce a confirmed Mint",
      workerId: null,
      leaseUntil: null,
      updatedAt: new Date(),
    }).where(and(
      eq(rankedMintRunsTable.id, runId),
      eq(rankedMintRunsTable.status, "running"),
      eq(rankedMintRunsTable.workerId, workerId),
    ));
  } else {
    const ambiguous = await db.select({ id: rankedMintCandidatesTable.id }).from(rankedMintCandidatesTable)
      .where(and(eq(rankedMintCandidatesTable.runId, runId), inArray(rankedMintCandidatesTable.status, ["uploading", "minting"]))).limit(1);
    await db.update(rankedMintRunsTable).set({
      status: remaining.length || ambiguous.length ? "paused" : "completed",
      error: ambiguous.length ? "Paused pending reconciliation of an ambiguous external operation" : null,
      currentBatch: run.currentBatch + 1,
      workerId: null,
      leaseUntil: null,
      updatedAt: new Date(),
    }).where(and(
      eq(rankedMintRunsTable.id, runId),
      eq(rankedMintRunsTable.status, "running"),
      eq(rankedMintRunsTable.workerId, workerId),
    ));
  }
  return getRun(runId);
}
export async function pauseRankedMint(runId: string, reason = "Paused by administrator") {
  const [paused] = await db.update(rankedMintRunsTable).set({
    status: "paused", error: reason, workerId: null, leaseUntil: null, updatedAt: new Date(),
  }).where(and(
    eq(rankedMintRunsTable.id, runId),
    inArray(rankedMintRunsTable.status, ["ready", "running"]),
  )).returning({ id: rankedMintRunsTable.id });
  if (!paused) throw new RankedMintActionConflictError("Only a ready or running Run can be paused");
  await addEvent(runId, "paused", reason);
}
export async function retryRankedMintCandidate(runId: string, candidateId: string) {
  const [candidate] = await db.select().from(rankedMintCandidatesTable)
    .where(and(eq(rankedMintCandidatesTable.id, candidateId), eq(rankedMintCandidatesTable.runId, runId))).limit(1);
  if (!candidate) throw new Error("Ranked mint candidate not found");
  if (!["failed", "skipped"].includes(candidate.status)) throw new Error(`Cannot recheck ${candidate.status} candidate`);
  await db.update(rankedMintCandidatesTable).set({
    status: "discovered", reason: null, license: null, licenseUrl: null,
    updatedAt: new Date(),
  }).where(eq(rankedMintCandidatesTable.id, candidateId));
  await stageCandidate({ ...candidate, status: "discovered", reason: null, license: null, licenseUrl: null });
  return getRankedMintDetail(runId);
}
export async function setRankedMintCandidateFutureExclusion(input: {
  runId: string;
  candidateId: string;
  excluded: boolean;
  excludedBy: string;
}) {
  const [candidate] = await db.select().from(rankedMintCandidatesTable)
    .where(and(
      eq(rankedMintCandidatesTable.id, input.candidateId),
      eq(rankedMintCandidatesTable.runId, input.runId),
    )).limit(1);
  if (!candidate) throw new Error("Ranked mint candidate not found");
  if (input.excluded && !["failed", "skipped"].includes(candidate.status)) {
    throw new Error(`Cannot exclude ${candidate.status} candidate from future Runs`);
  }
  const identity = rankedCandidateExclusionIdentity(candidate);
  if (input.excluded && !identity) {
    throw new Error("Cannot exclude a candidate without an exact Skill path");
  }
  const [updated] = input.excluded
    ? await db.update(rankedMintCandidatesTable).set({
      excludeFutureRuns: true,
      excludedAt: new Date(),
      excludedBy: input.excludedBy.toLowerCase(),
      updatedAt: new Date(),
    }).where(and(
      eq(rankedMintCandidatesTable.id, input.candidateId),
      eq(rankedMintCandidatesTable.runId, input.runId),
      inArray(rankedMintCandidatesTable.status, ["failed", "skipped"]),
      eq(rankedMintCandidatesTable.excludeFutureRuns, false),
    )).returning({ id: rankedMintCandidatesTable.id })
    : await db.update(rankedMintCandidatesTable).set({
      excludeFutureRuns: false,
      excludedAt: null,
      excludedBy: null,
      updatedAt: new Date(),
    }).where(and(
      eq(rankedMintCandidatesTable.id, input.candidateId),
      eq(rankedMintCandidatesTable.runId, input.runId),
      eq(rankedMintCandidatesTable.excludeFutureRuns, true),
    )).returning({ id: rankedMintCandidatesTable.id });
  if (!updated) {
    throw new RankedMintActionConflictError(
      input.excluded
        ? "Candidate is no longer eligible for future Run exclusion"
        : "Candidate is not currently excluded from future Runs",
    );
  }
  await addEvent(
    input.runId,
    input.excluded ? "future_runs_excluded" : "future_runs_allowed",
    `${identity ?? candidate.sourceIdentity}; by ${input.excludedBy.toLowerCase()}`,
    input.candidateId,
  );
  return getRankedMintDetail(input.runId);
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
    reservedW0G: run.reservedWei,
    remainingW0G: (BigInt(run.budgetLimitWei) > BigInt(run.spentWei) + BigInt(run.reservedWei)
      ? BigInt(run.budgetLimitWei) - BigInt(run.spentWei) - BigInt(run.reservedWei)
      : 0n).toString(),
    error: run.error ?? undefined,
    dryRunRecoverable: isRankedMintDryRunRecoverable(run),
    leaseUntil: run.leaseUntil?.toISOString(),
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
      licenseUrl: c.licenseUrl ?? undefined,
      status: c.status, reason: c.reason ?? undefined, aiStatus: c.aiStatus,
      tokenId: c.tokenId ?? undefined, txHash: c.txHash ?? undefined,
      sourceIdentity: rankedCandidateExclusionIdentity(c) ?? c.sourceIdentity,
      excludeFutureRuns: c.excludeFutureRuns,
      excludedAt: c.excludedAt?.toISOString(),
      excludedBy: c.excludedBy ?? undefined,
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
  const limit = runs.reduce((sum, run) => sum + BigInt(run.budgetLimitWei), 0n);
  return {
    runs: details,
    signer: { configured: signer.configured && signer.lowPrivilege === true, address: signer.address, balance0G: signer.balance0G, detail: signer.detail },
    budget: { limitW0G: limit.toString(), spentW0G: spent.toString(), remainingW0G: (limit > spent ? limit - spent : 0n).toString() },
    execution: getRankedMintExecutionStatus(),
  };
}

export async function retryRankedMintRun(runId: string) {
  await db.update(rankedMintCandidatesTable).set({ status: "discovered", reason: null, updatedAt: new Date() })
    .where(and(eq(rankedMintCandidatesTable.runId, runId), inArray(rankedMintCandidatesTable.status, ["failed", "skipped"])));
  return dryRunRankedMint(runId);
}