import assert from "node:assert/strict";
import test from "node:test";
import { rankedMintExecutionStatus } from "../src/services/ranked-mint-execution.ts";
import {
  isRankedMintDryRunRecoverable,
  RANKED_MINT_DRY_RUN_LEASE_MS,
} from "../src/services/ranked-mint-dry-run.ts";

test("disables live Ranked Mint by default outside production", () => {
  assert.deepEqual(rankedMintExecutionStatus(undefined), {
    enabled: false,
    environment: "development",
    detail: "Live Ranked Mint is disabled outside production. Dry Run remains available.",
  });
  assert.equal(rankedMintExecutionStatus("development").enabled, false);
  assert.equal(rankedMintExecutionStatus("test").enabled, false);
});

test("enables live Ranked Mint only in production", () => {
  assert.deepEqual(rankedMintExecutionStatus("production"), {
    enabled: true,
    environment: "production",
    detail: "Live 0G Mainnet execution is enabled for this production deployment.",
  });
});

test("only expired dry-running leases are recoverable", () => {
  const now = new Date("2026-09-09T00:00:00.000Z");
  assert.equal(isRankedMintDryRunRecoverable({ status: "dry_running", leaseUntil: null }, now), true);
  assert.equal(isRankedMintDryRunRecoverable({
    status: "dry_running",
    leaseUntil: new Date(now.getTime() - 1),
  }, now), true);
  assert.equal(isRankedMintDryRunRecoverable({
    status: "dry_running",
    leaseUntil: new Date(now.getTime() + RANKED_MINT_DRY_RUN_LEASE_MS),
  }, now), false);
  assert.equal(isRankedMintDryRunRecoverable({ status: "ready", leaseUntil: null }, now), false);
});