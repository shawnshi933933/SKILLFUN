---
name: Managed PostgreSQL schema changes
description: Project decision for applying development and production database schema changes
---

Use the Drizzle schema as the source of truth, apply it to development through the project’s schema-push flow, and let Replit Publish diff and apply development schema changes to production. Do not add custom production migration scripts, deploy-time schema pushes, or startup DDL.

**Why:** Replit-managed PostgreSQL has two supported application points—post-merge for development and Publish for production. Additional migration paths can mutate production on every deploy and conflict with the platform’s guarded diff/rename flow.

**How to apply:** Update the schema, push and verify development, audit production read-only when compatibility is uncertain, then publish so the platform can surface and apply the production diff.