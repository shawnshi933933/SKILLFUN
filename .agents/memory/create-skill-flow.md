---
name: Create Skill flow
description: Product sequencing rule for source verification, ownership selection, and wallet or GitHub checks in the Create Skill flow.
---

Validate the GitHub Skill source and its supported manifest before presenting ownership selection, wallet connection, or GitHub ownership verification.

**Why:** Source validation is the lowest-friction prerequisite. Asking users to authenticate or connect a wallet before confirming that a repository is eligible adds avoidable drop-off and can make the flow feel like an unnecessary gate.

**How to apply:** Keep the first step focused on the repository, manifest status, and metadata prefill. Once a valid source is confirmed, make ownership the explicit next decision and show only the credentials that the chosen ownership path requires.