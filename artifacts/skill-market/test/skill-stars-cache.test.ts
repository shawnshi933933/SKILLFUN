import assert from "node:assert/strict";
import test from "node:test";
import { syncSkillStarsInListCache } from "../src/lib/skill-stars-cache.ts";

function skill(skillId: string, githubStars: number | null = null) {
  return {
    skillId,
    githubStars,
    githubStarsUpdatedAt: null,
  };
}

test("replaces an unavailable list value with detail Stars", () => {
  const page = { skills: [skill("a"), skill("b")], page: 1 };
  const updated = syncSkillStarsInListCache(page, {
    skillId: "a",
    githubStars: 48_964,
    githubStarsUpdatedAt: "2026-09-09T05:59:32.270Z",
    githubStarsCached: false,
  });

  assert.notEqual(updated, page);
  assert.deepEqual(updated.skills[0], {
    skillId: "a",
    githubStars: 48_964,
    githubStarsUpdatedAt: "2026-09-09T05:59:32.270Z",
    githubStarsCached: false,
  });
  assert.equal(updated.skills[1], page.skills[1]);
  assert.equal(updated.page, 1);
});

test("preserves a real zero instead of treating it as unavailable", () => {
  const page = { skills: [skill("a")] };
  const updated = syncSkillStarsInListCache(page, {
    skillId: "a",
    githubStars: 0,
    githubStarsUpdatedAt: "2026-09-09T06:00:00.000Z",
    githubStarsCached: false,
  });

  assert.equal(updated.skills[0].githubStars, 0);
});

test("updates every cached page independently without changing other skills", () => {
  const pages = [
    { skills: [skill("a"), skill("b")], page: 1, tag: "marketing" },
    { skills: [skill("c"), skill("a")], page: 2, tag: "research" },
  ];
  const detail = {
    skillId: "a",
    githubStars: 7,
    githubStarsUpdatedAt: "2026-09-09T06:01:00.000Z",
    githubStarsCached: true,
  };
  const updated = pages.map((page) =>
    syncSkillStarsInListCache(page, detail),
  );

  assert.equal(updated[0].skills[0].githubStars, 7);
  assert.equal(updated[1].skills[1].githubStars, 7);
  assert.equal(updated[0].skills[1], pages[0].skills[1]);
  assert.equal(updated[1].skills[0], pages[1].skills[0]);
  assert.equal(updated[0].tag, "marketing");
  assert.equal(updated[1].tag, "research");
});

test("returns the original cache when the target skill is absent", () => {
  const page = { skills: [skill("b")], page: 1 };
  const updated = syncSkillStarsInListCache(page, {
    skillId: "a",
    githubStars: 12,
    githubStarsUpdatedAt: "2026-09-09T06:02:00.000Z",
    githubStarsCached: false,
  });

  assert.equal(updated, page);
});