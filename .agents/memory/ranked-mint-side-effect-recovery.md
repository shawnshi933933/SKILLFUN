---
name: Ranked Mint side-effect recovery
description: Recovery rule for Storage uploads or Mint submissions that succeed before local persistence completes.
---

Once a Storage upload or Mint transaction has been submitted, preserve the candidate in a non-retryable state and reconcile the known root hash or transaction hash. Never automatically repeat the external side effect.

Persist the parent Skill record before assigning its foreign-keyed ID to the Ranked Mint candidate.

Worker-acquisition conflicts are control-plane conflicts, not Run failures. A duplicate Start or Continue request must never overwrite the status owned by the active worker.

Budget reservation and candidate claiming must be one fenced operation. Confirmation is a monotonic compare-and-set shared by workers and reconcilers; only its winner may charge spend or release the reservation.

**Why:** A confirmed Storage upload was followed by a foreign-key failure, and a confirmed Mint briefly lacked a receipt due to RPC timing. Separately, a stale UI response allowed a second Start request to mark an active Run failed. Retrying external operations could duplicate fees or assets, while overwriting the Run status can stop the legitimate worker.

**How to apply:** Record submission identifiers as early as possible, poll receipts through temporary not-found responses, restore local state from confirmed chain/Storage evidence, fence side effects with the active lease, and never move a confirmed candidate backward.