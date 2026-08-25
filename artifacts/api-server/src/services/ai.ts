/**
 * AI analysis service — uses 0G Router API (OpenAI-compatible).
 * Analyzes raw skill.md / README.md content and returns structured metadata.
 *
 * Base URL : ZEROG_AI_BASE_URL   (default: https://router-api.0g.ai/v1)
 * API key  : ZEROG_AI_API_KEY
 * Model    : ZEROG_AI_MODEL      (optional preferred model; otherwise discovered from /models)
 *
 * Docs: https://docs.0g.ai/developer-hub/building-on-0g/compute-network/router/quickstart
 */
import OpenAI from "openai";
import { logger } from "../lib/logger.js";
import {
  AiResponseFormatError,
  parseSkillAnalysisResponse,
} from "./ai-response.js";
import {
  extractModelIds,
  isModelSelectionError,
  rankAvailableModels,
  selectAvailableModel,
} from "./ai-models.js";

export { AiResponseFormatError } from "./ai-response.js";

const MODEL_DISCOVERY_TTL_MS = 5 * 60 * 1_000;
const MAX_MODEL_PERMISSION_ATTEMPTS = 6;
interface ModelDiscoveryCache {
  baseURL: string;
  modelIds: string[];
  expiresAt: number;
}

let modelDiscoveryCache: ModelDiscoveryCache | null = null;
let selectedModelCache: { baseURL: string; model: string; expiresAt: number } | null = null;

export class AiModelUnavailableError extends Error {
  constructor(message = "No chat-capable AI model is available from the 0G Router") {
    super(message);
    this.name = "AiModelUnavailableError";
  }
}

function getBaseURL(): string {
  const raw = (process.env.ZEROG_AI_BASE_URL ?? "https://router-api.0g.ai/v1").replace(/\/+$/, "");
  return raw.endsWith("/v1") ? raw : `${raw}/v1`;
}

function buildClient(): OpenAI {
  const apiKey = process.env.ZEROG_AI_API_KEY ?? "missing";
  return new OpenAI({ baseURL: getBaseURL(), apiKey });
}

function summarizeProviderError(error: unknown): Record<string, unknown> {
  if (!error || typeof error !== "object") {
    return { message: String(error) };
  }
  const candidate = error as Record<string, unknown>;
  return {
    status: typeof candidate.status === "number" ? candidate.status : undefined,
    code: typeof candidate.code === "string" ? candidate.code : undefined,
    message: error instanceof Error ? error.message : undefined,
  };
}

async function discoverAvailableModels(
  client: OpenAI,
  forceRefresh = false,
): Promise<string[]> {
  const baseURL = getBaseURL();
  const now = Date.now();
  const cached = modelDiscoveryCache;

  if (!forceRefresh && cached && cached.baseURL === baseURL && cached.expiresAt > now) {
    return cached.modelIds;
  }

  let listing: unknown;
  try {
    listing = await client.models.list();
  } catch (error) {
    logger.error(
      summarizeProviderError(error),
      "ai: 0G Router model discovery failed",
    );
    throw new AiModelUnavailableError(
      "Could not discover an allowed 0G AI model. Check the Router API configuration and try again.",
    );
  }

  const modelIds = extractModelIds(listing);
  modelDiscoveryCache = {
    baseURL,
    modelIds,
    expiresAt: now + MODEL_DISCOVERY_TTL_MS,
  };
  logger.info({ modelCount: modelIds.length }, "ai: discovered available 0G Router models");

  if (!selectAvailableModel(modelIds)) {
    throw new AiModelUnavailableError();
  }
  return modelIds;
}

function cacheSelectedModel(model: string): void {
  selectedModelCache = {
    baseURL: getBaseURL(),
    model,
    expiresAt: Date.now() + MODEL_DISCOVERY_TTL_MS,
  };
}

async function resolveInitialModel(client: OpenAI, explicitModel: string | null): Promise<string> {
  if (explicitModel) return explicitModel;

  const now = Date.now();
  const cached = selectedModelCache;
  if (cached && cached.baseURL === getBaseURL() && cached.expiresAt > now) {
    return cached.model;
  }

  const model = selectAvailableModel(await discoverAvailableModels(client));
  if (!model) throw new AiModelUnavailableError();
  return model;
}

export async function requestAnalysisWithModelRecovery(
  client: OpenAI,
  preferredModel: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<{ text: string; model: string }> {
  try {
    return {
      text: await requestAnalysis(client, preferredModel, systemPrompt, userPrompt),
      model: preferredModel,
    };
  } catch (error) {
    if (!isModelSelectionError(error)) throw error;

    selectedModelCache = null;
    const candidates = rankAvailableModels(
      await discoverAvailableModels(client, true),
      preferredModel,
    ).slice(0, MAX_MODEL_PERMISSION_ATTEMPTS - 1);
    if (candidates.length === 0) {
      throw new AiModelUnavailableError(
        `Configured AI model "${preferredModel}" is not allowed by the 0G Router, and no alternative model was advertised.`,
      );
    }

    logger.warn(
      { requestedModel: preferredModel, candidateCount: candidates.length },
      "ai: selected 0G model was rejected; probing discovered alternatives",
    );
    for (const fallbackModel of candidates) {
      try {
        const text = await requestAnalysis(client, fallbackModel, systemPrompt, userPrompt);
        cacheSelectedModel(fallbackModel);
        logger.info({ model: fallbackModel }, "ai: selected allowed 0G Router model");
        return { text, model: fallbackModel };
      } catch (fallbackError) {
        if (!isModelSelectionError(fallbackError)) throw fallbackError;
      }
    }

    throw new AiModelUnavailableError(
      "No discovered 0G AI model is allowed by the Router credential.",
    );
  }
}

function configuredModel(): string | null {
  const value = process.env.ZEROG_AI_MODEL?.trim();
  return value || null;
}

export interface SkillAnalysis {
  description:  string;
  capabilities: string[];
  tags:         string[];
  instructions: string;
}

// Canonical tag vocabulary — fallback when no existing marketplace tag fits.
// Prefer tags already used in the marketplace DB over these.
const CANONICAL_TAGS = [
  // Languages & runtimes
  "python", "javascript", "typescript", "rust", "go", "java", "bash", "sql",
  // AI / ML
  "llm", "nlp", "computer-vision", "embeddings", "rag", "fine-tuning", "image-gen",
  // Data
  "data-analysis", "data-extraction", "web-scraping", "csv", "json", "database",
  // Web & APIs
  "api-integration", "rest", "graphql", "webhook", "browser-automation",
  // Finance & trading
  "finance", "trading", "defi", "crypto", "blockchain", "web3", "nft",
  // Creative & media
  "creative-coding", "generative-art", "image-processing", "audio", "video",
  "writing", "summarization", "translation",
  // Dev tools
  "code-generation", "code-review", "testing", "devops", "git",
  // Productivity & knowledge
  "research", "search", "document-processing", "calendar", "email", "crm",
  // Platforms / ecosystems
  "openai", "anthropic", "huggingface", "github", "slack", "notion",
  "p5js", "threejs", "react", "nodejs",
  // 0G ecosystem
  "0g-storage", "0g-chain", "mcp",
] as const;

function buildSystemPrompt(existingDbTags: string[]): string {
  const dbSection = existingDbTags.length > 0
    ? `
PRIORITY 1 — Tags already in use in our marketplace (reuse these first, they are the preferred vocabulary):
  ${existingDbTags.join(", ")}

PRIORITY 2 — Canonical fallback tags (use only when no marketplace tag fits):
  ${CANONICAL_TAGS.join(", ")}`
    : `
Canonical tag vocabulary (prefer these):
  ${CANONICAL_TAGS.join(", ")}`;

  return `You are an MCP skill analyst. Given the raw content of a skill definition file, extract structured metadata for a skill marketplace listing.

Return ONLY valid JSON with exactly these fields:
{
  "description":  "One clear sentence describing what this skill does and for whom",
  "capabilities": ["tool_name_1", "tool_name_2"],
  "tags":         ["tag1", "tag2"],
  "instructions": "A concise system-prompt-style guide for AI agents on how to use this skill"
}

Rules:
- description: max 1 sentence, plain language, no marketing fluff
- capabilities: actual MCP tool / function names this skill exposes; use snake_case; infer from context if not explicit (e.g. "get_weather", "search_web"). Max 8.
- tags: pick EXACTLY 2–5 tags. Never more than 5. Tag selection priority:
${dbSection}
  PRIORITY 3 — Invent a new tag ONLY if nothing in Priority 1 or 2 fits. Keep it lowercase, hyphenated, and highly specific.
  IMPORTANT: reuse marketplace tags over inventing new ones. Keep the total tag set small and precise — do not add broad or redundant tags.
- instructions: 2–4 sentences, agent-facing, action-oriented; describe when to invoke this skill and any required parameters`;
}

async function requestAnalysis(
  client: OpenAI,
  model: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  const completion = await client.chat.completions.create({
    model,
    max_tokens: 8192,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });
  return completion.choices[0]?.message?.content ?? "";
}

export async function analyzeSkillContent(
  rawContent: string,
  fileType: string,
  repoUrl: string,
  /** Tags already in use across all marketplace skills — AI prefers reusing these. */
  existingDbTags: string[] = []
): Promise<SkillAnalysis> {
  const client = buildClient();
  const configured = configuredModel();
  const model = await resolveInitialModel(client, configured);
  const truncated = rawContent.slice(0, 8_000);

  logger.info({ repoUrl, fileType, chars: truncated.length, model, existingTagCount: existingDbTags.length }, "ai: analyzing skill content via 0G Router");

  const systemPrompt = buildSystemPrompt(existingDbTags);
  const userPrompt = `Analyze this skill file (${fileType}) from the repo "${repoUrl}":\n\n${truncated}`;
  const firstRequest = await requestAnalysisWithModelRecovery(
    client,
    model,
    systemPrompt,
    userPrompt,
  );
  const activeModel = firstRequest.model;
  const text = firstRequest.text;
  const parsed = parseSkillAnalysisResponse(text);
  if (parsed) {
    if (!configured) cacheSelectedModel(activeModel);
    return parsed;
  }

  logger.warn(
    { responseChars: text.length, model: activeModel, repoUrl },
    "ai: response did not include a complete Skill analysis object; retrying with strict JSON instruction",
  );

  const retryRequest = await requestAnalysisWithModelRecovery(
    client,
    activeModel,
    `${systemPrompt}\n\nCRITICAL: Begin with { and return only one JSON object. Do not include thinking, a preamble, Markdown fences, or any explanation.`,
    userPrompt,
  );
  const retryModel = retryRequest.model;
  const retryText = retryRequest.text;
  const retryParsed = parseSkillAnalysisResponse(retryText);
  if (retryParsed) {
    if (!configured) cacheSelectedModel(retryModel);
    return retryParsed;
  }

  logger.warn(
    { responseChars: retryText.length, model: retryModel, repoUrl },
    "ai: strict JSON retry did not include a complete Skill analysis object",
  );
  throw new AiResponseFormatError();
}
