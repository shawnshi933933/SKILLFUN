---
name: Cross-environment confirmed Mint merges
description: Safety rules for copying already-confirmed mainnet Mint records between isolated databases.
---

Only append confirmed records after reconciling token ID, transaction hash, canonical source, content hash, Storage root, and Skill identity. Treat any disagreement as a hard conflict, and never retry the chain or Storage side effects.

**Why:** Development and production can use separate databases while sharing the same mainnet contracts and Storage. Replaying a database-isolated Mint would duplicate irreversible side effects.

**How to apply:** Require the production schema to be published before copying audit data. Make the core Skill/index phase and audit phase independently resumable, preserve non-empty production fields, and verify a second run inserts nothing. Derived aggregates such as leaderboard totals must be recomputed from production source records rather than inferred from copied `counted` markers.