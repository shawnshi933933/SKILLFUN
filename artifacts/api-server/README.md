# SkillFun API Server — Production Wallet Roles

## Role separation

The production service intentionally separates chain governance from 0G Storage
payments. Do not reuse a high-privilege owner or Oracle signer for uploads.

| Role | Who signs | Required permissions |
| --- | --- | --- |
| SkillNFT owner | Governance wallet / multisig | Owns the SkillNFT proxy and configures Oracle or Verifier |
| Oracle owner | Governance wallet / multisig | Manages Oracle operators and can write verified claims |
| Storage uploader | Server-side low-privilege wallet | Pays 0G Flow fees for encrypted skill and asset uploads only |
| Optional admin signer | Server-side low-privilege wallet | Only the exact Oracle/NFT permissions needed for automated contract writes |
| Self-mint creator | Connected user wallet | Signs `registerSkill()` and receives the NFT in My Repo mode |

On the current 0G mainnet deployment, the NFT and Oracle owner is
`0xc56f7063fd6d199ccc443dbbf4283be602d46343`. The existing server wallet
`0xbb32…A368` is the Storage uploader and must not become an NFT owner, Oracle
owner, or Oracle operator.

## Environment variables

### Storage uploads

- `STORAGE_UPLOADER_PRIVATE_KEY` — preferred secret for the low-privilege
  uploader wallet. This wallet pays 0G Flow fees for `skill.md` and public
  assets.
- `DEPLOYER_PRIVATE_KEY` — temporary compatibility fallback for Storage only.
  The API logs a warning when it is used. It is not accepted for server-side
  NFT or Oracle writes.
- `ZG_STORAGE_NODES`, `ZG_FLOW_CONTRACT`, `ZEROG_RPC_URL` — optional 0G
  endpoint overrides.

Before every Storage upload, the API reads the current SkillNFT owner, Oracle
owner, and Oracle operator map. It rejects the upload if the Storage signer has
any of those governance privileges.

### Admin and governance

- `ADMIN_WALLET_ADDRESS` — public address allowed to access platform admin
  routes. Configure it as the governance wallet, not the Storage uploader.
- `ORACLE_OWNER_ADDRESS` — public Oracle owner address allowed to use the
  admin routes.
- `ADMIN_PRIVATE_KEY` — optional secret for automated server-side NFT minting
  or Oracle writes. It must belong to a dedicated signer with the corresponding
  on-chain permission. Without it, those server-side operations return an
  explicit configuration error.

The normal Admin Claims flow does not require `ADMIN_PRIVATE_KEY`: the
governance wallet or an Oracle operator signs `setVerifiedClaims()` directly in
the browser wallet. Oracle operator authority should remain limited to that
claim-verification workflow; server-side minting and cache administration
require the governance admin wallet.

### Galxe credential verification

Configure an **Import Your Own Data → REST → Single Dimension** credential in
Galxe with the following values:

| Field | Value |
| --- | --- |
| Endpoint | `https://<your-api-host>/api/galxe/skill-mint?address=$address` |
| Method | `GET` |
| Header | None |
| Expression | `function(resp) { return resp && resp.minted === true ? 1 : 0; }` |

The endpoint checks the V3 contract's indexed original minter, not the current
NFT owner. A transferred Skill therefore continues to count for the wallet
that minted it. It returns JSON shaped as
`{ "address": "0x...", "minted": true, "mintCount": 1 }`.

The API explicitly permits Galxe's `https://dashboard.galxe.com` CORS
preflight. If the production load balancer, WAF, or firewall applies an IP
allow-list, also allow Galxe's documented outbound IPs: `35.185.209.0` and
`35.203.155.18`. The endpoint must be publicly reachable over HTTPS on port
443 (or HTTP on port 80) and return within five seconds.

## Operational behavior

- **Self-mint remains user-signed.** The API prepares and uploads encrypted
  content; the connected user signs `registerSkill()` directly.
- **Community Registration remains user-signed.** The user signs the NFT
  registration; the SkillNFT contract receives custody until a verified claim.
- **Server-side minting is optional.** It is disabled until `ADMIN_PRIVATE_KEY`
  is configured and never uses the Storage uploader as a fallback.
- **Do not store a governance private key in the API service.** Use a browser
  wallet or multisig for owner actions, and a scoped hot wallet only when
  automated contract writes are genuinely required.
