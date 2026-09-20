/**
 * Galxe REST credential endpoint.
 *
 * Galxe replaces `$address` with the wallet being verified, then evaluates
 * `resp.minted` in its single-dimensional credential expression.
 */
import { Router } from "express";
import { count, eq } from "drizzle-orm";
import { db, skillMintRecordsTable } from "@workspace/db";
import { apiError, ErrorCode } from "../lib/errors.js";

const router = Router();
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * GET /api/galxe/skill-mint?address=0x...
 *
 * The minter projection is populated from the deployed SkillNFT V3 contract's
 * `minter(tokenId)` value. This deliberately checks who registered a Skill,
 * not the current ERC-721 owner, because ownership can change after minting.
 */
router.get("/galxe/skill-mint", async (req, res) => {
  const address = typeof req.query.address === "string" ? req.query.address : undefined;
  if (!address || !EVM_ADDRESS.test(address)) {
    apiError(res, ErrorCode.INVALID_INPUT, "address query parameter must be a valid EVM address (0x...)");
    return;
  }

  try {
    const wallet = address.toLowerCase();
    const [result] = await db
      .select({ mintCount: count() })
      .from(skillMintRecordsTable)
      .where(eq(skillMintRecordsTable.minterAddress, wallet));
    const mintCount = Number(result?.mintCount ?? 0);

    // Keep this response compact and stable: Galxe needs JSON within 5 seconds.
    res.json({ address: wallet, minted: mintCount > 0, mintCount });
  } catch {
    apiError(res, ErrorCode.RPC_ERROR, "Unable to verify Skill mint status");
  }
});

export default router;
