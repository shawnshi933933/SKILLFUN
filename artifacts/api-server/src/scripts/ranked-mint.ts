#!/usr/bin/env node
/** Operational CLI. It deliberately calls the same durable service as admin routes. */
import {
  createRankedMintRun, dryRunRankedMint, executeRankedMint, pauseRankedMint,
  rankedMintReport, retryRankedMintCandidate, retryRankedMintRun,
} from "../services/ranked-mint.js";

const [command, id, ...args] = process.argv.slice(2);
const option = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
async function main() {
  switch (command) {
    case "create": {
      const limit = Number(option("limit", "1000"));
      const createdBy = option("created-by");
      if (!createdBy) throw new Error("--created-by <governance-wallet> is required for audit attribution");
      console.log(JSON.stringify(await createRankedMintRun({ limit, budgetWei: option("budget-wei"), createdBy }), null, 2)); break;
    }
    case "status":
    case "report": console.log(JSON.stringify(await rankedMintReport(required(id)), null, 2)); break;
    case "dry-run": console.log(JSON.stringify(await dryRunRankedMint(required(id)), null, 2)); break;
    case "sample": console.log(JSON.stringify(await executeRankedMint(required(id), "sample"), null, 2)); break;
    case "continue": console.log(JSON.stringify(await executeRankedMint(required(id), "continue", Number(option("batch-size", "100"))), null, 2)); break;
    case "pause": await pauseRankedMint(required(id)); console.log("paused"); break;
    case "retry": console.log(JSON.stringify(await retryRankedMintCandidate(required(id), required(option("candidate"))), null, 2)); break;
    case "retry-all": console.log(JSON.stringify(await retryRankedMintRun(required(id)), null, 2)); break;
    default: throw new Error("Usage: ranked-mint <create|status|dry-run|sample|continue|pause|retry|retry-all|report> [run-id]");
  }
}
function required(value: string | undefined): string { if (!value) throw new Error("run id is required"); return value; }
main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });