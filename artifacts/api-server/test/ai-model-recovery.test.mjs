import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import esbuild from "esbuild";

// The bundled service is loaded from a temporary directory where pino-pretty
// cannot resolve its development transport. Production mode keeps this focused
// service test on model recovery rather than logger packaging.
process.env.NODE_ENV = "production";

const outputDir = await mkdtemp(path.join(tmpdir(), "skillfun-ai-recovery-"));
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

const { requestAnalysisWithModelRecovery } = await import(pathToFileURL(outputFile).href);

test.after(async () => {
  await rm(outputDir, { recursive: true, force: true });
});

test("retries a rejected model with one of the discovered alternatives", async () => {
  const attemptedModels = [];
  const rejected = Object.assign(new Error("model not allowed for this api key"), {
    status: 403,
    code: "model_not_allowed",
  });
  const client = {
    models: {
      list: async () => ({
        data: [
          { id: "text-embedding-3-small" },
          { id: "OGM-1.0-35B-A3B" },
        ],
      }),
    },
    chat: {
      completions: {
        create: async ({ model }) => {
          attemptedModels.push(model);
          if (model === "stale-model") throw rejected;
          return { choices: [{ message: { content: '{"description":"Ready"}' } }] };
        },
      },
    },
  };

  const result = await requestAnalysisWithModelRecovery(
    client,
    { modelId: "stale-model", promptPrice: null, completionPrice: null },
    "system",
    "user",
  );

  assert.deepEqual(attemptedModels, ["stale-model", "OGM-1.0-35B-A3B"]);
  assert.deepEqual(result.selection, {
    modelId: "OGM-1.0-35B-A3B",
    promptPrice: null,
    completionPrice: null,
  });
  assert.equal(result.text, '{"description":"Ready"}');
});