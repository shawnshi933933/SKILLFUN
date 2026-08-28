/**
 * admin-auth.ts
 *
 * Shared async helper for admin-route authorization.
 * A wallet is considered an admin if it matches ANY of:
 *   (a) ADMIN_WALLET_ADDRESS env var       — explicitly configured platform admin
 *   (b) live Oracle owner                  — read from owner()
 *   (c) live SkillNFT owner                — resolved through Oracle.skillNFT()
 *   (d) Oracle.operators(address) on-chain — any wallet the Oracle owner added via addOperator()
 *       Cached for 60 s to avoid an RPC round-trip on every signed request.
 */

import { createPublicClient, http } from "viem";
import { ZEROG_MAINNET, SkillFunOracle_ABI, SkillNFTV3_ABI, getAddresses } from "@workspace/abi";
import { cached, cacheKey } from "../services/cache.js";
import { logger } from "./logger.js";

const CHAIN_ID = 16661;
const PLATFORM_ADMIN = process.env.ADMIN_WALLET_ADDRESS?.toLowerCase();

const addresses      = getAddresses(CHAIN_ID);
const ORACLE_ADDRESS = addresses.SkillFunOracle as `0x${string}`;

/** 60 s TTL for Oracle operator membership cache */
const TTL_OPERATOR_MS = 60_000;

const publicClient = createPublicClient({
  chain:     ZEROG_MAINNET,
  transport: http(process.env.ZEROG_RPC_URL ?? "https://evmrpc.0g.ai"),
});

async function getLiveOwners(): Promise<{
  oracleOwner: string;
  skillNftOwner: string | null;
}> {
  const oracleOwner = await publicClient.readContract({
    address: ORACLE_ADDRESS,
    abi: SkillFunOracle_ABI,
    functionName: "owner",
  });

  try {
    const skillNftAddress = await publicClient.readContract({
      address: ORACLE_ADDRESS,
      abi: SkillFunOracle_ABI,
      functionName: "skillNFT",
    });
    const pointer = String(skillNftAddress) as `0x${string}`;
    if (!/^0x0{40}$/i.test(pointer)) {
      const skillNftOwner = await publicClient.readContract({
        address: pointer,
        abi: SkillNFTV3_ABI,
        functionName: "owner",
      });
      return {
        oracleOwner: String(oracleOwner),
        skillNftOwner: String(skillNftOwner),
      };
    }
  } catch (err) {
    logger.warn({ err }, "admin-auth: live SkillNFT owner check failed");
  }

  return { oracleOwner: String(oracleOwner), skillNftOwner: null };
}

/**
 * Returns true when `walletAddress` is authorised to perform admin actions.
 *
 * Checks (in order, short-circuits on first match):
 *   1. PLATFORM_ADMIN env var  — explicitly configured platform admin
 *   2. Live Oracle or SkillNFT contract owner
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

  // Current contract owners must retain Admin visibility after ownership is
  // transferred. These reads are intentionally live so a newly transferred
  // owner is not blocked by a stale authorization cache.
  try {
    const { oracleOwner: liveOracleOwner, skillNftOwner: liveSkillNftOwner } =
      await getLiveOwners();
    if (
      liveOracleOwner.toLowerCase() === w ||
      liveSkillNftOwner?.toLowerCase() === w
    ) {
      return true;
    }
  } catch (err) {
    logger.warn({ address: w, err }, "admin-auth: contract owner check failed");
  }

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
export async function isGovernanceAdminWallet(walletAddress: string | undefined): Promise<boolean> {
  if (!walletAddress) return false;
  const w = walletAddress.toLowerCase();
  if (PLATFORM_ADMIN && w === PLATFORM_ADMIN) return true;

  try {
    const { oracleOwner } = await getLiveOwners();
    return oracleOwner.toLowerCase() === w;
  } catch (err) {
    logger.warn({ address: w, err }, "admin-auth: governance owner check failed — denying access");
    return false;
  }
}
