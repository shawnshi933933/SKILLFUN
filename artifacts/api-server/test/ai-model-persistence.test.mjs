import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import esbuild from "esbuild";

process.env.NODE_ENV = "production";

const outputDir = await mkdtemp(path.join(tmpdir(), "skillfun-ai-persistence-"));
const outputFile = path.join(outputDir, "ai.cjs");

await esbuild.build({
  entryPoints: [path.resolve("src/services/ai.ts")],
  outfile: outputFile,
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node24",
  logLevel: "silent",
});

const { requestAnalysisWithModelRecovery, resolveInitialModel } = await import(pathToFileURL(outputFile).href);

test.after(async () => {
  await rm(outputDir, { recursive: true, force: true });
});

test("reuses the saved model until the Router rejects it, then selects the cheapest fallback", async () => {
  const savedSelection = {
    modelId: "saved-model",
    promptPrice: "90",
    completionPrice: "90",
  };
  let stored = savedSelection;
  let modelListCalls = 0;
  const store = {
    load: async () => stored,
    save: async (_baseUrl, selection) => {
      stored = selection;
    },
    clear: async () => {
      stored = null;
    },
  };
  const rejected = Object.assign(new Error("model not allowed"), {
    status: 403,
    code: "model_not_allowed",
  });
  const attempts = [];
  const client = {
    models: {
      list: async () => {
        modelListCalls += 1;
        return {
          data: [
            { id: "OGM-1.0-35B-A3B", pricing: { prompt: "50", completion: "50" } },
            { id: "Qwen2.5-7B-Instruct", pricing: { prompt: "10", completion: "10" } },
          ],
        };
      },
    },
    chat: {
      completions: {
        create: async ({ model }) => {
          attempts.push(model);
          if (model === "saved-model") throw rejected;
          return { choices: [{ message: { content: '{"description":"Ready"}' } }] };
        },
      },
    },
  };

  const initial = await resolveInitialModel(client, null, store);
  assert.deepEqual(initial, savedSelection);
  assert.equal(modelListCalls, 0);

  const result = await requestAnalysisWithModelRecovery(
    client,
    initial,
    "system",
    "user",
    store.clear,
  );
  await store.save("https://router-api.0g.ai/v1", result.selection);

  assert.deepEqual(attempts, ["saved-model", "Qwen2.5-7B-Instruct"]);
  assert.equal(modelListCalls, 1);
  assert.deepEqual(stored, {
    modelId: "Qwen2.5-7B-Instruct",
    promptPrice: "10",
    completionPrice: "10",
  });

  const subsequent = await resolveInitialModel(client, null, store);
  assert.deepEqual(subsequent, stored);
  assert.equal(modelListCalls, 1);
});