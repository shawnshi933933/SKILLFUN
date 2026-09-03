import assert from "node:assert/strict";
import test from "node:test";
import { isPendingTransactionReceiptError } from "../src/services/receipt-errors.ts";

test("treats a temporarily unavailable 0G receipt as pending", () => {
  assert.equal(
    isPendingTransactionReceiptError(new Error("no matching receipts found: this may indicate potential data corruption")),
    true,
  );
});

test("does not hide unrelated RPC failures while polling for a receipt", () => {
  assert.equal(
    isPendingTransactionReceiptError(new Error("insufficient funds for gas")),
    false,
  );
});