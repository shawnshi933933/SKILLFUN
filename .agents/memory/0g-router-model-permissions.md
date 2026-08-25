---
name: 0G Router model permissions
description: The 0G Router model catalog is broader than the models allowed for an individual API key.
---

The `/models` response is a public catalog, not an authorization check. Model selection must verify access through a completion request, treat `model_not_allowed` as recoverable, try only a bounded number of ranked chat candidates, and cache only a model that returns an accepted completion.

**Why:** A model can appear in the catalog while the current API key is restricted to a different model or model ID variant, causing a 403 if the catalog is trusted blindly.

**How to apply:** Keep explicit model configuration as the first attempt, refresh discovery only on demand or permission failure, and return a sanitized configuration error when bounded recovery is exhausted.