const NON_CHAT_MODEL_PATTERN =
  /(?:embedding|embed|rerank|moderation|whisper|speech|audio|tts|stt|asr|image|vision-only|stable-diffusion|flux)/i;

const CHAT_MODEL_HINT_PATTERN =
  /(?:chat|instruct|instruction|llm|gpt|qwen|llama|mistral|gemma|deepseek|ogm)/i;

export function normalizeModelId(modelId: string): string {
  return modelId.trim().toLowerCase();
}

/**
 * OpenAI-compatible model-list responses normally contain { data: [{ id }] }.
 * Keep this boundary defensive because providers sometimes include incomplete
 * entries or return a plain object when no models are available.
 */
export function extractModelIds(listing: unknown): string[] {
  if (!listing || typeof listing !== "object") return [];

  const data = (listing as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];

  const seen = new Set<string>();
  const modelIds: string[] = [];
  for (const entry of data) {
    const id = typeof entry === "string"
      ? entry
      : entry && typeof entry === "object" && typeof (entry as { id?: unknown }).id === "string"
        ? (entry as { id: string }).id
        : "";
    const trimmed = id.trim();
    const normalized = normalizeModelId(trimmed);
    if (trimmed && !seen.has(normalized)) {
      seen.add(normalized);
      modelIds.push(trimmed);
    }
  }
  return modelIds;
}

/**
 * Choose a model suitable for chat completions from the provider's advertised
 * models. The provider list does not consistently expose capabilities, so
 * known non-chat families are excluded first, then common chat/LLM names are
 * preferred. Unknown non-specialized IDs remain a final compatibility fallback.
 */
export function selectAvailableModel(
  modelIds: string[],
  excludedModel?: string,
): string | null {
  return rankAvailableModels(modelIds, excludedModel)[0] ?? null;
}

/**
 * Return the best chat-completion candidates in a deterministic order. 0G's
 * native OGM family is preferred because it is the Router's first-party chat
 * family; other general chat models remain available when a credential grants
 * a different model family instead.
 */
export function rankAvailableModels(
  modelIds: string[],
  excludedModel?: string,
): string[] {
  const excluded = excludedModel ? normalizeModelId(excludedModel) : null;
  const candidates = modelIds
    .map((modelId, index) => ({ modelId, index }))
    .filter(({ modelId }) => {
      const normalized = normalizeModelId(modelId);
      return normalized && normalized !== excluded && !NON_CHAT_MODEL_PATTERN.test(modelId);
    });

  const score = (modelId: string): number => {
    const normalized = normalizeModelId(modelId);
    if (normalized.startsWith("ogm-") || normalized.startsWith("0gm-")) return 4;
    if (normalized.includes("flash")) return 3;
    if (/(?:chat|instruct|instruction)/i.test(modelId)) return 2;
    if (CHAT_MODEL_HINT_PATTERN.test(modelId)) return 1;
    return 0;
  };

  return candidates
    .sort((left, right) => score(right.modelId) - score(left.modelId) || left.index - right.index)
    .map(({ modelId }) => modelId);
}

function getErrorProperty(error: unknown, property: string): unknown {
  if (!error || typeof error !== "object") return undefined;
  return (error as Record<string, unknown>)[property];
}

export function isModelSelectionError(error: unknown): boolean {
  const code = getErrorProperty(error, "code");
  const status = getErrorProperty(error, "status");
  const message = error instanceof Error
    ? error.message
    : typeof getErrorProperty(error, "message") === "string"
      ? getErrorProperty(error, "message") as string
      : "";

  const normalizedCode = typeof code === "string" ? code.toLowerCase() : "";
  const normalizedMessage = message.toLowerCase();

  return normalizedCode === "model_not_allowed"
    || normalizedCode === "model_not_found"
    || normalizedMessage.includes("model not allowed")
    || normalizedMessage.includes("model_not_allowed")
    || normalizedMessage.includes("model not found")
    || normalizedMessage.includes("model_not_found")
    || (status === 404 && normalizedMessage.includes("model"));
}