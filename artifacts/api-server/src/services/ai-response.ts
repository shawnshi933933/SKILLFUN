export interface ParsedSkillAnalysis {
  description: string;
  capabilities: string[];
  tags: string[];
  instructions: string;
}

export class AiResponseFormatError extends Error {
  constructor() {
    super("AI returned a response without the required Skill analysis JSON");
    this.name = "AiResponseFormatError";
  }
}

function findJsonObjectEnd(text: string, start: number): number | null {
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escape) { escape = false; continue; }
    if (ch === "\\" && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === "{") depth++;
    if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return null;
}

function normalizeStringArray(value: unknown, maxItems: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, maxItems);
}

/**
 * Find a complete analysis object anywhere in a model response. Reasoning
 * prefixes, Markdown fences, and extra prose are all tolerated, while unrelated
 * JSON snippets are skipped until an object with every required analysis field
 * is found.
 */
export function parseSkillAnalysisResponse(text: string): ParsedSkillAnalysis | null {
  for (let start = text.indexOf("{"); start !== -1; start = text.indexOf("{", start + 1)) {
    const end = findJsonObjectEnd(text, start);
    if (end === null) continue;

    try {
      const parsed = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
      const hasAllFields = ["description", "capabilities", "tags", "instructions"]
        .every((field) => Object.hasOwn(parsed, field));
      if (!hasAllFields) continue;

      return {
        description: typeof parsed.description === "string" ? parsed.description.trim() : "",
        capabilities: normalizeStringArray(parsed.capabilities, 8),
        tags: normalizeStringArray(parsed.tags, 5),
        instructions: typeof parsed.instructions === "string" ? parsed.instructions.trim() : "",
      };
    } catch {
      // Keep scanning: a reasoning example may contain malformed JSON before
      // the actual fenced result.
    }
  }
  return null;
}