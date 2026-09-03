---
name: Ranked Mint side-effect recovery
description: Recovery rule for Storage uploads or Mint submissions that succeed before local persistence completes.
---

Once a Storage upload or Mint transaction has been submitted, preserve the candidate in a non-retryable state and reconcile the known root hash or transaction hash. Never automatically repeat the external side effect.

Persist the parent Skill record before assigning its foreign-keyed ID to the Ranked Mint candidate.

**Why:** A confirmed Storage upload was followed by a foreign-key failure, and a confirmed Mint briefly lacked a receipt due to RPC timing. Retrying either operation could duplicate fees or assets.

**How to apply:** Record submission identifiers as early as possible, poll receipts through temporary not-found responses, and restore local state from confirmed chain/Storage evidence.