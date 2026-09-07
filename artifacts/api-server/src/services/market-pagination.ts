// Preserve the legacy list size for non-Market callers. The Market page sends
// an explicit 24-item limit so its rendering and network payload stay bounded.
export const DEFAULT_MARKET_PAGE_SIZE = 100;
export const MAX_MARKET_PAGE_SIZE = 100;
export const MAX_MARKET_PAGE = 1_000_000;

export type MarketSortKey = "most_used" | "stars" | "bundles" | "newest" | "price";
export type MarketSortDir = "asc" | "desc";

export function parseMarketPagination(query: Record<string, unknown>) {
  const rawPage = typeof query.page === "string" ? Number.parseInt(query.page, 10) : Number.NaN;
  const rawLimit = typeof query.limit === "string" ? Number.parseInt(query.limit, 10) : Number.NaN;
  const page = Number.isFinite(rawPage) && rawPage >= 1
    ? Math.min(rawPage, MAX_MARKET_PAGE)
    : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1
    ? Math.min(rawLimit, MAX_MARKET_PAGE_SIZE)
    : DEFAULT_MARKET_PAGE_SIZE;
  return { page, limit, offset: (page - 1) * limit };
}

export function parseMarketSort(
  query: Record<string, unknown>,
  allowed: readonly MarketSortKey[],
  fallback: MarketSortKey,
): { sortKey: MarketSortKey; sortDir: MarketSortDir } {
  const sortKey = typeof query.sort === "string" && allowed.includes(query.sort as MarketSortKey)
    ? query.sort as MarketSortKey
    : fallback;
  return { sortKey, sortDir: query.dir === "asc" ? "asc" : "desc" };
}

export function marketPaginationMeta(total: number, page: number, limit: number) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { total, page, limit, totalPages, hasMore: page < totalPages };
}

export function parseMarketTags(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return [...new Set(value.split(",").map(tag => tag.trim().toLowerCase()).filter(Boolean))];
}