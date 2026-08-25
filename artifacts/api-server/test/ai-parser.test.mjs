import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import esbuild from "esbuild";

const outputDir = await mkdtemp(path.join(tmpdir(), "skillfun-ai-parser-"));
const responseOutputFile = path.join(outputDir, "ai-response.cjs");
const githubErrorsOutputFile = path.join(outputDir, "github-fetch-errors.cjs");

await esbuild.build({
  entryPoints: [path.resolve("src/services/ai-response.ts")],
  outfile: responseOutputFile,
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node24",
  logLevel: "silent",
});

await esbuild.build({
  entryPoints: [path.resolve("src/services/github-fetch-errors.ts")],
  outfile: githubErrorsOutputFile,
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node24",
  logLevel: "silent",
});

const { parseSkillAnalysisResponse } = await import(pathToFileURL(responseOutputFile).href);
const { githubFetchFailureFromStatus } = await import(pathToFileURL(githubErrorsOutputFile).href);

test.after(async () => {
  await rm(outputDir, { recursive: true, force: true });
});

const expected = {
  description: "Deploys a web application.",
  capabilities: ["deploy_app"],
  tags: ["devops"],
  instructions: "Use when the user asks to deploy an app.",
};

test("parses JSON after a thinking prefix and Markdown fence", () => {
  const response = `<think>First identify the available deployment command.</think>
\`\`\`json
${JSON.stringify(expected)}
\`\`\`
Done.`;
  assert.deepEqual(parseSkillAnalysisResponse(response), expected);
});

test("skips unrelated JSON before the complete analysis object", () => {
  const response = `Diagnostic object: {"phase":"reasoning"}
${JSON.stringify(expected)}
Trailing prose.`;
  assert.deepEqual(parseSkillAnalysisResponse(response), expected);
});

test("limits array values and rejects incomplete or invalid JSON", () => {
  const tooMany = {
    ...expected,
    capabilities: Array.from({ length: 10 }, (_, index) => `tool_${index}`),
    tags: Array.from({ length: 7 }, (_, index) => `tag_${index}`),
  };
  assert.deepEqual(parseSkillAnalysisResponse(JSON.stringify(tooMany)), {
    ...expected,
    capabilities: tooMany.capabilities.slice(0, 8),
    tags: tooMany.tags.slice(0, 5),
  });
  assert.equal(parseSkillAnalysisResponse('{"description":"missing required fields"}'), null);
  assert.equal(parseSkillAnalysisResponse("not valid JSON"), null);
});

test("distinguishes GitHub rate-limit and authorization 403 responses", () => {
  const rateLimited = githubFetchFailureFromStatus(
    403,
    "api",
    new Headers({ "x-ratelimit-remaining": "0" }),
  );
  const secondaryRateLimited = githubFetchFailureFromStatus(
    403,
    "api",
    new Headers({ "retry-after": "30" }),
  );
  const unauthorized = githubFetchFailureFromStatus(403, "api", new Headers());

  assert.equal(rateLimited.kind, "rate_limited");
  assert.equal(secondaryRateLimited.kind, "rate_limited");
  assert.equal(unauthorized.kind, "authorization");
});