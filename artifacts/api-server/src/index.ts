import app from "./app";
import { logger } from "./lib/logger";
import { startEventListener } from "./services/event-listener.js";
import { pool } from "@workspace/db";
import { refreshMarketplaceTagVocabulary, startTagVocabularyRefresh } from "./services/tag-vocabulary.js";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

/** Ensure the connect-pg-simple session table exists.
 *  We create it with raw SQL instead of relying on createTableIfMissing=true,
 *  because the SQL file that option reads is not included in the esbuild bundle. */
async function ensureSessionTable(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "session" (
      "sid"    varchar      NOT NULL COLLATE "default",
      "sess"   json         NOT NULL,
      "expire" timestamp(6) NOT NULL,
      CONSTRAINT "session_pkey" PRIMARY KEY ("sid") NOT DEFERRABLE INITIALLY IMMEDIATE
    );
    CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");
  `);
}

ensureSessionTable()
  .then(async () => {
    try {
      await refreshMarketplaceTagVocabulary("server startup");
    } catch {
      // AI analysis will return a clear retryable error until a scheduled refresh succeeds.
      logger.error("Server started without a ready tag vocabulary");
    }

    app.listen(port, (err) => {
      if (err) {
        logger.error({ err }, "Error listening on port");
        process.exit(1);
      }

      logger.info({ port }, "Server listening");

      // Start background event listener for SkillNFT on-chain events
      // (Authorization, AuthorizationsPurged, DataHashUpdated)
      startEventListener();
      startTagVocabularyRefresh();
    });
  })
  .catch((err) => {
    logger.error({ err }, "Failed to create session table — aborting startup");
    process.exit(1);
  });
