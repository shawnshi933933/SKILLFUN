import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pinoHttp from "pino-http";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import router from "./routes/index.js";
import mcpHandlerRouter from "./routes/mcp-handler.js";
import { logger } from "./lib/logger.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const app: Express = express();

// Trust Replit's reverse proxy so req.secure and req.ip are correct.
// Without this, express-session refuses to send Secure cookies (req.secure === false),
// breaking every session-dependent feature (OAuth, wallet link, etc.) in production.
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return { id: req.id, method: req.method, url: req.url?.split("?")[0] };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  }),
);

const GALXE_DASHBOARD_ORIGIN = "https://dashboard.galxe.com";

app.use(cors({
  // Galxe validates REST credentials with an OPTIONS preflight from its
  // dashboard origin. Keep the frontend allow-list intact while admitting
  // that required preflight origin for the public mint-verification endpoint.
  origin(origin, callback) {
    const frontendOrigin = process.env.FRONTEND_URL;
    const allowed = !origin
      || !frontendOrigin
      || origin === frontendOrigin
      || origin === GALXE_DASHBOARD_ORIGIN;
    callback(null, allowed);
  },
  methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Session middleware (signed cookie, SESSION_SECRET from Replit Secrets)
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
  throw new Error("SESSION_SECRET must be set");
}
const PgSession = connectPgSimple(session);
app.use(session({
  store: new PgSession({
    conString: process.env.DATABASE_URL,
    tableName: "session",
    createTableIfMissing: false, // table is created at startup via ensureSessionTable()
  }),
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  },
}));

// Serve static public assets (e.g. NFT logo image)
app.use("/api/static", express.static(join(__dirname, "../public")));

app.use("/api", router);

// MCP JSON-RPC 2.0 gateway — path-based multi-tenant, no session required
app.use("/mcp", mcpHandlerRouter);

export default app;
