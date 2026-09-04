---
name: Ranked Mint content policy
description: Product decision that automated Ranked Mint does not judge or block Skill instruction text.
---

Ranked Mint must not scan, classify, skip, or fail a candidate because its `SKILL.md` contains prompt-injection terminology, system-prompt discussion, shell commands, or other dangerous-looking instructional text.

**Why:** Legitimate Skills frequently document these concepts, and keyword scanning produced many false positives. The product owner explicitly chose a source-driven Mint pipeline rather than content moderation.

**How to apply:** Mint when the exact manifest can be frozen and passes identity, duplicate, budget, Storage, signer, and chain-integrity controls. Execution may verify the frozen content hash, but must not inspect the content semantically as a gate.