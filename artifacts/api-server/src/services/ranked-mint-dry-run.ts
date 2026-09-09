export const RANKED_MINT_DRY_RUN_LEASE_MS = 2 * 60_000;
export const RANKED_MINT_DRY_RUN_HEARTBEAT_MS = 30_000;

export interface RankedMintDryRunLease {
  status: string;
  leaseUntil: Date | null;
}

export function isRankedMintDryRunRecoverable(
  run: RankedMintDryRunLease,
  now = new Date(),
): boolean {
  return run.status === "dry_running"
    && (run.leaseUntil === null || run.leaseUntil.getTime() < now.getTime());
}