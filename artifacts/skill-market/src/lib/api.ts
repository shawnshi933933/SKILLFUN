/**
 * Typed BFF API client.
 * All chain reads go through /api — the frontend never calls an RPC directly.
 */

// ---------------------------------------------------------------------------
// Base
// ---------------------------------------------------------------------------
const API_BASE = "/api";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  // Destructure so `...restInit` never overrides the merged `headers` object.
  const { headers: extraHeaders, ...restInit } = init ?? {};
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    ...restInit,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const errBody = body as { error?: { message?: string; possiblyPrivate?: boolean } };
    const msg = errBody?.error?.message ?? res.statusText;
    const err = new Error(msg) as Error & { possiblyPrivate?: boolean };
    if (errBody?.error?.possiblyPrivate) err.possiblyPrivate = true;
    throw err;
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// Types (mirror lib/db schema)
// ---------------------------------------------------------------------------
export type MintStatus     = "pending" | "minting" | "minted" | "claimed";
export type ReviewStatus   = "pending" | "approved" | "rejected";
export type ClaimStatus    = "pending" | "approved" | "rejected" | "completed";

export interface DbSkill {
  skillId:       string;
  tokenId:       number | null;
  repoUrl:       string;
  skillUri:      string | null;
  rootHash:      string | null;
  manifestOwner: string;
  mintStatus:    MintStatus;
  reviewStatus:  ReviewStatus;
  ownerAddress:  string | null;
  meta:          Record<string, unknown>;
  createdAt:     string;
  updatedAt:     string;
  /** Number of bundles this skill is included in (server-computed) */
  bundleCount?:      number;
  invocationCount?:  number;
  /** GitHub repository star count, or null when GitHub data is unavailable */
  githubStars:  number | null;
  /** ISO timestamp of the last successful GitHub Stars fetch */
  githubStarsUpdatedAt: string | null;
  /** True when a failed or timed-out refresh fell back to the stored value */
  githubStarsCached?: boolean;
}

export interface DbBundle {
  bundleId:     string;
  subdomain:    string;
  name:         string;
  description:  string | null;
  /** Markdown describing how agents should use the skills in this bundle. */
  workflow:     string | null;
  ownerAddress: string;
  /** W0G wei (integer string) agents pay per proof. null = free. */
  servicePrice: string | null;
  meta:         Record<string, unknown>;
  createdAt:    string;
  updatedAt:    string;
  /** Joined from DB — real skill count (not from meta) */
  skillCount?:  number;
  /** Joined from DB — total invocations */
  invocations?: number;
}

export interface MarketListParams {
  page?: number;
  limit?: number;
  search?: string;
  tags?: string;
  sort?: "most_used" | "stars" | "bundles" | "newest" | "price";
  dir?: "asc" | "desc";
  encrypted?: boolean;
}

export interface PaginatedMarketResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export interface OnChainSkillData {
  tokenId:         number;
  manifestOwner:   string;
  intelligentData: unknown[];
  owner:           string | null;
  /** Address that called registerSkill() — available on V3 proxy, null for pre-V3 tokens */
  minter:          string | null;
}

export interface ChainBalance {
  address:     string;
  balanceWei:  string;
  balance0G: string;
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------
export interface CreateSkillInput {
  repoUrl:       string;   // "owner/repo"
  manifestOwner: string;   // same as repoUrl for community mint
  ownerAddress?: string;
  meta?: {
    name?:         string;
    description?:  string;
    instructions?: string;
    category?:     string;
    version?:      string;
    basePrice?:    number;
    capabilities?: string[];
    tags?:         string[];
  };
}

// Self-mint flow types
export interface PrepareMintInput {
  repoUrl:            string;
  ownerMode:          "mine" | "community";
  /** Raw file content fetched from GitHub (skill.md / skillfun.json). */
  skillFileContent?:  string;
  /** "skillfun.json" | "skill.md" | "README.md" */
  fileType?:          string;
  /** W0G price per invocation in wei (bigint as decimal string). e.g. "10000000000000000" = 0.01 W0G */
  basePriceWei?:      string;
  meta?: {
    name?:         string;
    description?:  string;
    instructions?: string;
    category?:     string;
    version?:      string;
    basePrice?:    number;
    capabilities?: string[];
    tags?:         string[];
  };
}

// GitHub manifest fetch
export interface GitHubManifestResult {
  found:       boolean;
  fileType:    string | null;
  rawContent:  string | null;
  parsed: {
    name?:         string;
    description?:  string;
    version?:      string;
    category?:     string;
    basePrice?:    number;
    capabilities?: string[];
    tags?:         string[];
  };
  githubUrl:        string;
  warning?:         string;
  /** True when the repo may be private and no repo-scope token is in the session */
  possiblyPrivate?: boolean;
}

export interface PrepareMintResponse {
  skillId:         string;
  rootHash:        string;
  skillUri:        string;
  manifestOwner:   string;
  skillNFTAddress: string;
  /** W0G ERC-20 contract address — needed for approve before invokeSkill */
  w0gAddress:      string;
  storage:         { uploaded: boolean };
}

export interface ConfirmMintResponse {
  skill:        DbSkill;
  onChainOwner: string;
}

export type DuplicateSkill = Pick<
  DbSkill,
  "skillId" | "tokenId" | "repoUrl" | "mintStatus" | "meta"
>;

export const skillsApi = {
  list: (params?: MarketListParams & { status?: MintStatus; owner?: string; repo?: string; tag?: string }) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value !== undefined && value !== "" && value !== false) query.set(key, String(value));
    }
    const queryString = query.toString();
    return apiFetch<{ skills: DbSkill[] } & PaginatedMarketResponse>(
      `/skills${queryString ? `?${queryString}` : ""}`,
    );
  },

  get: (id: string) =>
    apiFetch<{ skill: DbSkill; onChain: OnChainSkillData | null }>(`/skills/${id}`),

  checkDuplicate: (repo: string) =>
    apiFetch<{ duplicate: DuplicateSkill | null; canonicalIdentity: string }>(
      `/skills/check-duplicate?repo=${encodeURIComponent(repo)}`
    ),

  getBundles: (id: string) =>
    apiFetch<{ bundles: (DbBundle & { skillCount: number })[] }>(`/skills/${id}/bundles`),

  create: (input: CreateSkillInput) =>
    apiFetch<{ skill: DbSkill }>("/skills", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  /** Step 1 of self-mint: upload manifest (+ real skill file if fetched), create DB record */
  prepareMint: (input: PrepareMintInput, sigHeader: string) =>
    apiFetch<PrepareMintResponse>("/skills/prepare-mint", {
      method: "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify(input),
    }),

  /** Step 2 of self-mint: confirm tx landed, update DB to minted.
   *  No wallet signature required — skillId is unguessable, backend verifies
   *  ownership via on-chain ownerOf(tokenId). */
  confirmMint: (skillId: string, body: { tokenId: number; txHash: string }) =>
    apiFetch<ConfirmMintResponse>(`/skills/${skillId}/confirm-mint`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
};

// ---------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------

export interface AiAnalyzeResult {
  description:  string;
  capabilities: string[];
  tags:         string[];
  instructions: string;
}

export const githubApi = {
  /** Fetch skill manifest from a public GitHub repo (no auth required). */
  fetchSkillManifest: (repo: string) =>
    apiFetch<GitHubManifestResult>(
      `/github/skill-manifest?repo=${encodeURIComponent(repo)}`
    ),

  /** Analyze a server-fetched, verified Skill manifest with AI. */
  aiAnalyze: (body: { repo: string; fileType: string }) =>
    apiFetch<AiAnalyzeResult>("/github/ai-analyze", {
      method: "POST",
      body:   JSON.stringify(body),
    }),
};

// ---------------------------------------------------------------------------
// Payment proofs
// ---------------------------------------------------------------------------
/** Sensitive proof fields (token, txHash, full agentWallet) are never returned
 *  on public endpoints. This type represents only what analytics exposes. */
export interface ActivityEvent {
  skillId:           string;
  skillName:         string;
  /** Masked: 0x1234…5678 — full wallet is never exposed publicly */
  agentWalletMasked: string;
  contentVersion:    number;
  issuedAt:          string;
}

/** Full proof record — only returned to authenticated skill owners via /api/skills/:id/proofs */
export interface PaymentProof {
  token:          string;
  skillId:        string;
  contentVersion: number;
  agentWallet:    string;
  txHash:         string;
  issuedAt:       string;
  expiresAt:      string | null;
}

export interface SkillProofsResponse {
  proofs:      PaymentProof[];
  total:       number;
  page:        number;
  limit:       number;
  invocations: number;
  revenueW0G:  number;
}

export interface BundleSkillBreakdown {
  skillId:     string;
  skillName:   string;
  invocations: number;
  revenueW0G:  number;
}

export interface BundleAnalyticsResponse {
  invocations:    number;
  revenueW0G:     number;
  recentActivity: ActivityEvent[];
  skillBreakdown: BundleSkillBreakdown[];
}

// ---------------------------------------------------------------------------
// Bundles
// ---------------------------------------------------------------------------
export const bundlesApi = {
  list: (params?: MarketListParams) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value !== undefined && value !== "" && value !== false) query.set(key, String(value));
    }
    const queryString = query.toString();
    return apiFetch<{ bundles: DbBundle[] } & PaginatedMarketResponse>(
      `/bundles${queryString ? `?${queryString}` : ""}`,
    );
  },

  get: (id: string) =>
    apiFetch<{ bundle: DbBundle; skills: (DbSkill & { position: number })[] }>(`/bundles/${id}`),

  analytics: (id: string) =>
    apiFetch<BundleAnalyticsResponse>(`/bundles/${id}/analytics`),

  create: (
    body: {
      subdomain: string;
      name: string;
      description?: string;
      servicePrice?: string | null;
      meta?: Record<string, unknown>;
    },
    sigHeader: string,
  ) =>
    apiFetch<{ bundle: DbBundle }>("/bundles", {
      method: "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify(body),
    }),

  update: (
    bundleId: string,
    body: { name?: string; description?: string; servicePrice?: string | null; workflow?: string },
    sigHeader: string,
  ) =>
    apiFetch<{ bundle: DbBundle }>(`/bundles/${bundleId}`, {
      method: "PUT",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify(body),
    }),

  updateSkills: (bundleId: string, skillIds: string[], sigHeader: string) =>
    apiFetch<{ success: boolean; count: number }>(`/bundles/${bundleId}/skills`, {
      method: "PUT",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify({ skillIds }),
    }),
};

export interface SkillStatsResponse {
  skillId:      string;
  invocations:  number;
  revenueW0G:   number;
  /** On-chain basePrice in W0G wei, as decimal string. Present when skill is minted. */
  basePriceWei?: string;
}

// ---------------------------------------------------------------------------
// Skills (proofs — owner-only)
// ---------------------------------------------------------------------------
export const proofsApi = {
  list: (skillId: string, sigHeader: string, page = 1, limit = 20) =>
    apiFetch<SkillProofsResponse>(`/skills/${skillId}/proofs?page=${page}&limit=${limit}`, {
      headers: { "X-Wallet-Signature": sigHeader },
    }),

  stats: (skillId: string) =>
    apiFetch<SkillStatsResponse>(`/skills/${skillId}/stats`),
};

// ---------------------------------------------------------------------------
// Platform stats (landing page)
// ---------------------------------------------------------------------------
export interface PlatformStats {
  totalSkills:      number;
  totalBundles:     number;
  totalInvocations: number;
  cachedAt:         number;
}

export const statsApi = {
  get: () => apiFetch<PlatformStats>("/stats"),
  marketTags: () => apiFetch<{
    skillTags: { tag: string; count: number }[];
    bundleTags: { tag: string; count: number }[];
  }>("/market/tags"),
};

export interface LeaderboardEntry {
  rank:      number;
  wallet:    string;
  mintCount: number;
}

export interface LeaderboardResponse {
  entries:      LeaderboardEntry[];
  totalMints:   number;
  totalMinters: number;
  unresolved:   number;
  limit:        number;
  offset:       number;
  hasMore:      boolean;
  cachedAt:     number;
}

export const leaderboardApi = {
  get: (params: { limit?: number; offset?: number } = {}) => {
    const query = new URLSearchParams({
      limit: String(params.limit ?? 100),
      offset: String(params.offset ?? 0),
    });
    return apiFetch<LeaderboardResponse>(`/leaderboard?${query}`);
  },
};

// ---------------------------------------------------------------------------
// Chain reads (BFF — no direct RPC from frontend)
// ---------------------------------------------------------------------------
export const chainApi = {
  skill: (tokenId: number) =>
    apiFetch<OnChainSkillData>(`/chain/skill/${tokenId}`),

  balance: (address: string) =>
    apiFetch<ChainBalance>(`/chain/balance/${address}`),

  oracle: (tokenId: number) =>
    apiFetch<{ tokenId: number; verifiedOwner: string }>(`/chain/oracle/${tokenId}`),
};

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export const authApi = {
  challenge: () => apiFetch<{ nonce: string }>("/auth/challenge"),
  me: () =>
    apiFetch<{ authenticated: boolean; githubUsername?: string; evmAddress?: string }>("/auth/me"),
  linkWallet: (sigHeader: string) =>
    apiFetch<{ success: boolean; evmAddress: string }>("/auth/link-wallet", {
      method: "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify({}),
    }),
};

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------
export interface DbClaim {
  id:             string;
  tokenId:        number;
  githubUsername: string;
  walletAddress:  string;
  status:         ClaimStatus;
  txHash:         string | null;
  createdAt:      string;
  updatedAt:      string;
}

export const claimsApi = {
  submit: (tokenId: number, sigHeader: string) =>
    apiFetch<{ claim: DbClaim }>("/claims", {
      method: "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify({ tokenId }),
    }),
  mine: () => apiFetch<{ claims: DbClaim[] }>("/claims/mine"),
  complete: (claimId: string, txHash: string, sigHeader: string) =>
    apiFetch<{ claim: DbClaim }>(`/claims/${claimId}/complete`, {
      method: "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify({ txHash }),
    }),
};

// ---------------------------------------------------------------------------
// Curator authorizations
// ---------------------------------------------------------------------------

export type AuthStatus = "active" | "needs_reauth" | "revoked" | "pending";

export interface CuratorAuthorization {
  tokenId:        number;
  skillId:        string;
  skillName:      string;
  repoUrl:        string;
  ownerAddress:   string | null;
  /** Live on-chain NFT owner — null means unclaimed */
  nftOwner:       string | null;
  /** true if the NFT is held by a real wallet (not SkillNFT contract) */
  isClaimed:      boolean;
  /** On-chain basePrice in W0G wei, as decimal string */
  basePrice:      string;
  authorizedAt:   string | null;
  revokedAt:      string | null;
  storedEpoch:    number | null;
  onChainEpoch:   number;
  isAuthorized:   boolean;
  status:         AuthStatus;
  contentVersion: number;
  bundleIds:      string[];
}

export interface CuratorAuthorizationsResponse {
  authorizations: CuratorAuthorization[];
  curatorWallet:  string;
}

export interface PrepareSyncResponse {
  skillId:        string;
  rootHash:       string | null;
  skillUri?:      string;
  contentVersion: number;
  curatorsMarked?: number;
  noChange:       boolean;
  message?:       string;
}

export const curatorApi = {
  listAuthorizations: (wallet: string) =>
    apiFetch<CuratorAuthorizationsResponse>(
      `/curator/authorizations?wallet=${encodeURIComponent(wallet)}`
    ),

  getAuthorizationStatus: (tokenId: number, wallet: string) =>
    apiFetch<CuratorAuthorization & { status: AuthStatus }>(
      `/curator/authorizations/${tokenId}/status?wallet=${encodeURIComponent(wallet)}`
    ),

  /** Delete a bundle (owner only). Cascades to skills list and payment proofs. */
  deleteBundle: (bundleId: string, sigHeader: string) =>
    apiFetch<{ success: boolean }>(`/bundles/${bundleId}`, {
      method:  "DELETE",
      headers: { "X-Wallet-Signature": sigHeader },
    }),

  /**
   * Curator-triggered content sync for an unclaimed skill.
   * Fetches latest GitHub content, uploads to 0G Storage, updates DB.
   * Returns the new rootHash — the curator's wallet must then call
   * authorizedUpdateDataHash(tokenId, rootHash, 0) on-chain.
   */
  prepareSync: (skillId: string, sigHeader: string) =>
    apiFetch<PrepareSyncResponse>(`/skills/${skillId}/prepare-sync`, {
      method:  "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body:    JSON.stringify({}),
    }),
};

// ---------------------------------------------------------------------------
// Creator skill management
// ---------------------------------------------------------------------------

export interface CreatorSkill {
  skillId:        string;
  tokenId:        number;
  repoUrl:        string;
  skillName:      string;
  mintStatus:     string;
  contentVersion: number;
  rootHash:       string | null;
  /** On-chain base price in W0G wei (decimal string) */
  basePrice:      string;
  isOwner:        boolean;
  nftOwner:       string | null;
  isClaimed:      boolean;
  meta:           Record<string, unknown>;
}

export interface SkillCuratorEntry {
  curatorWallet: string;
  authorizedAt:  string | null;
  revokedAt:     string | null;
  isActive:      boolean;
}

export interface SkillAuthorizationsResponse {
  curators:     SkillCuratorEntry[];
  activeCount:  number;
  revokedCount: number;
}

export const creatorApi = {
  /** List all minted Skill NFTs currently owned by the given wallet (live on-chain check). */
  listOwned: (wallet: string) =>
    apiFetch<{ skills: CreatorSkill[]; wallet: string }>(
      `/creator/skills?wallet=${encodeURIComponent(wallet)}`
    ),

  /** List curators who authorized a given skill (from curator_authorizations). */
  listAuthorizations: (skillId: string) =>
    apiFetch<SkillAuthorizationsResponse>(
      `/creator/skills/${encodeURIComponent(skillId)}/authorizations`
    ),

  /**
   * Update user-editable metadata fields (name, description, category, etc.)
   * without touching 0G Storage or on-chain data.
   * Requires an EIP-712 wallet signature with action "update-skill".
   */
  updateMeta: (
    skillId:   string,
    meta:      Record<string, unknown>,
    sigHeader: string,
  ) =>
    apiFetch<{ skill: Record<string, unknown> }>(`/skills/${skillId}`, {
      method:  "PATCH",
      headers: { "X-Wallet-Signature": sigHeader },
      body:    JSON.stringify({ meta }),
    }),

  /**
   * Sync skill content from GitHub (fromGithub: true) or upload provided content.
   * Uploads to 0G Storage, increments contentVersion in DB,
   * and marks curator_authorizations for this tokenId as needs_reauth.
   * Returns the new rootHash — the caller must then submit updateDataHash on-chain.
   */
  updateContent: (
    skillId:   string,
    options:   { fromGithub: true } | { fromGithub?: false; content: string },
    sigHeader: string,
  ) =>
    apiFetch<{
      newRootHash?:      string;
      newSkillUri?:      string;
      newContentVersion?: number;
      curatorsMarked?:   number;
      noChange?:         boolean;
      message?:          string;
      rootHash?:         string;
    }>(`/skills/${skillId}/update-content`, {
      method:  "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body:    JSON.stringify(options),
    }),

  /**
   * Re-analyze the skill's cached content with AI and save new tags + capabilities.
   * Owner-only. Returns { tags, capabilities }.
   */
  aiReAnalyze: (skillId: string, sigHeader: string) =>
    apiFetch<{ tags: string[]; capabilities: string[] }>(`/skills/${skillId}/ai-re-analyze`, {
      method:  "POST",
      headers: { "X-Wallet-Signature": sigHeader },
    }),
};

// ---------------------------------------------------------------------------
// Admin (deployer-wallet only)
// ---------------------------------------------------------------------------
export const adminApi = {
  overview: (sigHeader: string) =>
    apiFetch<AdminOverview>("/admin/overview", {
      headers: { "X-Wallet-Signature": sigHeader },
    }),

  refreshAiRuntime: (sigHeader: string) =>
    apiFetch<{ ai: AdminOverview["ai"] }>("/admin/ai/refresh", {
      method: "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify({}),
    }),

  validateStorage: (sigHeader: string) =>
    apiFetch<{ storage: AdminOverview["storage"]; checkedAt: string }>("/admin/storage/validate", {
      method: "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify({}),
    }),

  mintSkill: (skillId: string, sigHeader: string, overrides?: Record<string, unknown>) =>
    apiFetch<{ skill: DbSkill; storage: { uploaded: boolean; rootHash: string } }>(
      `/admin/skills/${skillId}/mint`,
      {
        method: "POST",
        headers: { "X-Wallet-Signature": sigHeader },
        body: JSON.stringify(overrides ?? {}),
      }
    ),

  listSkills: (sigHeader: string) =>
    apiFetch<{ skills: DbSkill[] }>("/admin/skills", {
      headers: { "X-Wallet-Signature": sigHeader },
    }),

  /** List all pending Skill claims (deployer only). */
  listClaims: (sigHeader: string) =>
    apiFetch<{ claims: DbClaim[] }>("/claims/pending", {
      headers: { "X-Wallet-Signature": sigHeader },
    }),

  /** Approve or reject a claim (deployer only). */
  updateClaim: (claimId: string, status: "approved" | "rejected", sigHeader: string) =>
    apiFetch<{ claim: DbClaim }>(`/claims/${claimId}`, {
      method: "PATCH",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify({ status }),
    }),

  /** Fetch public platform role configuration. */
  getConfig: () =>
    apiFetch<{
      deployerAddress: string;
      adminAddress: string;
      oracleOwnerAddress: string;
      oracleAddress: string;
      serverAdminSignerConfigured: boolean;
      storageUploaderConfigured: boolean;
    }>("/admin/config"),

  /**
   * List every unique tag across ALL skills and bundles (no status/limit filter).
   * Deployer-wallet only.
   */
  listTags: (sigHeader: string) =>
    apiFetch<{ tags: { tag: string; skillCount: number; bundleCount: number; total: number }[] }>(
      "/admin/tags",
      { headers: { "X-Wallet-Signature": sigHeader } }
    ),

  /**
   * Merge one or more tags into a single canonical name across all Skills and Bundles.
   * Deployer-wallet only. Returns counts of updated rows.
   */
  mergeTags: (fromTags: string[], toTag: string, sigHeader: string) =>
    apiFetch<{ updatedSkills: number; updatedBundles: number }>("/admin/tags/merge", {
      method: "POST",
      headers: { "X-Wallet-Signature": sigHeader },
      body: JSON.stringify({ fromTags, toTag }),
    }),
};

export interface AdminOverview {
  role: "oracle_owner" | "skill_nft_owner" | "platform_admin" | "oracle_operator" | "read_only";
  network: { chainId: number; name: string; healthy: boolean };
  contracts: {
    oracleAddress: string;
    oracleOwner: string | null;
    skillNftAddress: string | null;
    skillNftOwner: string | null;
  };
  counts: { skills: number; bundles: number; pendingClaims: number };
  governance: { serverAdminSignerConfigured: boolean };
  storage: {
    configured: boolean;
    address: string | null;
    source: "STORAGE_UPLOADER_PRIVATE_KEY" | "DEPLOYER_PRIVATE_KEY" | null;
    usesLegacyFallback: boolean;
    uploadOnly: boolean | null;
    detail: string;
    profileSwitchingAvailable: boolean;
  };
  ai: {
    routerBaseUrl: string;
    source: "explicit" | "automatic" | "unavailable";
    modelId: string | null;
    validatedAt: string | null;
    status: "ready" | "needs_verification";
  };
  refreshedAt: string;
}

// ---------------------------------------------------------------------------
// Ranked Mint (Admin)
// ---------------------------------------------------------------------------
export type RankedRunStatus = "pending" | "dry_running" | "ready" | "running" | "paused" | "completed" | "failed";

export interface RankedMintRunSummary {
  id: string;
  status: RankedRunStatus;
  source: string;
  limit: number;
  target: number;
  eligible: number;
  staged: number;
  minted: number;
  failed: number;
  skipped: number;
  currentBatch: number;
  batchSize: number;
  budgetLimitW0G: string;
  spentW0G: string;
  reservedW0G: string;
  remainingW0G: string;
  error?: string;
  dryRunRecoverable: boolean;
  leaseUntil?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RankedMintCandidate {
  id: string;
  rank: number;
  skillName: string;
  repoUrl: string;
  skillPath: string;
  installCount: number;
  license: string;
  licenseUrl?: string;
  status: string;
  reason?: string;
  aiStatus: string;
  tokenId?: number;
  txHash?: string;
  sourceIdentity: string;
  excludeFutureRuns: boolean;
  excludedAt?: string;
  excludedBy?: string;
}

export interface RankedMintEvent {
  at: string;
  label: string;
  detail?: string;
}

export interface RankedMintRunDetail extends RankedMintRunSummary {
  candidates: RankedMintCandidate[];
  events: RankedMintEvent[];
}

export interface RankedMintOverview {
  runs: RankedMintRunSummary[];
  signer: {
    configured: boolean;
    address: string | null;
    balance0G: string | null;
  };
  budget: {
    limitW0G: string;
    spentW0G: string;
    remainingW0G: string;
  };
  execution: {
    enabled: boolean;
    environment: "production" | "development";
    detail: string;
  };
}

export const rankedMintApi = {
  sessionStatus: () =>
    apiFetch<{ authorized: boolean; walletAddress: string | null; expiresAt: string | null }>("/admin/ranked-mint/session"),
  authorizeSession: (sigHeader: string) =>
    apiFetch<{ authorized: boolean; walletAddress: string; expiresAt: string }>("/admin/ranked-mint/session", {
      method: "POST",
      headers: { "X-Wallet-Signature": sigHeader },
    }),
  overview: () =>
    apiFetch<RankedMintOverview>("/admin/ranked-mint/overview"),
  createRun: (limit: number, budgetW0G: string) =>
    apiFetch<{ run: RankedMintRunSummary }>("/admin/ranked-mint/runs", {
      method: "POST",
      body: JSON.stringify({ limit, budgetW0G }),
    }),
  getRun: (id: string) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}`),
  dryRun: (id: string) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/dry-run`, { method: "POST" }),
  recoverDryRun: (id: string) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/dry-run/recover`, { method: "POST" }),
  startSample: (id: string, sampleSize = 1) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/start-sample`, {
      method: "POST",
      body: JSON.stringify({ sampleSize }),
    }),
  startRun: (id: string) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/start`, { method: "POST" }),
  continueRun: (id: string, batchSize = 10) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/continue`, {
      method: "POST",
      body: JSON.stringify({ batchSize }),
    }),
  pauseRun: (id: string) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/pause`, { method: "POST" }),
  retryRun: (id: string) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/retry`, { method: "POST" }),
  reconcileRun: (id: string) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/reconcile`, { method: "POST" }),
  retryCandidate: (id: string, candidateId: string) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/candidates/${candidateId}/retry`, {
      method: "POST",
    }),
  setCandidateFutureExclusion: (id: string, candidateId: string, excluded: boolean) =>
    apiFetch<{ run: RankedMintRunDetail }>(`/admin/ranked-mint/runs/${id}/candidates/${candidateId}/future-exclusion`, {
      method: "PATCH",
      body: JSON.stringify({ excluded }),
    }),
  downloadReport: async (id: string) => {
    const res = await fetch(`${API_BASE}/admin/ranked-mint/runs/${id}/report?format=csv`, {
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to download report");
    return res.blob();
  },
};
