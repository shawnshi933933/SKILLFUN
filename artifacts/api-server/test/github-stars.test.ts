import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import {
  clearGithubStarsCacheForTests,
  extractOwnerRepo,
  fetchGithubStars,
  fetchGithubStarsDetails,
  getGithubStarsCacheTtlForTests,
  getGithubStarsMaxConcurrencyForTests,
} from "../src/services/github-stars.ts";

beforeEach(() => clearGithubStarsCacheForTests());

test("caches successful GitHub star counts for seven days", () => {
  assert.equal(getGithubStarsCacheTtlForTests(), 7 * 24 * 60 * 60 * 1000);
});

test("extracts the repository from a pinned monorepo skill path", () => {
  assert.equal(
    extractOwnerRepo("https://github.com/prime-skills/runcomfy-agent-skills/tree/fca19/wan-2-7"),
    "prime-skills/runcomfy-agent-skills",
  );
});

test("returns and persists a positive GitHub star count", async () => {
  const persisted: number[] = [];
  const stars = await fetchGithubStars(
    "prime-skills/runcomfy-agent-skills/tree/main/wan-2-7",
    null,
    async (value) => { persisted.push(value); },
    async () => new Response(JSON.stringify({ stargazers_count: 43 }), { status: 200 }),
  );
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stars, 43);
  assert.deepEqual(persisted, [43]);
});

test("preserves a real zero returned by GitHub", async () => {
  const stars = await fetchGithubStars(
    "owner/zero-star-repo",
    null,
    async () => {},
    async () => new Response(JSON.stringify({ stargazers_count: 0 }), { status: 200 }),
  );
  assert.equal(stars, 0);
});

test("returns null when GitHub fails and no stored value exists", async () => {
  const stars = await fetchGithubStars(
    "owner/unavailable-repo",
    null,
    async () => {},
    async () => new Response("rate limited", { status: 403 }),
  );
  assert.equal(stars, null);
});

test("falls back to a stored database value when GitHub fails", async () => {
  const stars = await fetchGithubStars(
    "owner/stored-repo",
    17,
    async () => {},
    async () => new Response("unavailable", { status: 503 }),
  );
  assert.equal(stars, 17);
});

test("marks a stored value as cached and preserves its last successful update time", async () => {
  const updatedAt = new Date("2026-09-01T12:00:00.000Z");
  const result = await fetchGithubStarsDetails(
    "owner/stored-repo",
    17,
    updatedAt,
    async () => {},
    async () => new Response("unavailable", { status: 503 }),
  );
  assert.deepEqual(result, {
    stars: 17,
    updatedAt: updatedAt.getTime(),
    isCached: true,
  });
});

test("reports unavailable without inventing zero or an update time", async () => {
  const result = await fetchGithubStarsDetails(
    "owner/new-repo",
    null,
    null,
    async () => {},
    async () => new Response("rate limited", { status: 403 }),
  );
  assert.deepEqual(result, {
    stars: null,
    updatedAt: null,
    isCached: false,
  });
});

test("reuses a successful cached value without a second request", async () => {
  let requests = 0;
  const request = async () => {
    requests++;
    return new Response(JSON.stringify({ stargazers_count: 9 }), { status: 200 });
  };
  const persist = async () => {};
  assert.equal(await fetchGithubStars("owner/cached-repo", null, persist, request), 9);
  assert.equal(await fetchGithubStars("owner/cached-repo", null, persist, request), 9);
  assert.equal(requests, 1);
});

test("deduplicates concurrent requests for the same repository", async () => {
  let requests = 0;
  const request = async () => {
    requests++;
    return new Response(JSON.stringify({ stargazers_count: 12 }), { status: 200 });
  };
  const results = await Promise.all(Array.from({ length: 10 }, (_, index) =>
    fetchGithubStars(`owner/shared-repo/path-${index}`, null, async () => {}, request)));
  assert.deepEqual(results, Array(10).fill(12));
  assert.equal(requests, 1);
});

test("limits aggregate GitHub requests across concurrent callers", async () => {
  let active = 0;
  let maxActive = 0;
  const request = async () => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, 10));
    active--;
    return new Response(JSON.stringify({ stargazers_count: 1 }), { status: 200 });
  };
  await Promise.all(Array.from({ length: 18 }, (_, index) =>
    fetchGithubStars(`owner/repo-${index}`, null, async () => {}, request)));
  assert.ok(maxActive <= getGithubStarsMaxConcurrencyForTests());
});

test("negatively caches GitHub failures", async () => {
  let requests = 0;
  const request = async () => {
    requests++;
    return new Response("rate limited", { status: 403 });
  };
  assert.equal(await fetchGithubStars("owner/failing-repo", null, async () => {}, request), null);
  assert.equal(await fetchGithubStars("owner/failing-repo", null, async () => {}, request), null);
  assert.equal(requests, 1);
});