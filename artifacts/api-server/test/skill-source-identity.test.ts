import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalGitHubSkillIdentity,
  findDuplicateSkillSource,
} from "../src/services/skill-source-identity.ts";

const commit = "9b9f1b392800571d3f6c4beeee3cff0141045ebc";
const azureDiagnostics = {
  skillId: "sk_existing",
  tokenId: 21,
  repoUrl: `microsoft/azure-skills/tree/${commit}/skills/azure-diagnostics`,
  manifestOwner: `microsoft/azure-skills/tree/${commit}/skills/azure-diagnostics`,
  meta: {},
};

test("canonicalizes branch, commit, host, case, slash, tree, and blob variants", () => {
  const expected = "microsoft/azure-skills:skills/azure-diagnostics";
  const variants = [
    "microsoft/azure-skills/tree/main/skills/azure-diagnostics",
    `microsoft/azure-skills/tree/${commit}/skills/azure-diagnostics`,
    "https://github.com/Microsoft/Azure-Skills/tree/main/skills/Azure-Diagnostics/",
    "github.com/microsoft/azure-skills/blob/main/skills/azure-diagnostics/SKILL.md",
  ];
  for (const variant of variants) {
    assert.equal(canonicalGitHubSkillIdentity(variant), expected);
  }
});

test("finds a commit-pinned Mint when preflight uses a branch URL", () => {
  assert.equal(
    findDuplicateSkillSource(
      [azureDiagnostics],
      "microsoft/azure-skills/tree/main/skills/azure-diagnostics",
    )?.tokenId,
    21,
  );
});

test("finds a branch Mint when preflight uses a commit URL", () => {
  const branchSkill = {
    ...azureDiagnostics,
    repoUrl: "microsoft/azure-skills/tree/main/skills/azure-diagnostics",
  };
  assert.equal(
    findDuplicateSkillSource(
      [branchSkill],
      `https://github.com/microsoft/azure-skills/tree/${commit}/skills/azure-diagnostics`,
    )?.skillId,
    "sk_existing",
  );
});

test("keeps different Skill paths in one repository distinct", () => {
  const sameContentSha256 = "same-content";
  assert.equal(
    findDuplicateSkillSource(
      [{ ...azureDiagnostics, meta: { contentSha256: sameContentSha256 } }],
      "microsoft/azure-skills/tree/main/skills/appinsights-instrumentation",
    ),
    undefined,
  );
});

test("rejects non-GitHub and malformed source identities", () => {
  assert.equal(canonicalGitHubSkillIdentity("https://gitlab.com/owner/repo"), null);
  assert.equal(canonicalGitHubSkillIdentity("not-a-repository"), null);
});