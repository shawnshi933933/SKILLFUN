const NON_CHAT_MODEL_PATTERN =
  /(?:embedding|embed|rerank|moderation|whisper|speech|audio|tts|stt|asr|image|vision-only|stable-diffusion|flux)/i;

const CHAT_MODEL_HINT_PATTERN =
  /(?:chat|instruct|instruction|llm|gpt|qwen|llama|mistral|gemma|deepseek|ogm)/i;

export interface ModelCandidate {
  modelId: string;
  promptPrice: string | null;
  completionPrice: string | null;
  index: number;
}

export function normalizeModelId(modelId: string): string {
  return modelId.trim().toLowerCase();
}

function normalizeNeuronPrice(value: unknown): string | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
  }
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) return null;

  try {
    return BigInt(value.trim()).toString();
  } catch {
    return null;
  }
}

function priceTotal(candidate: ModelCandidate): bigint | null {
  if (candidate.promptPrice === null || candidate.completionPrice === null) return null;
  return BigInt(candidate.promptPrice) + BigInt(candidate.completionPrice);
}

function chatConfidence(modelId: string): number {
  const normalized = normalizeModelId(modelId);
  if (normalized.startsWith("ogm-") || normalized.startsWith("0gm-")) return 4;
  if (normalized.includes("flash")) return 3;
  if (/(?:chat|instruct|instruction)/i.test(modelId)) return 2;
  if (CHAT_MODEL_HINT_PATTERN.test(modelId)) return 1;
  return 0;
}

/**
 * OpenAI-compatible model-list responses normally contain { data: [{ id }] }.
 * 0G additionally returns pricing.prompt and pricing.completion as integer
 * neuron-per-token strings. Keep this boundary defensive because providers
 * sometimes include incomplete entries or return a plain object.
 */
export function extractModelCandidates(listing: unknown): ModelCandidate[] {
  if (!listing || typeof listing !== "object") return [];

  const data = (listing as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];

  const seen = new Set<string>();
  const candidates: ModelCandidate[] = [];
  for (const [index, entry] of data.entries()) {
    const id = typeof entry === "string"
      ? entry
      : entry && typeof entry === "object" && typeof (entry as { id?: unknown }).id === "string"
        ? (entry as { id: string }).id
        : "";
    const trimmed = id.trim();
    const normalized = normalizeModelId(trimmed);
    if (trimmed && !seen.has(normalized)) {
      seen.add(normalized);
      const pricing = entry && typeof entry === "object"
        ? (entry as { pricing?: unknown }).pricing
        : undefined;
      const priceRecord = pricing && typeof pricing === "object"
        ? pricing as { prompt?: unknown; completion?: unknown }
        : {};
      candidates.push({
        modelId: trimmed,
        promptPrice: normalizeNeuronPrice(priceRecord.prompt),
        completionPrice: normalizeNeuronPrice(priceRecord.completion),
        index,
      });
    }
  }
  return candidates;
}

export function extractModelIds(listing: unknown): string[] {
  return extractModelCandidates(listing).map(({ modelId }) => modelId);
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
 * Return price-aware candidates in a deterministic order. Models with a known
 * text/LLM family and valid price metadata come first, ordered by combined
 * prompt + completion cost. Unknown but non-specialized priced models are an
 * explicit fallback, followed by unpriced candidates.
 */
export function rankModelCandidates(
  candidates: ModelCandidate[],
  excludedModel?: string,
): ModelCandidate[] {
  const excluded = excludedModel ? normalizeModelId(excludedModel) : null;
  const usable = candidates
    .filter(({ modelId }) => {
      const normalized = normalizeModelId(modelId);
      return normalized && normalized !== excluded && !NON_CHAT_MODEL_PATTERN.test(modelId);
    });

  const group = (candidate: ModelCandidate): number => {
    const priced = priceTotal(candidate) !== null;
    const recognizedChatModel = chatConfidence(candidate.modelId) > 0;
    if (priced && recognizedChatModel) return 0;
    if (priced) return 1;
    if (recognizedChatModel) return 2;
    return 3;
  };

  return usable.sort((left, right) => {
    const groupDifference = group(left) - group(right);
    if (groupDifference !== 0) return groupDifference;

    const leftPrice = priceTotal(left);
    const rightPrice = priceTotal(right);
    if (leftPrice !== null && rightPrice !== null && leftPrice !== rightPrice) {
      return leftPrice < rightPrice ? -1 : 1;
    }

    const confidenceDifference = chatConfidence(right.modelId) - chatConfidence(left.modelId);
    return confidenceDifference || left.index - right.index;
  });
}

export function selectModelCandidate(
  candidates: ModelCandidate[],
  excludedModel?: string,
): ModelCandidate | null {
  return rankModelCandidates(candidates, excludedModel)[0] ?? null;
}

export function rankAvailableModels(
  modelIds: string[],
  excludedModel?: string,
): string[] {
  return rankModelCandidates(
    modelIds.map((modelId, index) => ({
      modelId,
      promptPrice: null,
      completionPrice: null,
      index,
    })),
    excludedModel,
  ).map(({ modelId }) => modelId);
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