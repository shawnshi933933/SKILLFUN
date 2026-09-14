import assert from "node:assert/strict";
import test from "node:test";
import {
  BUNDLE_SKILL_PAGE_SIZE,
  buildBundleSkillPickerParams,
  toggleSelectedSkill,
} from "../src/lib/bundle-skill-picker.ts";
import type { DbSkill } from "../src/lib/api.ts";

function skill(skillId: string): DbSkill {
  return {
    skillId,
    tokenId: 1,
    repoUrl: `owner/${skillId}`,
    skillUri: null,
    rootHash: "0x01",
    manifestOwner: `owner/${skillId}`,
    mintStatus: "minted",
    reviewStatus: "approved",
    ownerAddress: "0x01",
    meta: { name: skillId },
    createdAt: "2026-09-14T00:00:00.000Z",
    updatedAt: "2026-09-14T00:00:00.000Z",
    githubStars: null,
    githubStarsUpdatedAt: null,
  };
}

test("builds a server-side query for the full confirmed Skill catalog", () => {
  const params = buildBundleSkillPickerParams({
    page: 15,
    search: " dev-expert ",
    activeTag: "devops",
    sort: "newest",
    dir: "desc",
  });

  assert.deepEqual(params, {
    page: 15,
    limit: BUNDLE_SKILL_PAGE_SIZE,
    search: "dev-expert",
    tags: "devops",
    sort: "newest",
    dir: "desc",
  });
  assert.equal("status" in params, false);
});

test("omits empty search and tag filters", () => {
  assert.deepEqual(
    buildBundleSkillPickerParams({
      page: 1,
      search: "   ",
      activeTag: null,
      sort: "most_used",
      dir: "desc",
    }),
    {
      page: 1,
      limit: BUNDLE_SKILL_PAGE_SIZE,
      search: undefined,
      tags: undefined,
      sort: "most_used",
      dir: "desc",
    },
  );
});

test("preserves selections while result pages change", () => {
  const firstPageSkill = skill("first-page");
  const laterPageSkill = skill("dev-expert");

  const afterFirstPage = toggleSelectedSkill([], firstPageSkill);
  const afterLaterPage = toggleSelectedSkill(afterFirstPage, laterPageSkill);

  assert.deepEqual(
    afterLaterPage.map((selected) => selected.skillId),
    ["first-page", "dev-expert"],
  );
  assert.deepEqual(
    toggleSelectedSkill(afterLaterPage, firstPageSkill).map((selected) => selected.skillId),
    ["dev-expert"],
  );
});