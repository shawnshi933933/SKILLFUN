---
name: Ranked Mint control sessions
description: Authentication and execution boundaries for unattended Ranked Mint administration.
---

One wallet proof should establish a narrowly scoped, expiring server session for Ranked Mint controls. Read polling, report downloads, pause, retry, and batch control use that session rather than consuming a new nonce and prompting for another signature.

**Why:** The server signer performs Storage and chain operations. Requiring a wallet signature for every browser poll adds no transaction security and makes unattended execution impossible.

**How to apply:** Keep wallet proof mandatory when opening or renewing the session, bind it to the authorized wallet, enforce expiry server-side, and continue checking live governance and signer permissions before external operations. A started automatic run should process all eligible items until completion, budget stop, explicit pause, or fail-closed ambiguity.