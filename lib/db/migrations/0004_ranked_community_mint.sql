DO $$ BEGIN
  CREATE TYPE "ranked_mint_run_status" AS ENUM ('pending','dry_running','ready','running','paused','completed','failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ranked_mint_candidate_status" AS ENUM ('discovered','checking','staged','uploading','minting','minted','skipped','failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ranked_mint_runs" (
  "id" text PRIMARY KEY,
  "source" text NOT NULL DEFAULT 'https://skills.sh/',
  "snapshot_at" timestamptz,
  "status" "ranked_mint_run_status" NOT NULL DEFAULT 'pending',
  "limit" integer NOT NULL DEFAULT 1000,
  "target" integer NOT NULL DEFAULT 1000,
  "batch_size" integer NOT NULL DEFAULT 100,
  "current_batch" integer NOT NULL DEFAULT 0,
  "budget_limit_wei" text NOT NULL,
  "spent_wei" text NOT NULL DEFAULT '0',
  "reserved_wei" text NOT NULL DEFAULT '0',
  "worker_id" text,
  "lease_until" timestamptz,
  "sample_completed_at" timestamptz,
  "error" text,
  "created_by" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "ranked_mint_candidates" (
  "id" text PRIMARY KEY,
  "run_id" text NOT NULL REFERENCES "ranked_mint_runs"("id") ON DELETE CASCADE,
  "rank" integer NOT NULL,
  "skill_name" text NOT NULL,
  "repo_url" text NOT NULL,
  "skill_path" text NOT NULL,
  "source_identity" text NOT NULL,
  "skills_sh_url" text NOT NULL,
  "install_count" integer NOT NULL DEFAULT 0,
  "source_commit" text,
  "source_file" text,
  "content_sha256" text,
  "license" text,
  "license_url" text,
  "status" "ranked_mint_candidate_status" NOT NULL DEFAULT 'discovered',
  "reason" text,
  "ai_status" text NOT NULL DEFAULT 'pending',
  "ai_meta" jsonb DEFAULT '{}'::jsonb,
  "skill_id" text REFERENCES "skills"("skill_id") ON DELETE SET NULL,
  "skill_uri" text,
  "root_hash" text,
  "aes_key" text,
  "storage_tx_seq" integer,
  "token_id" integer,
  "tx_hash" text,
  "spend_wei" text NOT NULL DEFAULT '0',
  "retry_count" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "ranked_mint_events" (
  "id" text PRIMARY KEY,
  "run_id" text NOT NULL REFERENCES "ranked_mint_runs"("id") ON DELETE CASCADE,
  "candidate_id" text REFERENCES "ranked_mint_candidates"("id") ON DELETE SET NULL,
  "label" text NOT NULL,
  "detail" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "ranked_mint_runs_status_idx" ON "ranked_mint_runs"("status");
CREATE INDEX IF NOT EXISTS "ranked_mint_runs_created_idx" ON "ranked_mint_runs"("created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "ranked_mint_candidate_run_identity_unique" ON "ranked_mint_candidates"("run_id","source_identity");
CREATE INDEX IF NOT EXISTS "ranked_mint_candidate_run_rank_idx" ON "ranked_mint_candidates"("run_id","rank");
CREATE INDEX IF NOT EXISTS "ranked_mint_candidate_run_status_idx" ON "ranked_mint_candidates"("run_id","status");
CREATE INDEX IF NOT EXISTS "ranked_mint_events_run_created_idx" ON "ranked_mint_events"("run_id","created_at");