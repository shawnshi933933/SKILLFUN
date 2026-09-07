import { parseSkillsShApiPage, type SkillsShRow } from "./ranked-mint-parser.ts";

const SITEMAP_INDEX_URL = "https://www.skills.sh/sitemap.xml";
const ALLOWED_HOSTS = new Set(["skills.sh", "www.skills.sh"]);
const MAX_INDEX_BYTES = 256 * 1024;
const MAX_SITEMAP_BYTES = 5 * 1024 * 1024;
const MAX_API_PAGE_BYTES = 5 * 1024 * 1024;
const MAX_SKILL_SITEMAPS = 100;
const MAX_SKILL_URLS = 1_000_000;
const FETCH_TIMEOUT_MS = 30_000;
const MAX_API_PAGES = 2_000;

type FetchLike = typeof fetch;

function decodeXmlText(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", "\"")
    .replaceAll("&apos;", "'");
}

function parseSitemapLocations(
  xml: string,
  root: "sitemapindex" | "urlset",
  entry: "sitemap" | "url",
  maxBytes: number,
): string[] {
  if (Buffer.byteLength(xml, "utf8") > maxBytes) throw new Error("skills.sh sitemap response exceeded the safe size limit");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("skills.sh sitemap contained a forbidden XML declaration");
  if (/<!--|-->/i.test(xml)) throw new Error("skills.sh sitemap contained unsupported XML comments");
  const documentPattern = new RegExp(
    `^\\s*(?:<\\?xml\\s+[^?]*\\?>\\s*)?<${root}(?:\\s+[^<>]*)?>\\s*([\\s\\S]*?)\\s*<\\/${root}>\\s*$`,
    "i",
  );
  const documentMatch = xml.match(documentPattern);
  if (!documentMatch) throw new Error(`skills.sh sitemap did not contain a valid ${root} document`);
  const body = documentMatch[1]!;
  const entryPattern = new RegExp(
    `\\s*<${entry}(?:\\s+[^<>]*)?>\\s*<loc>\\s*([^<]+?)\\s*<\\/loc>\\s*<\\/${entry}>`,
    "giy",
  );
  const locations: string[] = [];
  let offset = 0;
  while (offset < body.length) {
    entryPattern.lastIndex = offset;
    const match = entryPattern.exec(body);
    if (!match) break;
    locations.push(decodeXmlText(match[1]!.trim()));
    offset = entryPattern.lastIndex;
  }
  if (!locations.length || body.slice(offset).trim()) {
    throw new Error(`skills.sh sitemap contained malformed or empty ${entry} entries`);
  }
  return locations;
}

function parseAllowedUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("skills.sh sitemap contained an invalid URL");
  }
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname.toLowerCase()) || url.username || url.password) {
    throw new Error(`skills.sh sitemap contained an untrusted URL: ${value.slice(0, 200)}`);
  }
  return url;
}

export function parseSkillsShSitemapIndex(xml: string): string[] {
  const urls = parseSitemapLocations(xml, "sitemapindex", "sitemap", MAX_INDEX_BYTES).map(parseAllowedUrl);
  const skillSitemaps = urls.filter(url => /^\/sitemap-skills-\d+\.xml$/.test(url.pathname));
  if (!skillSitemaps.length) throw new Error("skills.sh sitemap index did not advertise any Skill sitemap");
  if (skillSitemaps.length > MAX_SKILL_SITEMAPS) throw new Error("skills.sh sitemap index advertised too many Skill sitemaps");
  return skillSitemaps.map(url => url.href);
}

export function parseSkillsShSkillSitemap(xml: string, rankOffset = 0): SkillsShRow[] {
  const locations = parseSitemapLocations(xml, "urlset", "url", MAX_SITEMAP_BYTES);
  const rows = locations.map((value, index) => {
    const url = parseAllowedUrl(value);
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length < 3 || !segments.slice(0, 2).every(segment => /^[A-Za-z0-9_.-]+$/.test(segment))) {
      throw new Error(`skills.sh Skill sitemap contained an invalid Skill path: ${url.pathname.slice(0, 200)}`);
    }
    const sourceId = segments.join("/");
    return {
      rank: rankOffset + index + 1,
      skillName: decodeURIComponent(segments.at(-1)!).slice(0, 200),
      repoUrl: `${segments[0]}/${segments[1]}`,
      skillsShUrl: `https://skills.sh/${sourceId}`,
      installCount: 0,
      sourceId,
    };
  });
  return rows;
}

async function fetchBoundedText(fetchImpl: FetchLike, url: string, maxBytes: number): Promise<string> {
  const response = await fetchImpl(url, {
    headers: { "User-Agent": "skillfun-ranked-mint" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: "manual",
  });
  if (!response.ok) throw new Error(`skills.sh sitemap fetch failed (${response.status})`);
  const declaredLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new Error("skills.sh sitemap response exceeded the safe size limit");
  }
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new Error("skills.sh sitemap response exceeded the safe size limit");
  return text;
}

export type SkillsShSitemapScan = {
  source: string;
  sitemapCount: number;
  scannedSitemaps: number;
  advertisedRows: number;
  highestRank: number;
  exhausted: boolean;
};

export type SkillsShApiScan = {
  source: string;
  fetchedPages: number;
  advertisedRows: number;
  highestRank: number;
  exhausted: boolean;
};

export async function scanSkillsShApi(options: {
  oidcToken: string;
  onRows: (rows: SkillsShRow[]) => void;
  shouldContinue: () => boolean;
  fetchImpl?: FetchLike;
}): Promise<SkillsShApiScan> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const perPage = 500;
  let fetchedPages = 0;
  let advertisedRows = 0;
  let highestRank = 0;
  let exhausted = false;
  let expectedTotal: number | null = null;
  let expectedPerPage: number | null = null;

  for (let page = 0; options.shouldContinue() && page < MAX_API_PAGES; page++) {
    const url = `https://skills.sh/api/v1/skills?view=all-time&page=${page}&per_page=${perPage}`;
    const response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${options.oidcToken}`, "User-Agent": "skillfun-ranked-mint" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: "manual",
    });
    if (!response.ok) throw new Error(`skills.sh API snapshot failed (${response.status})`);
    const declaredLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_API_PAGE_BYTES) {
      throw new Error("skills.sh API response exceeded the safe size limit");
    }
    const responseText = await response.text();
    if (Buffer.byteLength(responseText, "utf8") > MAX_API_PAGE_BYTES) {
      throw new Error("skills.sh API response exceeded the safe size limit");
    }
    let payload: unknown;
    try {
      payload = JSON.parse(responseText);
    } catch {
      throw new Error("skills.sh API returned invalid JSON");
    }
    const parsed = parseSkillsShApiPage(payload, page, perPage);
    if (!parsed.pagination) throw new Error("skills.sh API response omitted valid pagination metadata");
    if (parsed.pagination.page !== page) throw new Error("skills.sh API returned an unexpected pagination page");
    if (expectedTotal === null) {
      expectedTotal = parsed.pagination.total;
      expectedPerPage = parsed.pagination.perPage;
    } else if (parsed.pagination.total !== expectedTotal || parsed.pagination.perPage !== expectedPerPage) {
      throw new Error("skills.sh API pagination metadata changed during the snapshot");
    }
    if (parsed.rows.length !== parsed.rawCount) throw new Error("skills.sh API returned malformed Skill rows");
    fetchedPages++;
    advertisedRows += parsed.rawCount;
    if (advertisedRows > expectedTotal) throw new Error("skills.sh API returned more rows than pagination.total");
    highestRank = Math.max(highestRank, ...parsed.rows.map(row => row.rank), 0);
    options.onRows(parsed.rows);

    if (advertisedRows === expectedTotal) {
      exhausted = true;
      break;
    }
    if (parsed.rawCount === 0) throw new Error("skills.sh API returned an empty page before pagination.total was reached");
  }

  if (options.shouldContinue() && !exhausted) {
    throw new Error("skills.sh API scan stopped before the requested candidates or the end of the catalog");
  }
  return {
    source: `https://skills.sh/api/v1/skills?view=all-time (${fetchedPages} pages)`,
    fetchedPages,
    advertisedRows,
    highestRank,
    exhausted,
  };
}

export async function scanSkillsShSitemaps(options: {
  onRows: (rows: SkillsShRow[]) => void;
  shouldContinue: () => boolean;
  fetchImpl?: FetchLike;
}): Promise<SkillsShSitemapScan> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const indexXml = await fetchBoundedText(fetchImpl, SITEMAP_INDEX_URL, MAX_INDEX_BYTES);
  const sitemapUrls = parseSkillsShSitemapIndex(indexXml);
  let advertisedRows = 0;
  let scannedSitemaps = 0;
  let exhausted = true;

  for (const sitemapUrl of sitemapUrls) {
    if (!options.shouldContinue()) {
      exhausted = false;
      break;
    }
    const xml = await fetchBoundedText(fetchImpl, sitemapUrl, MAX_SITEMAP_BYTES);
    const rows = parseSkillsShSkillSitemap(xml, advertisedRows);
    advertisedRows += rows.length;
    scannedSitemaps++;
    if (advertisedRows > MAX_SKILL_URLS) throw new Error("skills.sh sitemaps exceeded the safe Skill URL limit");
    options.onRows(rows);
  }

  return {
    source: `${SITEMAP_INDEX_URL} (${scannedSitemaps}/${sitemapUrls.length} Skill sitemaps)`,
    sitemapCount: sitemapUrls.length,
    scannedSitemaps,
    advertisedRows,
    highestRank: advertisedRows,
    exhausted,
  };
}