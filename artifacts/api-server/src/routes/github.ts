/**
 * GET /api/github/skill-manifest?repo=owner/repo
 *
 * Fetches the skill definition file from a public GitHub repo.
 * Priority: skillfun.json → skill.md → README.md (first 3000 chars)
 *
 * Returns:
 *   { found, fileType, rawContent, parsed, githubUrl, warning? }
 */
import { Router, type Response } from "express";
import { apiError, ErrorCode } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import {
  AiModelUnavailableError,
  AiResponseFormatError,
  analyzeSkillContent,
} from "../services/ai.js";
import {
  GitHubManifestFetchError,
  githubFetchFailureFromStatus,
  githubUnavailableFromError,
} from "../services/github-fetch-errors.js";
import { getMarketplaceTagVocabulary, TagVocabularyUnavailableError } from "../services/tag-vocabulary.js";

const router = Router();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function fetchRaw(
  owner: string,
  repo: string,
  branch: string,
  filename: string,
  token?: string
): Promise<string | null> {
  const url = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filename}`;
  let rawFailure: GitHubManifestFetchError | null = null;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8_000),
      headers: { "Cache-Control": "no-cache" },
    });
    if (res.status === 200) return await res.text();
    if (res.status !== 404) rawFailure = githubFetchFailureFromStatus(res.status, "raw", res.headers);
  } catch (error) {
    rawFailure = githubUnavailableFromError(error, "raw");
  }

  // Private-repo fallback: use GitHub Contents API with OAuth token
  if (token) {
    try {
      const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filename}?ref=${branch}`;
      const apiRes = await fetch(apiUrl, {
        signal: AbortSignal.timeout(8_000),
        headers: {
          Authorization: `Bearer ${token}`,
          Accept:         "application/vnd.github.v3+json",
          "User-Agent":   "SkillFun/1.0",
          "Cache-Control": "no-cache",
        },
      });
      if (apiRes.status === 200) {
        const data = await apiRes.json() as { content?: string; encoding?: string };
        if (data.encoding === "base64" && data.content) {
          return Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
        }
      }
      if (apiRes.status !== 404) throw githubFetchFailureFromStatus(apiRes.status, "api", apiRes.headers);
    } catch (error) {
      if (error instanceof GitHubManifestFetchError) throw error;
      throw githubUnavailableFromError(error, "api");
    }
  }

  if (rawFailure) throw rawFailure;
  return null;
}

function parseSkillFunJson(raw: string): Record<string, unknown> | null {
  try { return JSON.parse(raw); } catch { return null; }
}

function parseSkillMd(raw: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  // YAML front-matter ---\n...\n---
  const fm = raw.match(/^---\s*\n([\s\S]*?)\n---/);
  if (fm) {
    for (const line of fm[1].split("\n")) {
      const m = line.match(/^([\w_-]+):\s*(.+)$/);
      if (!m) continue;
      const [, key, val] = m;
      if (val.startsWith("[") && val.endsWith("]")) {
        out[key] = val.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean);
      } else {
        out[key] = val.trim();
      }
    }
  }

  // Fallback: H1 as name
  if (!out.name) {
    const h1 = raw.match(/^#\s+(.+)$/m);
    if (h1) out.name = h1[1].trim();
  }
  // First non-heading paragraph as description
  if (!out.description) {
    for (const line of raw.split("\n")) {
      const t = line.trim();
      if (t && !t.startsWith("#") && !t.startsWith("---") && !t.startsWith("```") && !t.startsWith(">")) {
        out.description = t;
        break;
      }
    }
  }
  // Capabilities section
  if (!out.capabilities) {
    const sec = raw.match(/##\s+(?:capabilities?|tools?|functions?)[^\n]*\n([\s\S]*?)(?:\n##|$)/i);
    if (sec) {
      const caps = sec[1]
        .split("\n")
        .map((l) => l.replace(/^[-*•]\s*`?/, "").replace(/`.*/, "").trim())
        .filter((l) => l && !l.startsWith("#"));
      if (caps.length) out.capabilities = caps;
    }
  }
  return out;
}

function normalise(raw: Record<string, unknown>) {
  return {
    name:         typeof raw.name        === "string" ? raw.name        : undefined,
    description:  typeof raw.description === "string" ? raw.description : undefined,
    version:      typeof raw.version     === "string" ? raw.version     : undefined,
    category:     typeof raw.category    === "string" ? raw.category    : undefined,
    basePrice:    typeof raw.basePrice   === "number" ? raw.basePrice
                : typeof raw.base_price  === "number" ? raw.base_price
                : typeof raw.basePrice   === "string" ? (parseFloat(raw.basePrice) || undefined) : undefined,
    capabilities: Array.isArray(raw.capabilities) ? (raw.capabilities as string[]) : undefined,
    tags:         Array.isArray(raw.tags)          ? (raw.tags          as string[]) : undefined,
  };
}

// ---------------------------------------------------------------------------
// Parse a GitHub URL / slug into { owner, repo, branch, subpath }
//
// Handles all common formats:
//   owner/repo
//   owner/repo/tree/branch/path/to/dir
//   https://github.com/owner/repo/tree/branch/path/to/dir
// ---------------------------------------------------------------------------

interface ParsedRepo {
  owner:    string;
  repo:     string;
  branch:   string | null;   // explicit branch from URL, null = try main/master
  subpath:  string | null;   // subdirectory path within the repo
}

const SKILL_MANIFEST_FILES = ["skillfun.json", "skill.md", "SKILL.md", "Skill.md"] as const;
type SkillManifestFile = typeof SKILL_MANIFEST_FILES[number];

function isSkillManifestFile(value: unknown): value is SkillManifestFile {
  return typeof value === "string"
    && (SKILL_MANIFEST_FILES as readonly string[]).includes(value);
}

function parseRepoInput(raw: string): ParsedRepo | null {
  // Strip protocol + domain
  const clean = raw
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//, "")
    .replace(/\/$/, "");

  const parts = clean.split("/");
  if (parts.length < 2) return null;

  const owner    = parts[0];
  const repoName = parts[1];
  if (!owner || !repoName) return null;

  // /tree/<branch>[/<subpath>]
  if (parts[2] === "tree" && parts[3]) {
    const branch  = parts[3];
    const subpath = parts.slice(4).join("/") || null;
    return { owner, repo: repoName, branch, subpath };
  }

  // /blob/<branch>[/<file>]  — strip file, keep directory
  if (parts[2] === "blob" && parts[3]) {
    const branch  = parts[3];
    const fileParts = parts.slice(4);
    // Drop last segment if it looks like a file (has an extension)
    const dirParts = fileParts.length > 0 && fileParts[fileParts.length - 1].includes(".")
      ? fileParts.slice(0, -1)
      : fileParts;
    const subpath = dirParts.join("/") || null;
    return { owner, repo: repoName, branch, subpath };
  }

  return { owner, repo: repoName, branch: null, subpath: null };
}

// Fetch from a specific branch (no auto-fallback), with optional OAuth token for private repos
async function fetchRawBranch(
  owner: string, repo: string, branch: string, filepath: string, token?: string
): Promise<string | null> {
  return fetchRaw(owner, repo, branch, filepath, token);
}

interface GitHubManifest {
  found: boolean;
  fileType: string | null;
  rawContent: string | null;
  parsed: ReturnType<typeof normalise>;
  githubUrl: string;
  warning?: string;
  possiblyPrivate?: boolean;
}

function respondToManifestFetchError(res: Response, err: unknown): void {
  if (!(err instanceof GitHubManifestFetchError)) {
    logger.error({ err }, "github manifest lookup failed unexpectedly");
    apiError(res, ErrorCode.RPC_ERROR, "GitHub is temporarily unavailable. Please try again later.");
    return;
  }

  logger.warn({ kind: err.kind, message: err.message }, "github manifest lookup failed");
  if (err.kind === "authorization") {
    apiError(
      res,
      ErrorCode.UNAUTHORIZED,
      "GitHub access expired or lacks repository permission. Reconnect GitHub and try again.",
      undefined,
      { possiblyPrivate: true },
    );
    return;
  }
  if (err.kind === "rate_limited") {
    apiError(res, ErrorCode.RPC_ERROR, "GitHub is rate limiting manifest checks. Please wait a few minutes and try again.");
    return;
  }
  apiError(res, ErrorCode.RPC_ERROR, "GitHub is temporarily unavailable. Please try again later.");
}

/**
 * Fetch the same manifest shape used by the Create Skill screen. This is shared
 * by the browser GET and the server-side AI route so raw manifest content never
 * needs to cross the production edge in an AI POST request.
 */
export async function getSkillManifest(
  repoInput: string,
  token?: string,
  hasRepoScope = false,
): Promise<GitHubManifest | null> {
  const parsed = parseRepoInput(repoInput);
  if (!parsed) return null;

  const { owner, repo: repoName, branch: explicitBranch, subpath } = parsed;
  const branches = explicitBranch ? [explicitBranch] : ["main", "master"];
  const dirs = subpath ? [subpath, ""] : [""];
  const githubUrl = `https://github.com/${owner}/${repoName}`;

  async function tryFile(
    filename: string,
  ): Promise<{ content: string; branch: string; dir: string } | null> {
    for (const branch of branches) {
      for (const dir of dirs) {
        const filepath = dir ? `${dir}/${filename}` : filename;
        const content = await fetchRawBranch(owner, repoName, branch, filepath, token);
        if (content !== null) return { content, branch, dir };
      }
    }
    return null;
  }

  const jsonHit = await tryFile("skillfun.json");
  if (jsonHit) {
    const parsedJson = parseSkillFunJson(jsonHit.content);
    if (parsedJson) {
      const filepath = jsonHit.dir ? `${jsonHit.dir}/skillfun.json` : "skillfun.json";
      return {
        found: true,
        fileType: "skillfun.json",
        rawContent: jsonHit.content,
        parsed: normalise(parsedJson),
        githubUrl: `https://github.com/${owner}/${repoName}/blob/${jsonHit.branch}/${filepath}`,
      };
    }
  }

  for (const filename of SKILL_MANIFEST_FILES.slice(1)) {
    const hit = await tryFile(filename);
    if (hit) {
      const filepath = hit.dir ? `${hit.dir}/${filename}` : filename;
      return {
        found: true,
        fileType: filename,
        rawContent: hit.content,
        parsed: normalise(parseSkillMd(hit.content)),
        githubUrl: `https://github.com/${owner}/${repoName}/blob/${hit.branch}/${filepath}`,
      };
    }
  }

  let readmeFilename = "README.md";
  let readmeHit = await tryFile(readmeFilename);
  if (!readmeHit) {
    readmeFilename = "readme.md";
    readmeHit = await tryFile(readmeFilename);
  }
  if (readmeHit) {
    const snippet = readmeHit.content.slice(0, 3000);
    const filepath = readmeHit.dir ? `${readmeHit.dir}/${readmeFilename}` : readmeFilename;
    return {
      found: true,
      fileType: readmeFilename,
      rawContent: snippet,
      parsed: normalise(parseSkillMd(snippet)),
      githubUrl: `https://github.com/${owner}/${repoName}/blob/${readmeHit.branch}/${filepath}`,
      warning: "No skillfun.json or skill.md found — using README.md. Add a skillfun.json for best results.",
    };
  }

  return {
    found: false,
    fileType: null,
    rawContent: null,
    parsed: normalise({}),
    githubUrl,
    warning: "No skill manifest found. Fill in the form manually and add a skillfun.json to your repo.",
    possiblyPrivate: !token || !hasRepoScope,
  };
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

router.get("/github/skill-manifest", async (req, res) => {
  const { repo } = req.query as { repo?: string };

  if (!repo || !repo.includes("/")) {
    apiError(res, ErrorCode.INVALID_INPUT, "repo must be in 'owner/repo' format");
    return;
  }

  const token: string | undefined = req.session?.githubToken;
  let manifest: GitHubManifest | null;
  try {
    manifest = await getSkillManifest(
      repo,
      token,
      req.session?.githubTokenHasRepoScope ?? false,
    );
  } catch (err) {
    respondToManifestFetchError(res, err);
    return;
  }
  if (!manifest) {
    apiError(res, ErrorCode.INVALID_INPUT, "Could not parse owner/repo from input");
    return;
  }

  res.json(manifest);
});

// ---------------------------------------------------------------------------
// Simple per-IP rate limiter for the AI analyze endpoint
// 10 requests per 10-minute window per IP
// ---------------------------------------------------------------------------

interface RateBucket { count: number; resetAt: number }
const _rateBuckets = new Map<string, RateBucket>();
const AI_RATE_LIMIT  = 10;
const AI_RATE_WINDOW = 10 * 60 * 1_000; // 10 min in ms

/** Returns true if the request should be allowed, false if rate-limited. */
function allowAiRequest(ip: string): boolean {
  const now = Date.now();
  const bucket = _rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    _rateBuckets.set(ip, { count: 1, resetAt: now + AI_RATE_WINDOW });
    // Periodically prune expired buckets to prevent memory growth
    if (_rateBuckets.size > 10_000) {
      for (const [k, v] of _rateBuckets) {
        if (now > v.resetAt) _rateBuckets.delete(k);
      }
    }
    return true;
  }
  if (bucket.count >= AI_RATE_LIMIT) return false;
  bucket.count++;
  return true;
}

// ---------------------------------------------------------------------------
// POST /api/github/ai-analyze
// Body: { repo: string; fileType: string }
// Returns: { description, capabilities, tags, instructions }
//
// Protected by:
//   • Per-IP rate limit (10 req / 10 min)
//   • Raw manifest is fetched server-side after the browser submits only a repo reference
// ---------------------------------------------------------------------------

const MAX_RAW_BYTES = 50_000; // 50 KB hard cap

router.post("/github/ai-analyze", async (req, res) => {
  // ── Rate limit ────────────────────────────────────────────────────────────
  const ip = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0].trim()
    ?? req.socket.remoteAddress
    ?? "unknown";

  if (!allowAiRequest(ip)) {
    res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many AI analysis requests — please wait a few minutes." } });
    return;
  }

  // ── Input validation ──────────────────────────────────────────────────────
  const requestBody = req.body as Record<string, unknown>;
  const { repo, fileType } = requestBody;

  if (Object.hasOwn(requestBody, "rawContent")) {
    apiError(
      res,
      ErrorCode.INVALID_INPUT,
      "Send the repository reference only; raw Skill content is not accepted for AI analysis.",
    );
    return;
  }

  if (!repo || typeof repo !== "string" || !repo.includes("/")) {
    apiError(res, ErrorCode.INVALID_INPUT, "repo must be in 'owner/repo' format");
    return;
  }
  if (!isSkillManifestFile(fileType)) {
    apiError(
      res,
      ErrorCode.INVALID_INPUT,
      "AI analysis requires skillfun.json or skill.md; README.md fallback is not supported",
    );
    return;
  }

  // Fetch the verified manifest server-side. This avoids sending raw Skill
  // content through production edge filters, while retaining private-repo
  // access from the user's GitHub session.
  let manifest: GitHubManifest | null;
  try {
    manifest = await getSkillManifest(
      repo,
      req.session?.githubToken,
      req.session?.githubTokenHasRepoScope ?? false,
    );
  } catch (err) {
    respondToManifestFetchError(res, err);
    return;
  }
  if (!manifest) {
    apiError(res, ErrorCode.INVALID_INPUT, "Could not parse owner/repo from input");
    return;
  }
  if (!manifest.found || !manifest.rawContent || !isSkillManifestFile(manifest.fileType)) {
    if (manifest.possiblyPrivate) {
      apiError(
        res,
        ErrorCode.UNAUTHORIZED,
        "GitHub access is needed to re-read this private Skill manifest. Reconnect GitHub and try again.",
        undefined,
        { possiblyPrivate: true },
      );
      return;
    }
    apiError(res, ErrorCode.NOT_FOUND, "A supported skill.md or skillfun.json is required for AI analysis");
    return;
  }
  if (manifest.fileType !== fileType) {
    apiError(res, ErrorCode.CONFLICT, "The skill manifest changed. Refresh the repository and try AI analysis again.");
    return;
  }

  // ── Read the prepared marketplace vocabulary (never scan Skills per request)
  let existingDbTags: string[];
  try {
    existingDbTags = getMarketplaceTagVocabulary();
  } catch (err) {
    logger.error({ err }, "ai-analyze: tag vocabulary unavailable");
    const message = err instanceof TagVocabularyUnavailableError
      ? "Tag vocabulary is refreshing. Please try AI analysis again shortly."
      : "Tag vocabulary is unavailable. Please try AI analysis again shortly.";
    apiError(res, ErrorCode.INTERNAL, message);
    return;
  }

  // ── Call AI service ───────────────────────────────────────────────────────
  try {
    const result = await analyzeSkillContent(
      manifest.rawContent.slice(0, MAX_RAW_BYTES), // enforce cap server-side too
      manifest.fileType,
      repo,
      existingDbTags
    );
    res.json(result);
  } catch (err) {
    logger.error({ err, ip, fileType, repo }, "ai-analyze: upstream AI call failed");
    if (err instanceof AiModelUnavailableError) {
      apiError(
        res,
        ErrorCode.CONFIGURATION,
        "AI model configuration is unavailable. Please try again shortly.",
      );
      return;
    }
    if (err instanceof AiResponseFormatError) {
      apiError(res, ErrorCode.INTERNAL, "AI returned an incomplete analysis. Please try again.", 422);
      return;
    }
    apiError(res, ErrorCode.RPC_ERROR, "AI service is temporarily unavailable. Please try again later.");
  }
});

export default router;
