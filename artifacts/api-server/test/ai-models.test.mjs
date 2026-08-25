import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import esbuild from "esbuild";

const outputDir = await mkdtemp(path.join(tmpdir(), "skillfun-ai-models-"));
const outputFile = path.join(outputDir, "ai-models.cjs");

await esbuild.build({
  entryPoints: [path.resolve("src/services/ai-models.ts")],
  outfile: outputFile,
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node24",
  logLevel: "silent",
});

const {
  extractModelCandidates,
  extractModelIds,
  isModelSelectionError,
  normalizeModelId,
  rankAvailableModels,
  rankModelCandidates,
  selectAvailableModel,
} = await import(pathToFileURL(outputFile).href);

test.after(async () => {
  await rm(outputDir, { recursive: true, force: true });
});

test("uses the exact advertised 0G model ID and removes case-insensitive duplicates", () => {
  const modelIds = extractModelIds({
    data: [
      { id: "OGM-1.0-35B-A3B" },
      { id: "ogm-1.0-35b-a3b" },
      { id: "text-embedding-3-small" },
      { id: "  " },
    ],
  });

  assert.deepEqual(modelIds, ["OGM-1.0-35B-A3B", "text-embedding-3-small"]);
  assert.equal(selectAvailableModel(modelIds), "OGM-1.0-35B-A3B");
});

test("falls back to a different advertised chat model when the configured model is rejected", () => {
  const modelIds = [
    "text-embedding-3-small",
    "OGM-1.0-35B-A3B",
    "Qwen2.5-7B-Instruct",
  ];

  assert.equal(
    selectAvailableModel(modelIds, "0gm-1.0-35b-a3b-sia"),
    "OGM-1.0-35B-A3B",
  );
  assert.equal(
    selectAvailableModel(modelIds, "ogm-1.0-35b-a3b"),
    "Qwen2.5-7B-Instruct",
  );
  assert.deepEqual(
    rankAvailableModels(modelIds).slice(0, 2),
    ["OGM-1.0-35B-A3B", "Qwen2.5-7B-Instruct"],
  );
  assert.equal(normalizeModelId(" OGM-1.0-35B-A3B "), "ogm-1.0-35b-a3b");
});

test("does not select specialized non-chat models and recognizes provider permission errors", () => {
  assert.equal(
    selectAvailableModel(["text-embedding-3-small", "bge-reranker-v2"]),
    null,
  );
  assert.equal(
    isModelSelectionError({ status: 403, code: "model_not_allowed", message: "model not allowed" }),
    true,
  );
  assert.equal(
    isModelSelectionError({ status: 500, code: "upstream_timeout", message: "request timed out" }),
    false,
  );
});

test("orders priced chat candidates by combined Router token cost", () => {
  const candidates = extractModelCandidates({
    data: [
      {
        id: "OGM-1.0-35B-A3B",
        pricing: { prompt: "100", completion: "300" },
      },
      {
        id: "Qwen2.5-7B-Instruct",
        pricing: { prompt: "20", completion: "30" },
      },
      {
        id: "mystery-model",
        pricing: { prompt: "1", completion: "1" },
      },
      {
        id: "text-embedding-3-small",
        pricing: { prompt: "0", completion: "0" },
      },
      { id: "Llama-3.1-8B-Instruct" },
    ],
  });

  assert.deepEqual(
    rankModelCandidates(candidates).map(({ modelId }) => modelId),
    [
      "Qwen2.5-7B-Instruct",
      "OGM-1.0-35B-A3B",
      "mystery-model",
      "Llama-3.1-8B-Instruct",
    ],
  );
  assert.deepEqual(candidates[1], {
    modelId: "Qwen2.5-7B-Instruct",
    promptPrice: "20",
    completionPrice: "30",
    index: 1,
  });
});