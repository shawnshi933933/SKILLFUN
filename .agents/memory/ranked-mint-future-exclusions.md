---
name: Ranked Mint future exclusions
description: Product rules for manually preventing a Ranked candidate from returning in later Runs.
---

An administrator may reversibly exclude a failed or skipped Ranked Mint candidate from future Runs, but only when its exact canonical GitHub repository and Skill path are known. Never infer an exclusion by slug or broaden it to an entire repository.

**Why:** Stable failures can waste repeated download and analysis work, while repositories commonly contain multiple independent Skills that must remain eligible.

**How to apply:** Keep the historical candidate status and reason unchanged, record actor/time audit metadata, filter the exact identity before source download, and reject ambiguous or repository-only exclusion attempts.