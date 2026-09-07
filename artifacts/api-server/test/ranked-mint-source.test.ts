import assert from "node:assert/strict";
import test from "node:test";
import {
  parseSkillsShSitemapIndex,
  parseSkillsShSkillSitemap,
  scanSkillsShApi,
  scanSkillsShSitemaps,
} from "../src/services/ranked-mint-source.ts";

function xmlSet(urls: string[], root = "urlset"): string {
  return `<?xml version="1.0"?><${root}>${urls.map(url => `<${root === "sitemapindex" ? "sitemap" : "url"}><loc>${url}</loc></${root === "sitemapindex" ? "sitemap" : "url"}>`).join("")}</${root}>`;
}

function apiSkill(id: string, rank?: number) {
  const [owner, repo, ...path] = id.split("/");
  return {
    id,
    source: `${owner}/${repo}`,
    name: path.at(-1),
    url: `https://skills.sh/${id}`,
    installs: 1,
    ...(rank ? { rank } : {}),
  };
}

test("parses Skill sitemap rows beyond the former rank 264 ceiling", () => {
  const urls = Array.from({ length: 300 }, (_, index) => `https://www.skills.sh/owner/repo/skill-${index + 1}`);
  const rows = parseSkillsShSkillSitemap(xmlSet(urls));
  assert.equal(rows.length, 300);
  assert.equal(rows[264]?.rank, 265);
  assert.equal(rows.at(-1)?.sourceId, "owner/repo/skill-300");
});

test("discovers and preserves order across multiple Skill sitemap shards", async () => {
  const indexUrl = "https://www.skills.sh/sitemap.xml";
  const shard1 = "https://www.skills.sh/sitemap-skills-1.xml";
  const shard2 = "https://www.skills.sh/sitemap-skills-2.xml";
  const bodies = new Map([
    [indexUrl, xmlSet([shard1, shard2], "sitemapindex")],
    [shard1, xmlSet(["https://www.skills.sh/one/repo/first", "https://www.skills.sh/one/repo/second"])],
    [shard2, xmlSet(["https://www.skills.sh/two/repo/third", "https://www.skills.sh/two/repo/fourth"])],
  ]);
  const selected: string[] = [];
  const fetchImpl = async (input: string | URL | Request) => {
    const body = bodies.get(String(input));
    return new Response(body ?? "missing", { status: body ? 200 : 404 });
  };

  const scan = await scanSkillsShSitemaps({
    fetchImpl: fetchImpl as typeof fetch,
    onRows: rows => selected.push(...rows.map(row => row.sourceId!)),
    shouldContinue: () => selected.length < 4,
  });

  assert.deepEqual(selected, [
    "one/repo/first",
    "one/repo/second",
    "two/repo/third",
    "two/repo/fourth",
  ]);
  assert.equal(scan.exhausted, true);
  assert.equal(scan.highestRank, 4);
  assert.equal(scan.scannedSitemaps, 2);
});

test("API scanning follows pagination.total after a short page", async () => {
  const selected: number[] = [];
  const requestedPages: string[] = [];
  const fetchImpl = async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const page = Number(url.searchParams.get("page"));
    requestedPages.push(url.searchParams.get("page")!);
    const skills = page === 0
      ? [apiSkill("one/repo/first"), apiSkill("one/repo/second")]
      : [apiSkill("two/repo/third")];
    return Response.json({
      skills,
      pagination: { page, perPage: 2, total: 3 },
    });
  };

  const scan = await scanSkillsShApi({
    oidcToken: "test-token",
    fetchImpl: fetchImpl as typeof fetch,
    onRows: rows => selected.push(...rows.map(row => row.rank)),
    shouldContinue: () => selected.length < 10,
  });

  assert.deepEqual(requestedPages, ["0", "1"]);
  assert.deepEqual(selected, [1, 2, 3]);
  assert.equal(scan.exhausted, true);
  assert.equal(scan.advertisedRows, 3);
});

test("rejects untrusted sitemap URLs and dangerous XML declarations", () => {
  assert.throws(
    () => parseSkillsShSitemapIndex(xmlSet(["https://evil.example/sitemap-skills-1.xml"], "sitemapindex")),
    /untrusted URL/,
  );
  assert.throws(
    () => parseSkillsShSitemapIndex(`<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>${xmlSet(["https://skills.sh/sitemap-skills-1.xml"], "sitemapindex")}`),
    /forbidden XML declaration/,
  );
});

test("fails the snapshot when a Skill sitemap shard cannot be fetched", async () => {
  const shard = "https://www.skills.sh/sitemap-skills-1.xml";
  const fetchImpl = async (input: string | URL | Request) => {
    if (String(input) === "https://www.skills.sh/sitemap.xml") {
      return new Response(xmlSet([shard], "sitemapindex"), { status: 200 });
    }
    return new Response("upstream unavailable", { status: 503 });
  };
  await assert.rejects(
    scanSkillsShSitemaps({
      fetchImpl: fetchImpl as typeof fetch,
      onRows: () => undefined,
      shouldContinue: () => true,
    }),
    /sitemap fetch failed \(503\)/,
  );
});

test("rejects empty Skill sitemap documents instead of reporting normal exhaustion", () => {
  assert.throws(
    () => parseSkillsShSkillSitemap(`<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>`),
    /malformed or empty url entries/,
  );
});

test("rejects sitemap entries outside the single document root", () => {
  const valid = xmlSet(["https://skills.sh/owner/repo/inside"]);
  assert.throws(
    () => parseSkillsShSkillSitemap(`${valid}<url><loc>https://skills.sh/owner/repo/outside</loc></url>`),
    /valid urlset document/,
  );
});

test("rejects a truncated API snapshot before pagination.total is reached", async () => {
  const fetchImpl = async (input: string | URL | Request) => {
    const page = Number(new URL(String(input)).searchParams.get("page"));
    const skills = page < 2 ? [apiSkill(`owner/repo/skill-${page}`)] : [];
    return Response.json({ skills, pagination: { page, perPage: 500, total: 1_000 } });
  };
  await assert.rejects(
    scanSkillsShApi({
      oidcToken: "test-token",
      fetchImpl: fetchImpl as typeof fetch,
      onRows: () => undefined,
      shouldContinue: () => true,
    }),
    /empty page before pagination\.total/,
  );
});

test("rejects API records whose id, source, and official URL disagree", async () => {
  const fetchImpl = async () => Response.json({
    skills: [{
      ...apiSkill("owner/repo/expected"),
      url: "https://skills.sh/other/repo/expected",
    }],
    pagination: { page: 0, perPage: 500, total: 1 },
  });
  await assert.rejects(
    scanSkillsShApi({
      oidcToken: "test-token",
      fetchImpl: fetchImpl as typeof fetch,
      onRows: () => undefined,
      shouldContinue: () => true,
    }),
    /malformed Skill rows/,
  );
});

test("disables automatic redirects for every upstream source request", async () => {
  const redirects: Array<RequestRedirect | undefined> = [];
  const shard = "https://www.skills.sh/sitemap-skills-1.xml";
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    redirects.push(init?.redirect);
    return new Response(
      String(input).endsWith("sitemap.xml")
        ? xmlSet([shard], "sitemapindex")
        : xmlSet(["https://skills.sh/owner/repo/skill"]),
      { status: 200 },
    );
  };
  await scanSkillsShSitemaps({
    fetchImpl: fetchImpl as typeof fetch,
    onRows: () => undefined,
    shouldContinue: () => true,
  });
  assert.deepEqual(redirects, ["manual", "manual"]);
});