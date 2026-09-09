export type GithubStars = number | null;

type CachedStars = {
  stars: GithubStars;
  fetchedAt: number;
};

type PersistStars = (stars: number) => Promise<unknown>;

export type GithubStarsResult = {
  stars: GithubStars;
  updatedAt: number | null;
  isCached: boolean;
};

const githubStarsCache = new Map<string, CachedStars>();
const GITHUB_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const GITHUB_FAILURE_CACHE_TTL = 60 * 1000;
const GITHUB_MAX_CONCURRENCY = 6;
const githubStarsInFlight = new Map<string, Promise<GithubStars>>();
const githubRequestQueue: Array<() => void> = [];
let activeGithubRequests = 0;

async function withGithubRequestSlot<T>(request: () => Promise<T>): Promise<T> {
  if (activeGithubRequests >= GITHUB_MAX_CONCURRENCY) {
    await new Promise<void>((resolve) => githubRequestQueue.push(resolve));
  }
  activeGithubRequests++;
  try {
    return await request();
  } finally {
    activeGithubRequests--;
    githubRequestQueue.shift()?.();
  }
}

export function extractOwnerRepo(repoUrl: string): string | null {
  const stripped = repoUrl
    .replace(/^https?:\/\/github\.com\//, "")
    .replace(/^github\.com\//, "");
  const parts = stripped.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  return `${parts[0]}/${parts[1]}`;
}

export async function fetchGithubStars(
  repoUrl: string,
  dbStars: number | null | undefined,
  persistStars: PersistStars,
  fetchImpl: typeof fetch = fetch,
): Promise<GithubStars> {
  const result = await fetchGithubStarsDetails(
    repoUrl,
    dbStars,
    null,
    persistStars,
    fetchImpl,
  );
  return result.stars;
}

export async function fetchGithubStarsDetails(
  repoUrl: string,
  dbStars: number | null | undefined,
  dbUpdatedAt: Date | null | undefined,
  persistStars: PersistStars,
  fetchImpl: typeof fetch = fetch,
): Promise<GithubStarsResult> {
  const ownerRepo = extractOwnerRepo(repoUrl);
  const storedUpdatedAt = dbUpdatedAt?.getTime() ?? null;
  if (!ownerRepo) {
    return { stars: dbStars ?? null, updatedAt: storedUpdatedAt, isCached: dbStars != null };
  }

  const cached = githubStarsCache.get(ownerRepo);
  const cacheTtl = cached?.stars === null
    ? GITHUB_FAILURE_CACHE_TTL
    : GITHUB_CACHE_TTL;
  if (cached && Date.now() - cached.fetchedAt < cacheTtl) {
    return cached.stars === null
      ? { stars: dbStars ?? null, updatedAt: storedUpdatedAt, isCached: dbStars != null }
      : { stars: cached.stars, updatedAt: cached.fetchedAt, isCached: false };
  }

  const stars = await getOrStartGithubRefresh(ownerRepo, fetchImpl);
  if (stars !== null) {
    await persistStars(stars).catch(() => {
      // The current response remains correct even if this best-effort cache write fails.
    });
    const updatedAt = githubStarsCache.get(ownerRepo)?.fetchedAt ?? Date.now();
    return { stars, updatedAt, isCached: false };
  }
  return { stars: dbStars ?? null, updatedAt: storedUpdatedAt, isCached: dbStars != null };
}

function getOrStartGithubRefresh(
  ownerRepo: string,
  fetchImpl: typeof fetch,
): Promise<GithubStars> {
  const existing = githubStarsInFlight.get(ownerRepo);
  if (existing) return existing;

  const refresh = withGithubRequestSlot(async () => {
    try {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github.v3+json",
      "User-Agent": "SkillFun-Market",
    };
    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;
    if (clientId && clientSecret) {
      headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
    }

    const response = await fetchImpl(`https://api.github.com/repos/${ownerRepo}`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
      if (!response.ok) {
        githubStarsCache.set(ownerRepo, { stars: null, fetchedAt: Date.now() });
        return null;
      }

    const data = await response.json() as { stargazers_count?: unknown };
    if (
      typeof data.stargazers_count !== "number"
      || !Number.isInteger(data.stargazers_count)
      || data.stargazers_count < 0
    ) {
        githubStarsCache.set(ownerRepo, { stars: null, fetchedAt: Date.now() });
        return null;
    }

    const stars = data.stargazers_count;
    githubStarsCache.set(ownerRepo, { stars, fetchedAt: Date.now() });
    return stars;
  } catch {
      githubStarsCache.set(ownerRepo, { stars: null, fetchedAt: Date.now() });
      return null;
    }
  }).finally(() => {
    githubStarsInFlight.delete(ownerRepo);
  });
  githubStarsInFlight.set(ownerRepo, refresh);
  return refresh;
}

export function getGithubStarsMaxConcurrencyForTests(): number {
  return GITHUB_MAX_CONCURRENCY;
}

export function getGithubStarsCacheTtlForTests(): number {
  return GITHUB_CACHE_TTL;
}

export function clearGithubStarsCacheForTests(): void {
  githubStarsCache.clear();
  githubStarsInFlight.clear();
}