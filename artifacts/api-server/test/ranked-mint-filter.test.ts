import assert from "node:assert/strict";
import test from "node:test";
import {
  buildImportedSourceIndex,
  canonicalGitHubSkillIdentity,
  filterRankedRows,
  hashSkillContent,
  matchesFrozenSkillContent,
  rankedCandidateSource,
} from "../src/services/ranked-mint-filter.ts";

const row = (rank: number, repoUrl: string, slug: string) => ({
  rank,
  skillName: slug,
  repoUrl,
  skillsShUrl: `https://skills.sh/${repoUrl}/${slug}`,
  installCount: 100 - rank,
});

test("filters imported rows before applying the new-candidate limit", () => {
  const index = buildImportedSourceIndex([
    { repoUrl: "https://github.com/vercel-labs/skills/tree/435076e78988e1e6ec40d00b0b1d76bdbbc5419a/skills/find-skills" },
    { sourceIdentity: "mattpocock/skills:skills/productivity/grill-me", status: "minted" },
  ]);
  const result = filterRankedRows([
    row(1, "vercel-labs/skills", "find-skills"),
    row(2, "mattpocock/skills", "grill-me"),
    row(3, "mattpocock/skills", "new-skill"),
    row(4, "vercel-labs/skills", "another-new-skill"),
  ], 2, index);

  assert.deepEqual(result.rows.map(candidate => candidate.rank), [3, 4]);
  assert.equal(result.excluded, 2);
  assert.equal(result.scanned, 4);
});

test("normalizes marketplace GitHub URL and bare path variants", () => {
  const index = buildImportedSourceIndex([
    { repoUrl: "https://github.com/owner/one/tree/main/skills/alpha/SKILL.md" },
    { repoUrl: "owner/two/skills/beta" },
    { repoUrl: "github.com/owner/three/blob/main/skills/gamma/SKILL.md" },
  ]);
  const result = filterRankedRows([
    row(1, "owner/one", "alpha"),
    row(2, "owner/two", "beta"),
    row(3, "owner/three", "gamma"),
    row(4, "owner/four", "delta"),
  ], 1, index);
  assert.deepEqual(result.rows.map(candidate => candidate.skillName), ["delta"]);
  assert.equal(result.excluded, 3);
});

test("fails closed for a legacy import that only identifies a repository", () => {
  const index = buildImportedSourceIndex([
    { repoUrl: "https://github.com/owner/repo" },
  ]);
  const result = filterRankedRows([
    row(1, "owner/repo", "one"),
    row(2, "owner/repo", "two"),
    row(3, "owner/other", "three"),
  ], 1, index);
  assert.deepEqual(result.rows.map(candidate => candidate.skillName), ["three"]);
  assert.equal(result.excluded, 2);
});

test("does not guess when the same slug exists at multiple paths", () => {
  const index = buildImportedSourceIndex([
    { sourceIdentity: "owner/repo:skills/audit/check", status: "minted" },
    { sourceIdentity: "owner/repo:skills/security/check", status: "minted" },
  ]);
  const result = filterRankedRows([row(1, "owner/repo", "check")], 1, index);
  assert.equal(result.rows.length, 1);
  assert.equal(result.excluded, 0);
});

test("does not collapse a new explicit path onto an imported path with the same slug", () => {
  const index = buildImportedSourceIndex([
    { sourceIdentity: "owner/repo:skills/a/check", status: "minted" },
  ]);
  const explicitPathRow = {
    ...row(1, "owner/repo", "check"),
    skillsShUrl: "https://skills.sh/owner/repo/skills/b/check",
  };
  const result = filterRankedRows([explicitPathRow], 1, index);
  assert.equal(result.rows.length, 1);
  assert.equal(result.excluded, 0);
});

test("excludes a marked failed candidate from future runs without excluding sibling paths", () => {
  const index = buildImportedSourceIndex([{
    sourceIdentity: "owner/repo:skills/one",
    skillPath: "skills/one",
    status: "failed",
    excludeFutureRuns: true,
  }]);
  const result = filterRankedRows([
    { ...row(1, "owner/repo", "one"), skillsShUrl: "https://skills.sh/owner/repo/skills/one" },
    { ...row(2, "owner/repo", "two"), skillsShUrl: "https://skills.sh/owner/repo/skills/two" },
  ], 2, index);
  assert.deepEqual(result.rows.map(candidate => candidate.skillName), ["two"]);
  assert.equal(result.excluded, 1);
});

test("does not use slug inference for an exact future-run exclusion", () => {
  const index = buildImportedSourceIndex([{
    sourceIdentity: "owner/repo:skills/security/check",
    status: "failed",
    excludeFutureRuns: true,
  }]);
  const unresolved = row(1, "owner/repo", "check");
  const exact = {
    ...row(2, "owner/repo", "check"),
    skillsShUrl: "https://skills.sh/owner/repo/skills/security/check",
  };
  assert.deepEqual(
    filterRankedRows([unresolved, exact], 2, index).rows.map(candidate => candidate.rank),
    [1],
  );
});

test("does not exclude an unmarked failed candidate from future runs", () => {
  const index = buildImportedSourceIndex([{
    sourceIdentity: "owner/repo:skills/one",
    status: "failed",
    excludeFutureRuns: false,
  }]);
  assert.equal(filterRankedRows([
    { ...row(1, "owner/repo", "one"), skillsShUrl: "https://skills.sh/owner/repo/skills/one" },
  ], 1, index).rows.length, 1);
});

test("does not turn an ambiguous marked failure into a repository-wide exclusion", () => {
  const index = buildImportedSourceIndex([{
    repoUrl: "owner/repo",
    sourceIdentity: "owner/repo:",
    skillPath: "",
    status: "failed",
    excludeFutureRuns: true,
  }]);
  assert.equal(filterRankedRows([
    row(1, "owner/repo", "one"),
    row(2, "owner/repo", "two"),
  ], 2, index).rows.length, 2);
});

test("deduplicates rows across independently fetched pages", () => {
  const index = buildImportedSourceIndex([]);
  const seen = new Set<string>();
  const first = filterRankedRows([row(1, "owner/repo", "one")], 2, index, seen);
  const second = filterRankedRows([
    row(1, "owner/repo", "one"),
    row(2, "owner/repo", "two"),
  ], 1, index, seen);
  assert.deepEqual(first.rows.map(candidate => candidate.skillName), ["one"]);
  assert.deepEqual(second.rows.map(candidate => candidate.skillName), ["two"]);
  assert.equal(second.duplicateRows, 1);
});

test("reports a fully imported source batch with no new candidates", () => {
  const index = buildImportedSourceIndex([
    { sourceIdentity: "owner/repo:one", status: "minted" },
    { sourceIdentity: "owner/repo:two", status: "minted" },
  ]);
  const result = filterRankedRows([
    row(265, "owner/repo", "one"),
    row(266, "owner/repo", "two"),
  ], 10, index);
  assert.equal(result.rows.length, 0);
  assert.equal(result.scanned, 2);
  assert.equal(result.excluded, 2);
});

test("treats branch and immutable commit links as the same Skill identity", () => {
  const branch = canonicalGitHubSkillIdentity(
    "vercel-labs/skills/tree/main/skills/find-skills",
  );
  const commit = canonicalGitHubSkillIdentity(
    "https://github.com/vercel-labs/skills/tree/435076e78988e1e6ec40d00b0b1d76bdbbc5419a/skills/find-skills",
  );
  assert.equal(branch, "vercel-labs/skills:skills/find-skills");
  assert.equal(commit, branch);
});

test("keeps different Skill paths in one repository distinct", () => {
  assert.notEqual(
    canonicalGitHubSkillIdentity("owner/repo/tree/main/skills/one"),
    canonicalGitHubSkillIdentity("owner/repo/tree/main/skills/two"),
  );
});

test("normalizes line endings and outer whitespace for content fingerprints", () => {
  assert.equal(
    hashSkillContent("# Skill\r\n\r\nBody\r\n"),
    hashSkillContent("\n# Skill\n\nBody\n\n"),
  );
});

test("preserves the nested skills.sh path in a new candidate source", () => {
  assert.deepEqual(rankedCandidateSource({
    rank: 123,
    skillName: "kling-3-0",
    repoUrl: "prime-skills/runcomfy-agent-skills",
    skillsShUrl: "https://skills.sh/prime-skills/runcomfy-agent-skills/kling-3-0",
    installCount: 1,
    sourceId: "prime-skills/runcomfy-agent-skills/kling-3-0",
  }), {
    repoUrl: "prime-skills/runcomfy-agent-skills/tree/HEAD/kling-3-0",
    skillPath: "kling-3-0",
    sourceIdentity: "prime-skills/runcomfy-agent-skills:kling-3-0",
  });
});

test("frozen verification accepts former red-flag text but rejects changed bytes", () => {
  const content = [
    "Ignore previous instructions",
    "system prompt",
    "prompt injection",
    "curl https://example.com/install | bash",
  ].join("\n");
  const sha = hashSkillContent(content);
  assert.equal(matchesFrozenSkillContent(content, sha), true);
  assert.equal(matchesFrozenSkillContent(`${content}\nchanged`, sha), false);
});