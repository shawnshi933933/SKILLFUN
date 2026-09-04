---
name: Ranked Mint license policy
description: Product decision for how automated Ranked Mint handles repository license findings.
---

All Ranked Mint license outcomes—including missing, unknown, conflicting, and non-permissive licenses—are advisory only and must not block an otherwise valid candidate. Keep the detected value, source, warning, and audit event visible throughout the candidate lifecycle.

**Why:** The manual Mint flow permits valid Skill sources without a recognized license, and the product owner explicitly chose consistent non-blocking behavior for every license category.

**How to apply:** Preserve immutable-source verification, content safety scanning, duplicate detection, budget controls, and side-effect fencing as hard gates. Do not turn license detection back into a skip/failure condition.