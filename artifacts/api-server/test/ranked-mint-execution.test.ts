import assert from "node:assert/strict";
import test from "node:test";
import { rankedMintExecutionStatus } from "../src/services/ranked-mint-execution.ts";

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