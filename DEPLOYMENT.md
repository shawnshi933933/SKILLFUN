# SkillFun Migration & Redeployment Guide (Agent-Executable Runbook)

This document is written for an AI agent (e.g., Gemini) or engineer cloning this repository from Git to **migrate and redeploy the web app, API server, and PostgreSQL database** to a new host while **keeping all existing on-chain smart contracts unchanged**.

---

## 0. Scope & Hard Rules (Read First)

1. **DO NOT redeploy or modify smart contracts.**
   - Leave `contracts/` and `packages/abi/src/addresses.json` completely untouched.
   - The live 0G Mainnet (`chainId: 16661`) contracts (SkillNFT, SkillFunOracle, Verifier) remain the single source of truth.
2. **What you ARE migrating and deploying:**
   - **PostgreSQL database** (migrate existing data + schema from the old `DATABASE_URL` to the new `DATABASE_URL`).
   - **Backend API + MCP gateway** (`artifacts/api-server`).
   - **Frontend SPA** (`artifacts/skill-market`).
3. **Preserve `SESSION_SECRET` verbatim during migration.**
   - Do **not** generate a new `SESSION_SECRET` when migrating existing data.
   - `artifacts/api-server/src/services/storage.ts` uses `SESSION_SECRET` to derive legacy/fallback AES-256-GCM keys for decrypting Skill content stored on 0G Storage. Rotating it breaks decryption of existing legacy skills.
4. **Use `pnpm` only.**
   - The root `package.json` blocks `npm` and `yarn` in its `preinstall` hook.

---

## 1. Repository & Service Architecture

This is a **pnpm monorepo** (Node.js 24, TypeScript 5.9, PostgreSQL 16 + Drizzle ORM).

### Production Services

| Artifact | Package Name | Type | Mount Path | Build Output |
|---|---|---|---|---|
| `artifacts/api-server` | `@workspace/api-server` | Express 5 API + MCP JSON-RPC gateway | `/api`, `/mcp` | `artifacts/api-server/dist/index.mjs` |
| `artifacts/skill-market` | `@workspace/skill-market` | React + Vite SPA | `/` | `artifacts/skill-market/dist/public` |

### Optional Static Artifacts (Deploy Only If Needed)

| Artifact | Package Name | Mount Path | Build Output |
|---|---|---|---|
| `artifacts/skillfun-outreach-deck` | `@workspace/skillfun-outreach-deck` | `/skillfun-outreach-deck/` | `artifacts/skillfun-outreach-deck/dist/public` |
| `artifacts/skillfun-pitch-v2` | `@workspace/skillfun-pitch-v2` | `/skillfun-pitch-v2/` | `artifacts/skillfun-pitch-v2/dist/public` |

### Do Not Deploy

- `artifacts/mockup-sandbox` — internal UI design preview tool only.

### Shared Workspace Packages

- `lib/db` (`@workspace/db`) — PostgreSQL Drizzle schema and DB push scripts.
- `lib/api-spec`, `lib/api-zod`, `lib/api-client-react` — OpenAPI spec and generated Zod/React Query clients.
- `packages/abi` (`@workspace/abi`) — SkillNFT / SkillFunOracle ABIs and 0G Mainnet contract addresses (`packages/abi/src/addresses.json`).

---

## 2. Prerequisites

- **Node.js**: `24.x`
- **pnpm**: enabled via Corepack or installed globally (`corepack enable && corepack prepare pnpm@latest --activate`)
- **PostgreSQL**: `16+` with a reachable connection URL (`DATABASE_URL`)
- **Reverse Proxy with HTTPS**: Nginx, Caddy, Traefik, or cloud load balancer.
  - `artifacts/api-server` does **not** serve `artifacts/skill-market/dist/public`. The reverse proxy must route `/api` and `/mcp` to the Node server and serve the static SPA at `/`.
  - Production cookies use `Secure: true` and `app.set("trust proxy", 1)`. The reverse proxy **must** terminate TLS and forward `X-Forwarded-Proto: https`.

---

## 3. Environment Variables & Secrets

Never commit secrets to Git. Provide them via your platform's secret manager or runtime environment.

### 3.1 Required for `api-server`

| Variable | Required | Description / Default |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string (`postgresql://user:pass@host:5432/dbname`) |
| `SESSION_SECRET` | Yes | Strong random string (32+ bytes). Signs `express-session` cookies **and** derives legacy/fallback AES-256-GCM storage decryption keys in `artifacts/api-server/src/services/storage.ts`. Keep stable across restarts; rotating it invalidates sessions and breaks decryption of legacy skills encrypted with the old secret. |
| `PORT` | Yes | Port the API server binds to (e.g. `8080`). Startup throws if omitted. |
| `NODE_ENV` | Yes | Set to `production`. |
| `API_BASE_URL` | Yes | Public origin without trailing slash (e.g. `https://skillfun.ai`). Used to construct GitHub OAuth callback `${API_BASE_URL}/api/auth/github/callback`. |
| `FRONTEND_URL` | Yes | Public frontend origin without trailing slash (e.g. `https://skillfun.ai`). Used for CORS allow-list and OAuth redirects. |

### 3.2 OAuth & AI Analysis (`api-server`)

| Variable | Required | Description / Default |
|---|---|---|
| `GITHUB_CLIENT_ID` | For GitHub OAuth / stars | GitHub OAuth App Client ID. Register callback URL `${API_BASE_URL}/api/auth/github/callback` in GitHub. |
| `GITHUB_CLIENT_SECRET` | For GitHub OAuth / stars | GitHub OAuth App Client Secret. |
| `ZEROG_AI_API_KEY` | For AI skill analysis | 0G Router API key (OpenAI-compatible). |
| `ZEROG_AI_BASE_URL` | Optional | Default: `https://router-api.0g.ai` (auto-normalized to `/v1`). |
| `ZEROG_AI_MODEL` | Optional | Explicit model ID; if omitted, auto-discovers and probes permitted models from `/models`. |

### 3.3 Blockchain, 0G Storage & Admin (`api-server`)

Contract addresses are loaded from `packages/abi/src/addresses.json` for 0G Mainnet (`chainId: 16661`).

| Variable | Required | Description / Default |
|---|---|---|
| `ZEROG_RPC_URL` | Optional | Default: `https://evmrpc.0g.ai` |
| `ZG_STORAGE_NODES` | Optional | Comma-separated direct 0G Storage boot nodes (defaults to 4 mainnet IPs on port `5678`). Do **not** replace with an indexer DNS. |
| `ZG_FLOW_CONTRACT` | Optional | Default: `0x62D4144dB0F0a6fBBaeb6296c785C71B3D57C526` |
| `STORAGE_UPLOADER_PRIVATE_KEY` | For 0G Storage uploads | 32-byte hex private key for a dedicated **upload-only** wallet (must not hold NFT/Oracle governance roles). |
| `ADMIN_WALLET_ADDRESS` | For Admin Console | Admin wallet address (`0x...`). |
| `ORACLE_OWNER_ADDRESS` | For Oracle / Claims | Oracle owner wallet address (`0x...`). |
| `ADMIN_PRIVATE_KEY` | Optional | Server-side admin/oracle signer key (only if server-side claim/oracle writes are enabled). |
| `COMMUNITY_MINT_PRIVATE_KEY` | Optional | Dedicated signer key for Ranked/Community batch minting. |
| `COMMUNITY_MINT_ALLOW_DEPLOYER_FALLBACK` | Optional | Set `"true"` only if explicitly allowing `DEPLOYER_PRIVATE_KEY` fallback for batch minting. |
| `DEPLOYER_PRIVATE_KEY` | Optional | Legacy fallback for storage uploads or opt-in batch minting. Avoid granting governance keys to general uploaders. |
| `W0G_ADDRESS` | Optional | Override for W0G ERC-20 address (default `0x1cd0690ff9a693f5ef2dd976660a8dafc81a109c`). |
| `EVENT_CONFIRMATION_BLOCKS` | Optional | Confirmation depth for on-chain event listener. |
| `SKILL_NFT_START_BLOCK` | Optional | Starting block for on-chain event listener. |
| `LOG_LEVEL` | Optional | Pino log level (e.g. `info`, `warn`). |
| `TAG_VOCABULARY_REFRESH_MS` | Optional | Refresh interval for marketplace tag vocabulary. |

### 3.4 Frontend Build-Time Variables (`skill-market` & Slide Decks)

| Variable | Required | Description |
|---|---|---|
| `PORT` | **Yes (even for `vite build`)** | `vite.config.ts` validates `PORT` on load and throws if missing. Pass any valid port during build (e.g. `22013`). |
| `BASE_PATH` | **Yes (even for `vite build`)** | Public mount path. Use `/` for `skill-market`, `/skillfun-outreach-deck/` for the outreach deck, `/skillfun-pitch-v2/` for the pitch deck. |
| `VITE_WALLETCONNECT_PROJECT_ID` | Optional | WalletConnect Cloud project ID for RainbowKit wallet connections. |

---

## 4. Step-by-Step Deployment

### Step 1: Clone and Install Dependencies

```bash
git clone <YOUR_GIT_REPO_URL>
cd <REPO_DIR>
pnpm install --frozen-lockfile
```

### Step 2: Migrate the PostgreSQL Database (Existing Data + Schema)

#### Path A — Migrating from the existing database (Recommended)

Dump the existing PostgreSQL database and restore it into the new PostgreSQL instance so all existing Skills, Bundles, mint records, claims, authorizations, and `indexer_checkpoints` are preserved (preserving `indexer_checkpoints` prevents the on-chain event listener from re-scanning old blocks from scratch):

```bash
# 1. Export from the old database (custom format preserves schema, data, indexes, constraints)
pg_dump --no-owner --no-acl --format=custom "$OLD_DATABASE_URL" -f skillfun.dump

# 2. Restore into the new PostgreSQL database
pg_restore --no-owner --no-acl --clean --if-exists -d "$NEW_DATABASE_URL" skillfun.dump

# 3. Remove the local dump file so production data is never committed to Git
rm -f skillfun.dump

# 4. Build the workspace DB package
export DATABASE_URL="$NEW_DATABASE_URL"
pnpm --filter @workspace/db run build
```

Verify row counts match between old and new databases on core tables (`skills`, `bundles`, `bundle_skills`, `skill_mint_records`, `pending_claims`, `indexer_checkpoints`).

> Only run `pnpm --filter @workspace/db run push` after restoring if the Git code has newer schema columns than the dump. Never run destructive pushes without inspecting the diff first.

#### Path B — Fresh empty database (Only if intentionally starting with zero data)

```bash
export DATABASE_URL="postgresql://user:password@host:5432/dbname"
pnpm --filter @workspace/db run push
pnpm --filter @workspace/db run build
```

> Note: The Express `session` table is also ensured automatically by `api-server` on startup (`ensureSessionTable()` in `artifacts/api-server/src/index.ts`).

### Step 3: Build the Backend (`api-server`)

```bash
NODE_ENV=production pnpm --filter @workspace/api-server run build
```

Verify the bundle exists:
- `artifacts/api-server/dist/index.mjs`

### Step 4: Build the Frontend (`skill-market`)

```bash
NODE_ENV=production PORT=22013 BASE_PATH=/ pnpm --filter @workspace/skill-market run build
```

Verify static assets exist:
- `artifacts/skill-market/dist/public/index.html`

**(Optional)** Build slide decks if you want them hosted under the same domain:

```bash
NODE_ENV=production PORT=21686 BASE_PATH=/skillfun-outreach-deck/ pnpm --filter @workspace/skillfun-outreach-deck run build
NODE_ENV=production PORT=20247 BASE_PATH=/skillfun-pitch-v2/ pnpm --filter @workspace/skillfun-pitch-v2 run build
```

### Step 5: Start the API Server

Run the compiled ESM bundle directly with Node (no `pnpm` overhead in production) under a process supervisor such as `systemd`, `pm2`, or Docker:

```bash
NODE_ENV=production PORT=8080 node --enable-source-maps artifacts/api-server/dist/index.mjs
```

On startup, the server will:
1. Ensure the PostgreSQL `session` table exists (exits non-zero if DB is unreachable).
2. Refresh the marketplace tag vocabulary.
3. Listen on `PORT`.
4. Start the background on-chain `SkillNFT` event listener and scheduled tag refresh.

### Step 6: Configure Reverse Proxy (Nginx Example)

```nginx
server {
    listen 443 ssl http2;
    server_name your-domain.com;

    # TLS config here...

    # API routes
    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # MCP JSON-RPC gateway
    location /mcp {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_buffering off;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Optional: Outreach slide deck
    location /skillfun-outreach-deck/ {
        alias /path/to/repo/artifacts/skillfun-outreach-deck/dist/public/;
        try_files $uri $uri/ /skillfun-outreach-deck/index.html;
    }

    # Main frontend SPA
    location / {
        root /path/to/repo/artifacts/skill-market/dist/public;
        try_files $uri $uri/ /index.html;
    }
}
```

---

## 5. Deploying on Replit (Alternative: Import from Git)

If the target environment is a **new Replit workspace**:

1. Import the Git repository into Replit. `.replit` and `artifacts/*/.replit-artifact/artifact.toml` already declare all service routes, ports, build commands, and non-secret shared variables.
2. Provision a Replit PostgreSQL database and push the schema (`pnpm --filter @workspace/db run push`).
3. Add all required secrets in Replit Secrets (`SESSION_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ZEROG_AI_API_KEY`, `STORAGE_UPLOADER_PRIVATE_KEY` or `DEPLOYER_PRIVATE_KEY`, etc.).
4. Update `API_BASE_URL` and `FRONTEND_URL` in `[userenv.shared]` (or Replit Environment Variables) to match the new production domain, and update the GitHub OAuth callback URL accordingly.
5. Publish via Replit Deployments.

---

## 6. Known Pitfalls (Read Before Running Commands)

1. **Root `pnpm run build` fails without `PORT` and `BASE_PATH`:**
   Vite configs in `artifacts/*/vite.config.ts` intentionally throw if `PORT` or `BASE_PATH` is missing. Build each artifact individually with explicit `PORT` and `BASE_PATH`, and use `pnpm run typecheck` for workspace-wide type verification.
2. **Sessions silently fail without HTTPS + `X-Forwarded-Proto`:**
   `artifacts/api-server/src/app.ts` sets `cookie.secure = process.env.NODE_ENV === "production"` and `app.set("trust proxy", 1)`. If tested over plain HTTP or without `X-Forwarded-Proto: https`, browsers reject the session cookie and GitHub OAuth / wallet linking will fail.
3. **CORS mismatches:**
   `FRONTEND_URL` must match the exact scheme and host (`https://your-domain.com`, no trailing slash).
4. **0G Storage indexer DNS does not exist:**
   Do not configure an indexer URL; rely on the direct boot node IP list in `ZG_STORAGE_NODES`.

---

## 7. Post-Deployment Verification Checklist

Run these checks before declaring deployment complete:

```bash
# 1. Health check
curl -fsS https://your-domain.com/api/healthz

# 2. Frontend root and SPA deep-link fallback
curl -fsSI https://your-domain.com/
curl -fsSI https://your-domain.com/app/claim

# 3. Typecheck (optional sanity check before build)
pnpm run typecheck
```

- Open `https://your-domain.com/` in a browser and confirm there are no 404/CORS console errors.
- Verify marketplace data loads from `/api/...`.
- Test GitHub OAuth login flow and verify the session cookie persists across page reloads.
- Verify `/mcp` responds to JSON-RPC requests without proxy buffering errors.
