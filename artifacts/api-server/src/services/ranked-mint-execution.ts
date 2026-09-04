export interface RankedMintExecutionStatus {
  enabled: boolean;
  environment: "production" | "development";
  detail: string;
}

export function rankedMintExecutionStatus(nodeEnv: string | undefined): RankedMintExecutionStatus {
  const production = nodeEnv === "production";
  return {
    enabled: production,
    environment: production ? "production" : "development",
    detail: production
      ? "Live 0G Mainnet execution is enabled for this production deployment."
      : "Live Ranked Mint is disabled outside production. Dry Run remains available.",
  };
}