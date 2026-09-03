---
name: Skill Mint identity
description: Stable identity and content rules for preventing duplicate Skill NFTs across GitHub URL variants.
---

Treat a Skill's stable source identity as its lowercased GitHub owner/repository plus Skill directory. Ignore whether the URL names a branch or an immutable commit. Use a SHA-256 fingerprint of normalized raw Skill text as an independent duplicate check. Never use the 0G Storage root as a content identity.

**Why:** Each 0G upload encrypts a manifest envelope with fresh random key material and IV, so identical source content can produce different encrypted bytes and roots. GitHub branch and commit URLs can also resolve to the same file while differing as strings.

**How to apply:** Enforce both checks before any Storage upload or chain transaction. Reuse the same normalized content fingerprint for Mint preparation, Ranked Mint validation, and update no-change detection. Keep different Skill directories in one repository distinct.