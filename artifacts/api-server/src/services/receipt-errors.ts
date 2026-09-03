export function isPendingTransactionReceiptError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "TransactionReceiptNotFoundError"
    || /no matching receipts found/i.test(error.message)
    || /transaction receipt (?:was )?not found/i.test(error.message);
}