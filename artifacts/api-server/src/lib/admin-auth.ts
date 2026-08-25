/**
 * admin-auth.ts
 *
 * Shared async helper for admin-route authorization.
 * A wallet is considered an admin if it matches ANY of:
 *   (a) ADMIN_WALLET_ADDRESS env var       — explicitly configured platform admin
 *   (b) ORACLE_OWNER_ADDRESS env var       — optional explicit Oracle-owner override
 *   (c) Oracle.operators(address) on-chain — any wallet the Oracle owner added via addOperator()
 *       Cached for 60 s to avoid an RPC round-trip on every signed request.
 */

import { createPublicClient, http } from "viem";
import { ZEROG_MAINNET, SkillFunOracle_ABI, getAddresses } from "@workspace/abi";
import { cached, cacheKey } from "../services/cache.js";
import { logger } from "./logger.js";

const CHAIN_ID = 16661;
const PLATFORM_ADMIN = process.env.ADMIN_WALLET_ADDRESS?.toLowerCase();
const ORACLE_OWNER   = process.env.ORACLE_OWNER_ADDRESS?.toLowerCase();

const addresses      = getAddresses(CHAIN_ID);
const ORACLE_ADDRESS = addresses.SkillFunOracle as `0x${string}`;

/** 60 s TTL for Oracle operator membership cache */
const TTL_OPERATOR_MS = 60_000;

const publicClient = createPublicClient({
  chain:     ZEROG_MAINNET,
  transport: http(process.env.ZEROG_RPC_URL ?? "https://evmrpc.0g.ai"),
});

/**
 * Returns true when `walletAddress` is authorised to perform admin actions.
 *
 * Checks (in order, short-circuits on first match):
 *   1. PLATFORM_ADMIN env var  — explicitly configured platform admin
 *   2. ORACLE_OWNER env var    — explicit Oracle-owner override (optional)
 *   3. Oracle.operators(addr)  — on-chain operator, cached 60 s
 *
 * On RPC failure the on-chain check silently fails closed (returns false),
 * so a network outage does not accidentally grant access.
 */
export async function isAdminWallet(walletAddress: string | undefined): Promise<boolean> {
  if (!walletAddress) return false;
  const w = walletAddress.toLowerCase();

  // (a) Explicit platform admin
  if (PLATFORM_ADMIN && w === PLATFORM_ADMIN) return true;

  // (b) Oracle owner env override
  if (ORACLE_OWNER && w === ORACLE_OWNER) return true;

  // (c) On-chain Oracle operator mapping (cached)
  const key = cacheKey(CHAIN_ID, "oracleOperator", w);
  try {
    const isOperator = await cached(key, TTL_OPERATOR_MS, async () => {
      const result = await publicClient.readContract({
        address:      ORACLE_ADDRESS,
        abi:          SkillFunOracle_ABI,
        functionName: "operators",
        args:         [w as `0x${string}`],
      });
      return result as boolean;
    });
    return isOperator;
  } catch (err) {
    logger.warn({ address: w, err }, "admin-auth: Oracle operator check failed — denying access");
    return false;
  }
}

/**
 * Governance-only authorization. Unlike isAdminWallet(), this deliberately
 * excludes Oracle operators: their on-chain permission is limited to writing
 * verified claims and must not imply server-side mint or cache privileges.
 */
export function isGovernanceAdminWallet(walletAddress: string | undefined): boolean {
  if (!walletAddress) return false;
  const w = walletAddress.toLowerCase();
  return Boolean(
    (PLATFORM_ADMIN && w === PLATFORM_ADMIN) ||
    (ORACLE_OWNER && w === ORACLE_OWNER),
  );
}
