---
name: Signer role separation
description: Durable security boundary between 0G Storage payment keys and NFT/Oracle governance signing.
---

# Signer role separation

## Rule

Use a low-privilege signer for 0G Storage uploads and a separately configured
signer for any optional server-side NFT or Oracle transaction. Storage uploads
must reject a signer that is the SkillNFT owner, Oracle owner, or an Oracle
operator. Browser-wallet Claim writes remain the preferred governance path.

**Why:** A Storage payer is exposed to regular server upload activity. Reusing
it for contract governance makes a server compromise capable of changing NFT
or Oracle state.

**How to apply:** Prefer the named Storage configuration and keep any legacy
key support limited to uploads during an explicit migration window. Never add a
fallback from management code to the Storage key; missing server management
configuration must fail with a clear error. Keep governance-only API actions
separate from the narrower Oracle-operator authorization used for claim work.