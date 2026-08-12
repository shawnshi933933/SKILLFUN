/**
 * admin-auth.ts
 *
 * Shared async helper for admin-route authorization.
 * A wallet is considered an admin if it matches ANY of:
 *   (a) DEPLOYER_ADDRESS env var           — platform deployer
 *   (b) ORACLE_OWNER_ADDRESS env var       — optional explicit Oracle-owner override
 *   (c) Oracle.operators(address) on-chain — any wallet the Oracle owner added via addOperator()
 *       Cached for 60 s to avoid an RPC round-trip on every signed request.
 */

import { createPublicClient, http } from "viem";
import { ZEROG_MAINNET, SkillFunOracle_ABI, getAddresses } from "@workspace/abi";
import { cached, cacheKey } from "../services/cache.js";
import { logger } from "./logger.js";

const CHAIN_ID = 16661;
const PLATFORM_OWNER = process.env.DEPLOYER_ADDRESS?.toLowerCase();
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
 *   1. PLATFORM_OWNER env var  — platform deployer
 *   2. ORACLE_OWNER env var    — explicit Oracle-owner override (optional)
 *   3. Oracle.operators(addr)  — on-chain operator, cached 60 s
 *
 * On RPC failure the on-chain check silently fails closed (returns false),
 * so a network outage does not accidentally grant access.
 */
export async function isAdminWallet(walletAddress: string | undefined): Promise<boolean> {
  if (!walletAddress) return false;
  const w = walletAddress.toLowerCase();

  // (a) Platform deployer
  if (PLATFORM_OWNER && w === PLATFORM_OWNER) return true;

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
