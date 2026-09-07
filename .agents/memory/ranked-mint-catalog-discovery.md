---
name: Ranked Mint catalog discovery
description: Durable source policy for discovering the complete skills.sh catalog from Replit.
---

Use the official dynamic skills.sh sitemap index and all advertised Skill sitemap shards when Vercel OIDC is unavailable. Treat the authenticated API as authoritative only when its pagination metadata and row identities are internally consistent. Never treat homepage HTML as a complete catalog.

**Why:** skills.sh API authentication depends on short-lived Vercel OIDC credentials that Replit cannot issue. Homepage HTML exposed only a changing subset and caused production discovery to stop at rank 264, while the public sitemaps exposed at least 20,000 ordered Skill URLs.

**How to apply:** Catalog reads must be bounded and fail closed on untrusted hosts, redirects, malformed documents, incomplete pagination, or network interruption. A source is “exhausted” only after every advertised row or sitemap shard has been traversed.