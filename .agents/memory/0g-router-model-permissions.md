---
name: 0G Router model permissions
description: The 0G Router model catalog is broader than the models allowed for an individual API key.
---

The `/models` response is a public catalog, not an authorization check. Model selection must verify access through a completion request, treat `model_not_allowed` as recoverable, and try only a bounded number of ranked chat candidates. When pricing is present, rank recognized chat candidates by combined prompt and completion cost before probing them.

**Why:** A model can appear in the catalog while the current API key is restricted to a different model or model ID variant, causing a 403 if the catalog is trusted blindly. Repeated rediscovery can also move the service away from a deliberately chosen cheap model without an actual failure.

**How to apply:** Keep explicit model configuration as the first attempt. Persist the successfully validated automatic selection and reuse it indefinitely; re-read the catalog only when that saved model is explicitly rejected or missing. Return a sanitized configuration error when bounded recovery is exhausted.