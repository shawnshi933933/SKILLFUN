---
name: Skill Mint identity
description: Stable identity and content rules for preventing duplicate Skill NFTs across GitHub URL variants.
---

Treat a Skill's stable source identity as its lowercased GitHub owner/repository plus Skill directory. Ignore whether the URL names a branch or an immutable commit. Never use the 0G Storage root as a content identity.

**Why:** Each 0G upload encrypts a manifest envelope with fresh random key material and IV, so identical source content can produce different encrypted bytes and roots. GitHub branch and commit URLs can also resolve to the same file while differing as strings. Different GitHub paths may legitimately contain identical content.

**How to apply:** Manual Mint uniqueness uses canonical GitHub Skill identity and must keep different paths distinct even when content matches. Ranked Mint may additionally deduplicate normalized content. Enforce source checks before Storage upload or chain submission.