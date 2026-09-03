/**
 * Append confirmed Dev Mint data to production without DDL, deletes, re-mints,
 * or storage uploads. The production schema must already exist; schema changes
 * belong to the Replit Publish flow.
 *
 * Usage:
 *   node scripts/merge-confirmed-dev-mints.mjs
 *   node scripts/merge-confirmed-dev-mints.mjs --allow-missing-audit
 */
import pg from "pg";

const { Pool } = pg;
const allowMissingAudit = process.argv.includes("--allow-missing-audit");
const auditTables = ["ranked_mint_runs", "ranked_mint_candidates", "ranked_mint_events"];
const safeStatuses = new Set(["minted", "skipped", "failed"]);

if (!process.env.DATABASE_URL || !process.env.PROD_DATABASE_URL) {
  throw new Error("DATABASE_URL and PROD_DATABASE_URL are required");
}

const devPool = new Pool({ connectionString: process.env.DATABASE_URL });
const prodPool = new Pool({ connectionString: process.env.PROD_DATABASE_URL });

function lower(value) {
  return value == null ? null : String(value).toLowerCase();
}

function sourceKey(value) {
  return value == null ? null : String(value).trim().replace(/\/+$/, "").toLowerCase();
}

function equalNullable(left, right) {
  return left == null || right == null || String(left) === String(right);
}

function safeReport(report) {
  return JSON.stringify(report, null, 2);
}

async function tableExists(client, table) {
  const result = await client.query(
    "SELECT to_regclass($1) IS NOT NULL AS exists",
    [`public.${table}`],
  );
  return result.rows[0].exists;
}

async function loadDevData() {
  const confirmed = await devPool.query(`
    SELECT
      c.id AS candidate_id, c.run_id, c.rank, c.skill_name, c.repo_url,
      c.skill_path, c.source_identity, c.skills_sh_url, c.install_count,
      c.source_commit, c.source_file, c.content_sha256, c.license,
      c.license_url, c.status AS candidate_status, c.reason AS candidate_reason,
      c.ai_status, c.ai_meta, c.skill_id, c.skill_uri, c.root_hash,
      c.aes_key, c.storage_tx_seq, c.token_id, c.tx_hash, c.spend_wei,
      c.retry_count, c.created_at AS candidate_created_at,
      c.updated_at AS candidate_updated_at,
      s.repo_url AS skill_repo_url, s.skill_uri AS skill_skill_uri,
      s.root_hash AS skill_root_hash, s.content_version, s.manifest_owner,
      s.mint_status, s.review_status, s.owner_address, s.meta AS skill_meta,
      s.created_at AS skill_created_at, s.updated_at AS skill_updated_at,
      m.tx_hash AS indexed_tx_hash, m.block_number, m.block_hash,
      m.log_index, m.minted_at, m.minter_address, m.market_eligible,
      m.counted_at
    FROM ranked_mint_candidates c
    JOIN skills s ON s.skill_id = c.skill_id
    JOIN skill_mint_records m ON m.token_id = c.token_id
    WHERE c.status = 'minted'
      AND c.token_id IS NOT NULL
      AND c.tx_hash IS NOT NULL
      AND s.mint_status IN ('minted', 'claimed')
    ORDER BY c.token_id
  `);
  return confirmed.rows;
}

async function loadProdCore(client) {
  const [skills, mints] = await Promise.all([
    client.query("SELECT * FROM skills"),
    client.query("SELECT * FROM skill_mint_records"),
  ]);
  return { skills: skills.rows, mints: mints.rows };
}

function validateDevRow(row) {
  const problems = [];
  if (!row.indexed_tx_hash || lower(row.indexed_tx_hash) !== lower(row.tx_hash)) {
    problems.push("dev indexed tx hash does not match candidate tx hash");
  }
  if (row.token_id == null || !/^\d+$/.test(String(row.token_id))) {
    problems.push("missing or invalid tokenId");
  }
  if (!row.root_hash || !row.skill_uri || !row.aes_key || !row.content_sha256) {
    problems.push("missing Storage/content metadata");
  }
  return problems;
}

function planCoreRows(rows, prod) {
  const report = {
    source: "development",
    confirmed: rows.length,
    existing: [],
    appended: [],
    conflicts: [],
    audit: { status: "not-run" },
  };

  for (const row of rows) {
    const problems = validateDevRow(row);
    const prodMint = prod.mints.find(item => Number(item.token_id) === Number(row.token_id));
    const prodTx = prod.mints.find(item => lower(item.tx_hash) === lower(row.tx_hash));
    const prodSkillById = prod.skills.find(item => item.skill_id === row.skill_id);
    const prodSkillByToken = prod.skills.find(item => Number(item.token_id) === Number(row.token_id));
    const prodSkillBySource = prod.skills.find(item => sourceKey(item.repo_url) === sourceKey(row.skill_repo_url));
    const prodSkillByRoot = prod.skills.find(item => lower(item.root_hash) === lower(row.skill_root_hash));
    const sameSkill = prodSkillById || prodSkillByToken || prodSkillBySource || prodSkillByRoot;

    if (prodMint && lower(prodMint.tx_hash) !== lower(row.tx_hash)) {
      problems.push(`production token ${row.token_id} has a different tx hash`);
    }
    if (prodTx && Number(prodTx.token_id) !== Number(row.token_id)) {
      problems.push(`production tx hash is already attached to token ${prodTx.token_id}`);
    }
    if (prodSkillByToken && prodSkillByToken.skill_id !== row.skill_id) {
      problems.push(`production token ${row.token_id} is attached to another Skill`);
    }
    if (prodSkillBySource && prodSkillBySource.skill_id !== row.skill_id) {
      problems.push("production canonical source is attached to another Skill");
    }
    if (prodSkillByRoot && prodSkillByRoot.skill_id !== row.skill_id) {
      problems.push("production Storage root is attached to another Skill");
    }
    if (prodSkillById) {
      if (prodSkillById.token_id != null && Number(prodSkillById.token_id) !== Number(row.token_id)) {
        problems.push("production skillId is attached to another token");
      }
      if (sourceKey(prodSkillById.repo_url) !== sourceKey(row.skill_repo_url)) problems.push("production repo URL conflicts");
      if (!equalNullable(prodSkillById.root_hash, row.skill_root_hash)) problems.push("production root hash conflicts");
      if (!equalNullable(prodSkillById.skill_uri, row.skill_skill_uri)) problems.push("production Skill URI conflicts");
      if (!equalNullable(prodSkillById.aes_key, row.aes_key)) problems.push("production AES key conflicts");
      if (sourceKey(prodSkillById.manifest_owner) !== sourceKey(row.manifest_owner)) problems.push("production manifest owner conflicts");
    }

    if (problems.length) {
      report.conflicts.push({ tokenId: row.token_id, skillId: row.skill_id, reasons: problems });
    } else if (prodMint && sameSkill) {
      report.existing.push({ tokenId: row.token_id, skillId: row.skill_id, txHash: row.tx_hash });
    } else {
      report.appended.push({ tokenId: row.token_id, skillId: row.skill_id, txHash: row.tx_hash });
    }
  }
  return report;
}

async function applyCore(client, rows, report) {
  if (report.conflicts.length) throw new Error(`Fail-closed: ${report.conflicts.length} migration conflicts`);
  await client.query("BEGIN");
  try {
    for (const row of rows) {
      await client.query(`
        INSERT INTO skills (
          skill_id, token_id, repo_url, skill_uri, root_hash, content_version,
          manifest_owner, mint_status, review_status, owner_address, aes_key,
          meta, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        ON CONFLICT (skill_id) DO UPDATE SET
          token_id = COALESCE(skills.token_id, EXCLUDED.token_id),
          skill_uri = COALESCE(skills.skill_uri, EXCLUDED.skill_uri),
          root_hash = COALESCE(skills.root_hash, EXCLUDED.root_hash),
          aes_key = COALESCE(skills.aes_key, EXCLUDED.aes_key),
          meta = COALESCE(EXCLUDED.meta, '{}'::jsonb) || COALESCE(skills.meta, '{}'::jsonb),
          mint_status = CASE WHEN skills.mint_status = 'claimed' THEN 'claimed'::mint_status ELSE 'minted'::mint_status END,
          updated_at = now()
      `, [
        row.skill_id, row.token_id, row.skill_repo_url, row.skill_skill_uri,
        row.skill_root_hash, row.content_version, row.manifest_owner,
        row.mint_status, row.review_status, row.owner_address, row.aes_key,
        row.skill_meta ?? {}, row.skill_created_at, row.skill_updated_at,
      ]);

      await client.query(`
        INSERT INTO skill_mint_records (
          token_id, skill_id, minter_address, tx_hash, block_number,
          block_hash, log_index, minted_at, market_eligible, counted_at,
          created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT (token_id) DO UPDATE SET
          skill_id = COALESCE(skill_mint_records.skill_id, EXCLUDED.skill_id),
          minter_address = COALESCE(skill_mint_records.minter_address, EXCLUDED.minter_address),
          tx_hash = COALESCE(skill_mint_records.tx_hash, EXCLUDED.tx_hash),
          block_number = COALESCE(skill_mint_records.block_number, EXCLUDED.block_number),
          block_hash = COALESCE(skill_mint_records.block_hash, EXCLUDED.block_hash),
          log_index = COALESCE(skill_mint_records.log_index, EXCLUDED.log_index),
          minted_at = COALESCE(skill_mint_records.minted_at, EXCLUDED.minted_at),
          market_eligible = skill_mint_records.market_eligible OR EXCLUDED.market_eligible,
          counted_at = COALESCE(skill_mint_records.counted_at, EXCLUDED.counted_at),
          updated_at = now()
      `, [
        row.token_id, row.skill_id, row.minter_address, row.tx_hash,
        row.block_number, row.block_hash, row.log_index, row.minted_at,
        true, row.counted_at, row.minted_at ?? row.skill_updated_at,
        row.skill_updated_at,
      ]);
    }

    const affectedWallets = [...new Set(
      rows.map(row => lower(row.minter_address)).filter(Boolean),
    )];
    for (const wallet of affectedWallets) {
      await client.query(`
        INSERT INTO mint_leaderboard_totals (wallet_address, mint_count, updated_at)
        SELECT $1, count(*)::integer, now()
        FROM skill_mint_records
        WHERE lower(minter_address) = $1
          AND market_eligible = true
          AND counted_at IS NOT NULL
        ON CONFLICT (wallet_address) DO UPDATE SET
          mint_count = EXCLUDED.mint_count,
          updated_at = now()
      `, [wallet]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function migrateAudit(client, devClient, rows, report) {
  const present = Object.fromEntries(await Promise.all(
    auditTables.map(async table => [table, await tableExists(client, table)]),
  ));
  const missing = auditTables.filter(table => !present[table]);
  if (missing.length) {
    report.audit = { status: "blocked", missingTables: missing, message: "Publish the current development schema, then rerun this script" };
    if (!allowMissingAudit) throw new Error(`Production audit schema is missing: ${missing.join(", ")}`);
    return;
  }

  const runIds = [...new Set(rows.map(row => row.run_id))];
  const devRuns = (await devClient.query("SELECT * FROM ranked_mint_runs WHERE id = ANY($1::text[])", [runIds])).rows;
  const devCandidates = (await devClient.query(
    "SELECT * FROM ranked_mint_candidates WHERE run_id = ANY($1::text[]) AND status = ANY($2::ranked_mint_candidate_status[])",
    [runIds, [...safeStatuses]],
  )).rows;
  const candidateIds = devCandidates.map(row => row.id);
  const devEvents = candidateIds.length
    ? (await devClient.query(
      "SELECT * FROM ranked_mint_events WHERE run_id = ANY($1::text[]) AND (candidate_id IS NULL OR candidate_id = ANY($2::text[]))",
      [runIds, candidateIds],
    )).rows
    : (await devClient.query("SELECT * FROM ranked_mint_events WHERE run_id = ANY($1::text[]) AND candidate_id IS NULL", [runIds])).rows;

  await client.query("BEGIN");
  try {
    for (const run of devRuns) {
      await client.query(`
        INSERT INTO ranked_mint_runs (
          id, source, snapshot_at, status, "limit", target, batch_size,
          current_batch, budget_limit_wei, spent_wei, reserved_wei, worker_id,
          lease_until, sample_completed_at, error, created_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        ON CONFLICT (id) DO NOTHING
      `, [
        run.id, run.source, run.snapshot_at, run.status, run.limit, run.target,
        run.batch_size, run.current_batch, run.budget_limit_wei, run.spent_wei,
        run.reserved_wei, null, null, run.sample_completed_at, run.error,
        run.created_by, run.created_at, run.updated_at,
      ]);
    }
    for (const candidate of devCandidates) {
      await client.query(`
        INSERT INTO ranked_mint_candidates (
          id, run_id, rank, skill_name, repo_url, skill_path, source_identity,
          skills_sh_url, install_count, source_commit, source_file,
          content_sha256, license, license_url, status, reason, ai_status, ai_meta,
          skill_id, skill_uri, root_hash, aes_key, storage_tx_seq, token_id,
          tx_hash, spend_wei, retry_count, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)
        ON CONFLICT (id) DO NOTHING
      `, [
        candidate.id, candidate.run_id, candidate.rank, candidate.skill_name,
        candidate.repo_url, candidate.skill_path, candidate.source_identity,
        candidate.skills_sh_url, candidate.install_count, candidate.source_commit,
        candidate.source_file, candidate.content_sha256, candidate.license,
        candidate.license_url, candidate.status, candidate.reason, candidate.ai_status,
        candidate.ai_meta ?? {}, candidate.skill_id, candidate.skill_uri,
        candidate.root_hash, candidate.aes_key, candidate.storage_tx_seq,
        candidate.token_id, candidate.tx_hash, candidate.spend_wei,
        candidate.retry_count, candidate.created_at, candidate.updated_at,
      ]);
    }
    for (const event of devEvents) {
      const candidateExists = event.candidate_id && candidateIds.includes(event.candidate_id);
      await client.query(`
        INSERT INTO ranked_mint_events (id, run_id, candidate_id, label, detail, created_at)
        VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (id) DO NOTHING
      `, [event.id, event.run_id, candidateExists ? event.candidate_id : null, event.label, event.detail, event.created_at]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  report.audit = {
    status: "appended",
    runs: devRuns.length,
    candidates: devCandidates.length,
    events: devEvents.length,
    excludedStatuses: ["discovered", "checking", "staged", "uploading", "minting"],
  };
}

async function main() {
  const rows = await loadDevData();
  if (!rows.length) throw new Error("No confirmed Dev Mint rows matched the fail-closed selection");
  const missingAuditTables = (await Promise.all(
    auditTables.map(async table => [table, await tableExists(prodPool, table)]),
  )).filter(([, exists]) => !exists).map(([table]) => table);
  if (missingAuditTables.length && !allowMissingAudit) {
    throw new Error(
      `Production audit schema is missing: ${missingAuditTables.join(", ")}. Publish the current development schema first, or explicitly use --allow-missing-audit for the resumable core-only phase.`,
    );
  }
  const prod = await loadProdCore(prodPool);
  const report = planCoreRows(rows, prod);
  if (report.conflicts.length) {
    console.log(safeReport(report));
    throw new Error("Migration stopped without writes because conflicts were found");
  }
  await applyCore(prodPool, rows, report);
  await migrateAudit(prodPool, devPool, rows, report);
  console.log(safeReport(report));
}

main()
  .catch(error => {
    console.error(`Confirmed Dev Mint merge failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([devPool.end(), prodPool.end()]);
  });