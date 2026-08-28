---
name: Oracle Ownable Upgrade
description: SkillFunOracle V3 + SkillNFT UUPS Proxy on 0G Mainnet; Oracle/NFT ownership and backend signer separation
---

# Oracle Ownable Upgrade

## Current live contracts (0G Mainnet, chainId 16661)

| Contract | Address |
|---|---|
| SkillFunOracle V3 | `0xD01885aE4E9d30B44C73E8f9B8ceA04869e70167` |
| SkillNFT UUPS Proxy | `0x16221091Fe04BFEFe54Cd02234946c7eFDB37477` |
| SkillFunVerifierStub | `0x3d1FCb4b625fe38C5fbF0b0186A3a319cc5F0b36` |

## Key design decisions

**Oracle owner**: `0xC56f7063FD6D199ccc443dbbF4283be602D46343` (user's MetaMask wallet). Signs `setVerifiedClaims` directly via MetaMask from the admin panel.

**NFT owner**: `0xC56f7063FD6D199ccc443dbbF4283be602D46343`. Ownership was transferred from the deployer wallet in block `42577130`; transaction `0x376299ba252a427d5f5a14c196090b2e4451e01e291f700d117a48ec1cffcefc`.

**Deployer/storage signer** (`0xbb32…`): no longer owns the NFT and is not an Oracle operator. It remains the server-side signer for 0G Storage uploads. If backend write-oracle is ever needed again, the Oracle owner must call `addOperator(0xbb32…)` via MetaMask.

**`setSkillNFT` is now updateable** (removed one-time restriction). Oracle owner can call it again if SkillNFT is redeployed.

**`setOracle` on SkillNFT**: NFT owner (`0xc56f…`) can call `setOracle(address)` to point SkillNFT at a new Oracle without full redeployment.

**Why:** Previous Oracle had immutable `coldWallet`; SkillNFT had immutable `oracle`. Required full redeploy to change either. Both are now mutable with owner-only access.

## Admin auth (backend)

**Rule:** Admin visibility follows the live Oracle owner and the live SkillNFT owner resolved through `Oracle.skillNFT()`. Server governance actions allow only the explicit platform admin or the live Oracle owner; operators remain claim-writers only.

**Why:** A static owner environment variable can leave a former owner privileged after `transferOwnership`, and a static SkillNFT address can target a retired proxy after `setSkillNFT`.

**How to apply:** Resolve both owners on-chain for authorization and UI state. Treat `ADMIN_WALLET_ADDRESS` as a separate platform role, never as inferred contract ownership.

## Abandoned contracts

- Oracle V1 (immutable coldWallet): `0x8071937558Ed2fD56AcE1d925B6f70BB40E09743`
- Oracle V2 (Ownable, but skillNFT locked): `0xbcf97897300c3cAF412142b973FF4a86Afd99CB8`
- Old SkillNFT (immutable oracle): `0xF119d7FB60f897D79b10b23C843ED706bFB59F79`
