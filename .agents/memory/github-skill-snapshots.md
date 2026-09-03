---
name: GitHub Skill snapshots
description: Reliable immutable repository acquisition for Ranked Mint Skill discovery.
---

Ranked Mint repository discovery should resolve a commit and inspect the matching GitHub codeload archive at arbitrary directory depth. Do not depend on anonymous GitHub repository, tree, or contents API quotas for Skill acquisition.

**Why:** API rate limits and truncated/failed tree requests caused valid nested manifests to be mislabeled as missing, including Skills several directories below the repository root.

**How to apply:** Bound compressed and expanded archive sizes, extract only required manifests and license files, freeze source identity to the resolved commit, and keep license and content-safety checks fail closed. Rechecks of completed runs may restage skipped or failed candidates without altering already minted candidates.