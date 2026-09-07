import {
  pgTable,
  text,
  integer,
  timestamp,
  pgEnum,
  json,
  jsonb,
  boolean,
  bigint,
  varchar,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
export const mintStatusEnum = pgEnum("mint_status", [
  "pending",    // registered in DB, not yet on-chain
  "minting",    // tx submitted, waiting confirmation
  "minted",     // on-chain, held by contract (self-custody)
  "claimed",    // transferred to creator wallet
]);

export const reviewStatusEnum = pgEnum("review_status", [
  "pending",
  "approved",
  "rejected",
]);

export const claimStatusEnum = pgEnum("claim_status", [
  "pending",    // awaiting cold wallet Oracle update
  "approved",   // Oracle updated, user can now call claim()
  "rejected",   // rejected by platform
  "completed",  // user called claim() on-chain
]);

export const rankedMintRunStatusEnum = pgEnum("ranked_mint_run_status", [
  "pending",
  "dry_running",
  "ready",
  "running",
  "paused",
  "completed",
  "failed",
]);

export const rankedMintCandidateStatusEnum = pgEnum("ranked_mint_candidate_status", [
  "discovered",
  "checking",
  "staged",
  "uploading",
  "minting",
  "minted",
  "skipped",
  "failed",
]);

// ---------------------------------------------------------------------------
// skills
// ---------------------------------------------------------------------------
export const skillsTable = pgTable(
  "skills",
  {
    skillId:       text("skill_id").primaryKey(),             // sk_xxxxxxxxxxxxxxxxxxxx
    tokenId:       integer("token_id"),                       // null until minted on-chain
    repoUrl:       text("repo_url").notNull(),                // e.g. "alice/weather-skill"
    skillUri:      text("skill_uri"),                         // 0G Storage metadata URI
    rootHash:       text("root_hash"),                         // 0G Storage root hash (bytes32 hex)
    contentVersion: integer("content_version").notNull().default(1), // increments on each rootHash update
    manifestOwner: text("manifest_owner").notNull(),          // GitHub repo path (locked at mint)
    mintStatus:    mintStatusEnum("mint_status").notNull().default("pending"),
    reviewStatus:  reviewStatusEnum("review_status").notNull().default("pending"),
    ownerAddress:  text("owner_address"),                     // submitter's EVM address
    /** Per-skill AES-256-GCM key (hex, 32 bytes). Null for skills encrypted with the
     *  legacy platform-wide key (SESSION_SECRET). New skills always have a per-skill key. */
    aesKey:        text("aes_key"),
    meta:          jsonb("meta").$type<Record<string, unknown>>().default({}),
    /** Cached GitHub star count. Persists across server restarts; refreshed every hour on request. */
    githubStars:   integer("github_stars"),
    createdAt:     timestamp("created_at").notNull().defaultNow(),
    updatedAt:     timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("skills_token_id_unique").on(t.tokenId),
    index("skills_owner_idx").on(t.ownerAddress),
    index("skills_mint_status_idx").on(t.mintStatus),
    index("skills_market_created_idx").on(t.mintStatus, t.tokenId, t.createdAt),
    index("skills_tags_gin_idx").using("gin", sql`(${t.meta}->'tags')`),
    index("skills_search_gin_idx").using(
      "gin",
      sql`to_tsvector('simple', coalesce(${t.meta}->>'name', '') || ' ' || coalesce(${t.meta}->>'description', '') || ' ' || ${t.repoUrl})`,
    ),
  ]
);

export const insertSkillSchema = createInsertSchema(skillsTable).omit({
  createdAt: true,
  updatedAt: true,
});
export const selectSkillSchema = createSelectSchema(skillsTable);
export type InsertSkill = z.infer<typeof insertSkillSchema>;
export type Skill = typeof skillsTable.$inferSelect;

// ---------------------------------------------------------------------------
// skill_mint_records
// Durable projection of SkillNFT registrations. Chain remains the source of
// truth; this table makes leaderboard reads independent of per-token RPC calls.
// ---------------------------------------------------------------------------
export const skillMintRecordsTable = pgTable(
  "skill_mint_records",
  {
    tokenId:         integer("token_id").primaryKey(),
    skillId:         text("skill_id").references(() => skillsTable.skillId, { onDelete: "set null" }),
    minterAddress:   text("minter_address"),
    txHash:          text("tx_hash"),
    blockNumber:     bigint("block_number", { mode: "bigint" }),
    blockHash:       text("block_hash"),
    logIndex:        integer("log_index"),
    mintedAt:        timestamp("minted_at", { withTimezone: true }),
    marketEligible:  boolean("market_eligible").notNull().default(false),
    countedAt:       timestamp("counted_at", { withTimezone: true }),
    createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("skill_mint_tx_log_unique").on(t.txHash, t.logIndex),
    index("skill_mint_skill_idx").on(t.skillId),
    index("skill_mint_minter_idx").on(t.minterAddress),
    index("skill_mint_eligible_idx").on(t.marketEligible, t.countedAt),
    index("skill_mint_block_idx").on(t.blockNumber),
  ]
);

export type SkillMintRecord = typeof skillMintRecordsTable.$inferSelect;

// ---------------------------------------------------------------------------
// mint_leaderboard_totals
// One row per minter. Updated transactionally when an eligible Mint record is
// counted for the first time, so leaderboard reads are O(number of wallets).
// ---------------------------------------------------------------------------
export const mintLeaderboardTotalsTable = pgTable(
  "mint_leaderboard_totals",
  {
    walletAddress: text("wallet_address").primaryKey(),
    mintCount:     integer("mint_count").notNull().default(0),
    updatedAt:     timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("mint_leaderboard_rank_idx").on(t.mintCount.desc(), t.walletAddress),
  ]
);

export type MintLeaderboardTotal = typeof mintLeaderboardTotalsTable.$inferSelect;

// ---------------------------------------------------------------------------
// indexer_checkpoints
// Generic durable cursor used by chain-log and database reconciliation streams.
// ---------------------------------------------------------------------------
export const indexerCheckpointsTable = pgTable(
  "indexer_checkpoints",
  {
    streamId:        text("stream_id").primaryKey(),
    chainId:         integer("chain_id").notNull(),
    contractAddress: text("contract_address").notNull(),
    cursorValue:     bigint("cursor_value", { mode: "bigint" }).notNull(),
    updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  }
);

export type IndexerCheckpoint = typeof indexerCheckpointsTable.$inferSelect;

// ---------------------------------------------------------------------------
// ai_model_selections
// One durable model choice per 0G Router base URL. The saved model is reused
// until the Router explicitly reports it is unavailable.
// ---------------------------------------------------------------------------
export const aiModelSelectionsTable = pgTable(
  "ai_model_selections",
  {
    routerBaseUrl:   text("router_base_url").primaryKey(),
    modelId:         text("model_id").notNull(),
    promptPrice:     text("prompt_price"),
    completionPrice: text("completion_price"),
    validatedAt:     timestamp("validated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  }
);

export type AiModelSelection = typeof aiModelSelectionsTable.$inferSelect;

// ---------------------------------------------------------------------------
// ranked_mint_runs / ranked_mint_candidates / ranked_mint_events
// Durable state for the skills.sh Community-custody import pipeline.
// ---------------------------------------------------------------------------
export const rankedMintRunsTable = pgTable(
  "ranked_mint_runs",
  {
    id:               text("id").primaryKey(),
    source:           text("source").notNull().default("https://skills.sh/"),
    snapshotAt:       timestamp("snapshot_at", { withTimezone: true }),
    status:           rankedMintRunStatusEnum("status").notNull().default("pending"),
    limit:            integer("limit").notNull().default(1000),
    target:           integer("target").notNull().default(1000),
    batchSize:        integer("batch_size").notNull().default(100),
    currentBatch:     integer("current_batch").notNull().default(0),
    budgetLimitWei:   text("budget_limit_wei").notNull(),
    spentWei:         text("spent_wei").notNull().default("0"),
    reservedWei:      text("reserved_wei").notNull().default("0"),
    workerId:         text("worker_id"),
    leaseUntil:       timestamp("lease_until", { withTimezone: true }),
    sampleCompletedAt: timestamp("sample_completed_at", { withTimezone: true }),
    error:            text("error"),
    createdBy:        text("created_by").notNull(),
    createdAt:        timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:        timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ranked_mint_runs_status_idx").on(t.status),
    index("ranked_mint_runs_created_idx").on(t.createdAt),
  ],
);

export const rankedMintCandidatesTable = pgTable(
  "ranked_mint_candidates",
  {
    id:             text("id").primaryKey(),
    runId:          text("run_id").notNull().references(() => rankedMintRunsTable.id, { onDelete: "cascade" }),
    rank:           integer("rank").notNull(),
    skillName:      text("skill_name").notNull(),
    repoUrl:        text("repo_url").notNull(),
    skillPath:      text("skill_path").notNull(),
    sourceIdentity: text("source_identity").notNull(),
    skillsShUrl:    text("skills_sh_url").notNull(),
    installCount:   integer("install_count").notNull().default(0),
    sourceCommit:   text("source_commit"),
    sourceFile:     text("source_file"),
    contentSha256:  text("content_sha256"),
    license:        text("license"),
    licenseUrl:     text("license_url"),
    status:         rankedMintCandidateStatusEnum("status").notNull().default("discovered"),
    reason:         text("reason"),
    aiStatus:       text("ai_status").notNull().default("pending"),
    aiMeta:         jsonb("ai_meta").$type<Record<string, unknown>>().default({}),
    skillId:        text("skill_id").references(() => skillsTable.skillId, { onDelete: "set null" }),
    skillUri:       text("skill_uri"),
    rootHash:       text("root_hash"),
    aesKey:         text("aes_key"),
    storageTxSeq:   integer("storage_tx_seq"),
    tokenId:        integer("token_id"),
    txHash:         text("tx_hash"),
    spendWei:       text("spend_wei").notNull().default("0"),
    retryCount:     integer("retry_count").notNull().default(0),
    excludeFutureRuns: boolean("exclude_future_runs").notNull().default(false),
    excludedAt:     timestamp("excluded_at", { withTimezone: true }),
    excludedBy:     text("excluded_by"),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ranked_mint_candidate_run_identity_unique").on(t.runId, t.sourceIdentity),
    index("ranked_mint_candidate_run_rank_idx").on(t.runId, t.rank),
    index("ranked_mint_candidate_run_status_idx").on(t.runId, t.status),
  ],
);

export const rankedMintEventsTable = pgTable(
  "ranked_mint_events",
  {
    id:          text("id").primaryKey(),
    runId:       text("run_id").notNull().references(() => rankedMintRunsTable.id, { onDelete: "cascade" }),
    candidateId: text("candidate_id").references(() => rankedMintCandidatesTable.id, { onDelete: "set null" }),
    label:       text("label").notNull(),
    detail:      text("detail"),
    createdAt:   timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ranked_mint_events_run_created_idx").on(t.runId, t.createdAt),
  ],
);

export type RankedMintRun = typeof rankedMintRunsTable.$inferSelect;
export type RankedMintCandidate = typeof rankedMintCandidatesTable.$inferSelect;
export type RankedMintEvent = typeof rankedMintEventsTable.$inferSelect;

// ---------------------------------------------------------------------------
// session
// Managed at runtime by connect-pg-simple. Keeping its existing shape in the
// Drizzle schema prevents db:push from treating it as an orphaned table.
// ---------------------------------------------------------------------------
export const sessionTable = pgTable(
  "session",
  {
    sid:    varchar("sid").primaryKey(),
    sess:   json("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (t) => [
    index("IDX_session_expire").on(t.expire),
  ]
);

// ---------------------------------------------------------------------------
// bundles
// ---------------------------------------------------------------------------
export const bundlesTable = pgTable(
  "bundles",
  {
    bundleId:    text("bundle_id").primaryKey(),             // bd_xxxxxxxxxxxxxxxxxxxx
    subdomain:   text("subdomain").notNull(),                // e.g. "defi-tools"
    name:        text("name").notNull(),
    description: text("description"),
    workflow:    text("workflow"),                            // MCP orchestration playbook shown to agents on initialize
    ownerAddress: text("owner_address").notNull(),           // EVM address of bundle creator (= Curator wallet)
    /** x402 price in W0G wei that agents must transfer to ownerAddress per access.
     *  Null means free (no x402 payment required). */
    servicePrice: text("service_price"),
    meta:        jsonb("meta").$type<Record<string, unknown>>().default({}),
    createdAt:   timestamp("created_at").notNull().defaultNow(),
    updatedAt:   timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("bundles_subdomain_unique").on(t.subdomain),
    index("bundles_owner_idx").on(t.ownerAddress),
    index("bundles_created_idx").on(t.createdAt),
    index("bundles_tags_gin_idx").using("gin", sql`(${t.meta}->'tags')`),
    index("bundles_search_gin_idx").using(
      "gin",
      sql`to_tsvector('simple', ${t.name} || ' ' || coalesce(${t.description}, ''))`,
    ),
  ]
);

export const insertBundleSchema = createInsertSchema(bundlesTable).omit({
  createdAt: true,
  updatedAt: true,
});
export const selectBundleSchema = createSelectSchema(bundlesTable);
export type InsertBundle = z.infer<typeof insertBundleSchema>;
export type Bundle = typeof bundlesTable.$inferSelect;

// ---------------------------------------------------------------------------
// bundle_skills (join table with ordering)
// ---------------------------------------------------------------------------
export const bundleSkillsTable = pgTable(
  "bundle_skills",
  {
    bundleId:  text("bundle_id").notNull().references(() => bundlesTable.bundleId, { onDelete: "cascade" }),
    skillId:   text("skill_id").notNull().references(() => skillsTable.skillId, { onDelete: "cascade" }),
    position:  integer("position").notNull().default(0),
    addedAt:   timestamp("added_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("bundle_skills_pk").on(t.bundleId, t.skillId),
    index("bundle_skills_bundle_idx").on(t.bundleId),
    index("bundle_skills_skill_idx").on(t.skillId),
  ]
);

export type BundleSkill = typeof bundleSkillsTable.$inferSelect;

// ---------------------------------------------------------------------------
// pending_claims
// ---------------------------------------------------------------------------
export const pendingClaimsTable = pgTable(
  "pending_claims",
  {
    id:             text("id").primaryKey(),
    tokenId:        integer("token_id").notNull(),
    githubUsername: text("github_username").notNull(),
    walletAddress:  text("wallet_address").notNull(),
    status:         claimStatusEnum("status").notNull().default("pending"),
    txHash:         text("tx_hash"),
    createdAt:      timestamp("created_at").notNull().defaultNow(),
    updatedAt:      timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // One claim record per on-chain token. Enforces uniqueness atomically at
    // the DB level — concurrent insert attempts hit this constraint, making
    // the application-level duplicate check a fast-path optimisation only.
    uniqueIndex("pending_claims_token_unique").on(t.tokenId),
    index("pending_claims_wallet_idx").on(t.walletAddress),
    index("pending_claims_status_idx").on(t.status),
  ]
);

export type PendingClaim = typeof pendingClaimsTable.$inferSelect;

// ---------------------------------------------------------------------------
// github_verifications
// ---------------------------------------------------------------------------
export const githubVerificationsTable = pgTable(
  "github_verifications",
  {
    id:             text("id").primaryKey(),
    githubUsername: text("github_username").notNull(),
    evmAddress:     text("evm_address").notNull(),
    verifiedAt:     timestamp("verified_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("github_verifications_username_unique").on(t.githubUsername),
    index("github_verifications_evm_idx").on(t.evmAddress),
  ]
);

export type GithubVerification = typeof githubVerificationsTable.$inferSelect;

// ---------------------------------------------------------------------------
// payment_proofs  (MCP x402 — one proof per agent per skill version)
// ---------------------------------------------------------------------------
export const paymentProofsTable = pgTable(
  "payment_proofs",
  {
    token:          text("token").primaryKey(),                   // opaque 32-byte hex
    skillId:        text("skill_id").notNull().references(() => skillsTable.skillId, { onDelete: "cascade" }),
    contentVersion: integer("content_version").notNull(),         // skill.contentVersion at issuance
    agentWallet:    text("agent_wallet").notNull(),               // EVM address of the agent
    txHash:         text("tx_hash").notNull(),                    // on-chain tx; unique per (txHash, bundleId)
    /** Bundle the proof was issued for. Null on legacy records (pre-v5 x402 flow).
     *  Prevents cross-bundle replay: a proof issued for bundleA cannot be used on bundleB. */
    bundleId:       text("bundle_id"),
    issuedAt:       timestamp("issued_at").notNull().defaultNow(),
    expiresAt:      timestamp("expires_at"),                     // null = version-gated only
  },
  (t) => [
    index("payment_proofs_skill_idx").on(t.skillId),
    index("payment_proofs_wallet_idx").on(t.agentWallet),
    index("payment_proofs_bundle_idx").on(t.bundleId),
    // One (txHash, bundleId) pair can ever produce one proof
    // (prevents replaying the same payment across bundles or across versions)
    uniqueIndex("payment_proofs_tx_bundle_unique").on(t.txHash, t.bundleId),
  ]
);

export type PaymentProof = typeof paymentProofsTable.$inferSelect;

// ---------------------------------------------------------------------------
// invocation_logs  (one row per successful MCP tools/call — drives Invocations counter + Activity feed)
// ---------------------------------------------------------------------------
export const invocationLogsTable = pgTable(
  "invocation_logs",
  {
    id:          text("id").primaryKey(),                        // inv_xxxx
    skillId:     text("skill_id").notNull().references(() => skillsTable.skillId, { onDelete: "cascade" }),
    bundleId:    text("bundle_id").notNull(),
    agentWallet: text("agent_wallet").notNull(),                 // lowercased EVM address
    proofToken:  text("proof_token"),                            // null for legacy / free proofs
    calledAt:    timestamp("called_at").notNull().defaultNow(),
  },
  (t) => [
    index("invocation_logs_skill_idx").on(t.skillId),
    index("invocation_logs_bundle_idx").on(t.bundleId),
    index("invocation_logs_wallet_idx").on(t.agentWallet),
    index("invocation_logs_called_at_idx").on(t.calledAt),
  ]
);

export type InvocationLog = typeof invocationLogsTable.$inferSelect;

// ---------------------------------------------------------------------------
// curator_authorizations  (tracks who authorized which skill + epoch)
// ---------------------------------------------------------------------------
export const curatorAuthorizationsTable = pgTable(
  "curator_authorizations",
  {
    id:           text("id").primaryKey(),                      // ca_xxxx
    tokenId:      integer("token_id").notNull(),
    curatorWallet: text("curator_wallet").notNull(),            // lowercased EVM address
    authEpoch:    integer("auth_epoch").notNull().default(0),   // epoch at authorization time
    authorizedAt: timestamp("authorized_at").notNull().defaultNow(),
    revokedAt:    timestamp("revoked_at"),                      // set when AuthorizationsPurged fires
  },
  (t) => [
    uniqueIndex("curator_auth_token_wallet_unique").on(t.tokenId, t.curatorWallet),
    index("curator_auth_token_idx").on(t.tokenId),
    index("curator_auth_wallet_idx").on(t.curatorWallet),
  ]
);

export type CuratorAuthorization = typeof curatorAuthorizationsTable.$inferSelect;

// ---------------------------------------------------------------------------
// skill_content_cache  (server-side decrypted content cache)
// ---------------------------------------------------------------------------
export const skillContentCacheTable = pgTable(
  "skill_content_cache",
  {
    tokenId:        integer("token_id").primaryKey(),
    contentVersion: integer("content_version").notNull(),
    decryptedContent: text("decrypted_content").notNull(),
    cachedAt:       timestamp("cached_at").notNull().defaultNow(),
  }
);

export type SkillContentCache = typeof skillContentCacheTable.$inferSelect;
