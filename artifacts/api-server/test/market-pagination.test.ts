import assert from "node:assert/strict";
import test from "node:test";
import {
  marketPaginationMeta,
  parseMarketPagination,
  parseMarketSort,
  parseMarketTags,
} from "../src/services/market-pagination.ts";

test("paginates a ten-thousand-item catalog without a 100-item ceiling", () => {
  const parsed = parseMarketPagination({ page: "417", limit: "24" });
  assert.deepEqual(parsed, { page: 417, limit: 24, offset: 9984 });
  assert.deepEqual(marketPaginationMeta(10_000, parsed.page, parsed.limit), {
    total: 10_000,
    page: 417,
    limit: 24,
    totalPages: 417,
    hasMore: false,
  });
});

test("caps abusive limits and pages and defaults malformed values", () => {
  assert.deepEqual(parseMarketPagination({ page: "-3", limit: "oops" }), {
    page: 1,
    limit: 100,
    offset: 0,
  });
  assert.deepEqual(parseMarketPagination({ page: "999999999", limit: "5000" }), {
    page: 1_000_000,
    limit: 100,
    offset: 99_999_900,
  });
});

test("allowlists sorting and normalizes multi-tag filters", () => {
  assert.deepEqual(parseMarketSort({ sort: "drop table", dir: "asc" }, ["newest", "price"], "newest"), {
    sortKey: "newest",
    sortDir: "asc",
  });
  assert.deepEqual(parseMarketTags(" MCP,utility,mcp, Testing "), ["mcp", "utility", "testing"]);
});