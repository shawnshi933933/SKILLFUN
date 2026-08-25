---
name: Manifest analysis transport
description: Reliable transport boundary for AI analysis of GitHub Skill manifests in production.
---

For AI analysis, browser requests must send only the repository reference and selected manifest file type. The API must re-fetch and validate the manifest server-side before it sends content to the AI provider.

**Why:** Production edge filtering can reject some otherwise valid raw Skill file bodies with a 403 before the API receives them, while development accepts the same content. Sending only the stable repository reference avoids this environment-specific failure and keeps raw content out of the browser-to-API analysis request.

**How to apply:** Keep the Create Skill GET validation path and AI POST resolution aligned. Preserve the GitHub session token for private repository reads, reject README fallback for AI analysis, reject stale selected file types, and make GitHub authorization, rate-limit, and availability failures actionable.