---
name: Ranked Mint signer exception
description: Explicitly authorized exception for using the deployer wallet after governance ownership was transferred.
---

The deployer wallet may be used for Community Ranked Mint only when the explicit deployer-fallback switch is enabled. It must never become an automatic fallback.

**Why:** The user confirmed that the deployer wallet's owner authority was transferred away and explicitly authorized its use for Community Mint. A live preflight still needs to reject the wallet if it is currently the SkillNFT owner, Oracle owner, or Oracle operator.

**How to apply:** Keep the exception auditable and opt-in. Prefer a dedicated signer for new environments, and retain live chain-role validation before every batch execution.