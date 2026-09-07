import assert from "node:assert/strict";
import test from "node:test";
import {
  parseSkillsShApi, parseSkillsShApiPage, parseSkillsShHtml, resolveLicenseForManifest,
  selectSkillManifestPath,
} from "../src/services/ranked-mint-parser.ts";

test("parses and orders public skills.sh leaderboard rows", () => {
  const html = `
    <a class="group row" href="/vercel-labs/skills/find-skills">
      <span>1</span><h3>find-skills</h3><p>vercel-labs/skills</p><span>3.2M</span>
    </a>
    <a class="group row" href="/mattpocock/skills/grill-me">
      <span>2</span><h3>grill-me</h3><p>mattpocock/skills</p><span>804,221</span>
    </a>`;
  assert.deepEqual(parseSkillsShHtml(html), [
    { rank: 1, skillName: "find-skills", repoUrl: "vercel-labs/skills", skillsShUrl: "https://skills.sh/vercel-labs/skills/find-skills", installCount: 3_200_000 },
    { rank: 2, skillName: "grill-me", repoUrl: "mattpocock/skills", skillsShUrl: "https://skills.sh/mattpocock/skills/grill-me", installCount: 804_221 },
  ]);
});

test("parses paginated skills.sh API rows", () => {
  assert.deepEqual(parseSkillsShApi({
    skills: [{
      id: "mattpocock/skills/grill-me",
      slug: "grill-me",
      name: "grill-me",
      source: "mattpocock/skills",
      installs: 804221,
      url: "https://skills.sh/mattpocock/skills/grill-me",
    }],
  }, 1, 500), [{
    rank: 501,
    skillName: "grill-me",
    repoUrl: "mattpocock/skills",
    skillsShUrl: "https://skills.sh/mattpocock/skills/grill-me",
    installCount: 804221,
    sourceId: "mattpocock/skills/grill-me",
  }]);
});

test("parses official skills.sh pagination metadata", () => {
  const page = parseSkillsShApiPage({
    skills: [apiSkillFixture],
    pagination: { page: 4, perPage: 500, total: 20_000 },
  }, 4, 500);
  assert.deepEqual(page.pagination, { page: 4, perPage: 500, total: 20_000 });
  assert.equal(page.rawCount, 1);
});

const apiSkillFixture = {
  id: "owner/repo/example",
  source: "owner/repo",
  name: "example",
  url: "https://skills.sh/owner/repo/example",
  installs: 10,
};

test("finds a Skill nested below a repository category", () => {
  assert.equal(selectSkillManifestPath([
    "skills/engineering/tdd/SKILL.md",
    "skills/productivity/grill-me/SKILL.md",
  ], "grill-me"), "skills/productivity/grill-me/SKILL.md");
});

test("prefers an Apache 2.0 license beside a nested Skill manifest", () => {
  const files = new Map([
    ["LICENSE", "MIT License"],
    ["skills/frontend-design/SKILL.md", "# Frontend design"],
    ["skills/frontend-design/LICENSE.txt", "Apache License\nVersion 2.0, January 2004"],
  ]);
  assert.deepEqual(resolveLicenseForManifest(files, "skills/frontend-design/SKILL.md"), {
    license: "apache-2.0",
    path: "skills/frontend-design/LICENSE.txt",
    reason: null,
  });
});

test("validates the anthropics-style frontend-design repository layout", () => {
  const paths = [
    "skills/frontend-design/SKILL.md",
    "skills/frontend-design/LICENSE.txt",
    "skills/other/SKILL.md",
  ];
  const manifest = selectSkillManifestPath(paths, "frontend-design");
  assert.equal(manifest, "skills/frontend-design/SKILL.md");
  assert.deepEqual(resolveLicenseForManifest(new Map([
    [manifest!, "# Frontend design"],
    ["skills/frontend-design/LICENSE.txt", "Apache License\nVersion 2.0, January 2004"],
  ]), manifest!), {
    license: "apache-2.0",
    path: "skills/frontend-design/LICENSE.txt",
    reason: null,
  });
});

test("walks parent directories before falling back to repository root", () => {
  const files = new Map([
    ["LICENSE.md", "MIT License"],
    ["skills/COPYING", "SPDX-License-Identifier: MPL-2.0"],
    ["skills/design/ui/SKILL.md", "# UI"],
  ]);
  assert.deepEqual(resolveLicenseForManifest(files, "skills/design/ui/SKILL.md"), {
    license: "mpl-2.0",
    path: "skills/COPYING",
    reason: null,
  });
});

test("supports known license filenames and repository root fallback", () => {
  const files = new Map([
    ["COPYING.md", "SPDX-License-Identifier: Apache-2.0"],
    ["nested/SKILL.md", "# Nested"],
  ]);
  assert.deepEqual(resolveLicenseForManifest(files, "nested/SKILL.md"), {
    license: "apache-2.0",
    path: "COPYING.md",
    reason: null,
  });
});

test("reports missing and unknown licenses as advisory findings", () => {
  const missing = resolveLicenseForManifest(new Map([["skills/a/SKILL.md", "# A"]]), "skills/a/SKILL.md");
  assert.equal(missing.license, "unknown");
  assert.match(missing.reason ?? "", /^License warning:/);
  assert.match(missing.reason ?? "", /no license file found/);

  const unknown = resolveLicenseForManifest(new Map([
    ["skills/a/SKILL.md", "# A"],
    ["skills/a/LICENSE", "A custom proprietary license"],
    ["LICENSE", "MIT License"],
  ]), "skills/a/SKILL.md");
  assert.equal(unknown.license, "unknown");
  assert.equal(unknown.path, "skills/a/LICENSE");
  assert.match(unknown.reason ?? "", /^License warning:/);
  assert.match(unknown.reason ?? "", /unknown or non-permissive/);
});

test("preserves a recognized non-permissive SPDX license as an advisory finding", () => {
  const result = resolveLicenseForManifest(new Map([
    ["skills/a/SKILL.md", "# A"],
    ["skills/a/LICENSE", "SPDX-License-Identifier: GPL-3.0-only"],
  ]), "skills/a/SKILL.md");
  assert.equal(result.license, "gpl-3.0-only");
  assert.equal(result.path, "skills/a/LICENSE");
  assert.match(result.reason ?? "", /unknown or non-permissive/);
});

test("preserves SPDX AND expressions as advisory findings", () => {
  const result = resolveLicenseForManifest(new Map([
    ["skills/a/SKILL.md", "# A"],
    ["skills/a/LICENSE", "SPDX-License-Identifier: MIT AND GPL-3.0-only"],
  ]), "skills/a/SKILL.md");
  assert.equal(result.license, "mit and gpl-3.0-only");
  assert.match(result.reason ?? "", /unknown or non-permissive/);
});

test("preserves SPDX OR expressions as advisory findings", () => {
  const result = resolveLicenseForManifest(new Map([
    ["skills/a/SKILL.md", "# A"],
    ["skills/a/LICENSE", "SPDX-License-Identifier: MIT OR GPL-3.0-only"],
  ]), "skills/a/SKILL.md");
  assert.equal(result.license, "mit or gpl-3.0-only");
  assert.match(result.reason ?? "", /unknown or non-permissive/);
});

test("reports conflicting license files as an advisory finding", () => {
  const result = resolveLicenseForManifest(new Map([
    ["skills/a/SKILL.md", "# A"],
    ["skills/a/LICENSE", "MIT License"],
    ["skills/a/COPYING", "Apache License\nVersion 2.0, January 2004"],
  ]), "skills/a/SKILL.md");
  assert.equal(result.license, "apache-2.0 / mit");
  assert.equal(result.path, null);
  assert.match(result.reason ?? "", /conflicting license files/);
});