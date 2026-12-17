import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import { z, ZodError } from "zod";
import {
  loadConfig,
  providerBaseUrl,
  providerDefaults,
  providerEnvKey,
  providerKeyEnv,
  providerNeedsKey,
  providersWithKeys,
  ROLES,
  type Provider,
} from "../src/config.js";
import { OpenAiCompatibleLlm } from "../src/llm.js";
import {
  applySettingsInput,
  cleanKey,
  ProviderSchema,
  providersMeta,
  publicSettings,
  SettingsInputSchema,
} from "./army-config.js";
import {
  authedUser,
  currentUser,
  expiredSessionCookie,
  hashPassword,
  issueSession,
  publicUser,
  requireAuth,
  sessionCookie,
  verifyPassword,
} from "./auth.js";
import {
  activeRun,
  cancelRun,
  dashboard,
  deleteHistory,
  getRun,
  listRuns,
  logFilePath,
  readLogDetail,
  readLogFile,
  readMemory,
  resetMemory,
  startRun,
} from "./runs.js";
import {
  createUser,
  findUserByEmail,
  getStoredSettings,
  putStoredSettings,
  updateUser,
} from "./store.js";

const base = loadConfig();
const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "256kb" }));

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});

/** Local CSRF defence: state-changing requests must come from the same host. */
app.use((req, res, next) => {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }
  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    res.status(403).json({ error: "Invalid Origin header." });
    return;
  }
  if (originHost !== req.headers.host) {
    res.status(403).json({ error: "Cross-origin request blocked." });
    return;
  }
  next();
});

type AsyncHandler = (req: Request, res: Response) => Promise<void>;

function ah(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res).catch(next);
  };
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

const RegisterSchema = z.object({
  email: z.string().trim().min(3).max(200),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(8, "Password must be at least 8 characters.").max(200),
});

const LoginSchema = z.object({
  email: z.string().trim().min(3).max(200),
  password: z.string().min(1).max(200),
});

const EmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const loginAttempts = new Map<string, { count: number; until: number }>();

function throttleKey(req: Request, email: string): string {
  return `${req.ip ?? "local"}|${email.trim().toLowerCase()}`;
}

function lockRemaining(key: string): number {
  const entry = loginAttempts.get(key);
  if (!entry || entry.until <= Date.now()) return 0;
  return Math.ceil((entry.until - Date.now()) / 1000);
}

function recordFailure(key: string): void {
  const entry = loginAttempts.get(key) ?? { count: 0, until: 0 };
  entry.count += 1;
  if (entry.count >= 5) {
    entry.count = 0;
    entry.until = Date.now() + 30_000;
  }
  loginAttempts.set(key, entry);
}

function setSession(res: Response, userId: string): void {
  res.setHeader("Set-Cookie", sessionCookie(issueSession(userId)));
}

app.post(
  "/api/auth/register",
  ah(async (req, res) => {
    const input = RegisterSchema.parse(req.body);
    if (!EmailPattern.test(input.email)) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    if (findUserByEmail(input.email)) {
      res.status(409).json({ error: "An account with that email already exists." });
      return;
    }
    const user = createUser({
      email: input.email,
      name: input.name,
      passwordHash: hashPassword(input.password),
    });
    setSession(res, user.id);
    res.status(201).json({ user: publicUser(user) });
  }),
);

app.post(
  "/api/auth/login",
  ah(async (req, res) => {
    const input = LoginSchema.parse(req.body);
    const key = throttleKey(req, input.email);
    const locked = lockRemaining(key);
    if (locked > 0) {
      res
        .status(429)
        .json({ error: `Too many attempts. Try again in ${locked}s.` });
      return;
    }

    const user = findUserByEmail(input.email);
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      recordFailure(key);
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    loginAttempts.delete(key);
    setSession(res, user.id);
    res.json({ user: publicUser(user) });
  }),
);

app.post("/api/auth/logout", (_req, res) => {
  res.setHeader("Set-Cookie", expiredSessionCookie());
  res.json({ ok: true });
});

app.get("/api/auth/me", (req, res) => {
  const user = currentUser(req);
  if (!user) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  res.json({ user: publicUser(user) });
});

app.patch(
  "/api/auth/profile",
  requireAuth,
  ah(async (req, res) => {
    const input = z.object({ name: z.string().trim().min(1).max(80) }).parse(req.body);
    const user = authedUser(res);
    const updated = updateUser(user.id, { name: input.name });
    if (!updated) {
      res.status(404).json({ error: "Account not found." });
      return;
    }
    res.json({ user: publicUser(updated) });
  }),
);

app.post(
  "/api/auth/password",
  requireAuth,
  ah(async (req, res) => {
    const input = z
      .object({
        currentPassword: z.string().min(1).max(200),
        newPassword: z.string().min(8, "New password must be at least 8 characters.").max(200),
      })
      .parse(req.body);
    const user = authedUser(res);
    if (!verifyPassword(input.currentPassword, user.passwordHash)) {
      res.status(401).json({ error: "Current password is incorrect." });
      return;
    }
    updateUser(user.id, { passwordHash: hashPassword(input.newPassword) });
    res.json({ ok: true });
  }),
);

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

app.get("/api/settings", requireAuth, (_req, res) => {
  const user = authedUser(res);
  const stored = getStoredSettings(user.id, base);
  res.json({
    settings: publicSettings(base, stored),
    providers: providersMeta(),
    roles: ROLES,
    baseProvider: base.provider,
  });
});

app.put(
  "/api/settings",
  requireAuth,
  ah(async (req, res) => {
    const input = SettingsInputSchema.parse(req.body);
    const user = authedUser(res);
    const existing = getStoredSettings(user.id, base);
    const next = putStoredSettings(user.id, applySettingsInput(existing, input));
    res.json({ settings: publicSettings(base, next) });
  }),
);

const ProbeSchema = z.object({
  provider: ProviderSchema.optional(),
  model: z.string().trim().min(1).max(120).optional(),
  apiKey: z.string().max(500).optional(),
});

/** Turn raw SDK errors into something a human can act on. */
function providerErrorMessage(provider: Provider, error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (provider === "ollama" && (lower.includes("connection error") || lower.includes("econnrefused"))) {
    return (
      `Could not reach Ollama at ${providerBaseUrl("ollama")}. ` +
      "Is `ollama serve` running locally? For hosted models use the Ollama Cloud provider instead."
    );
  }
  if (lower.includes("401") || lower.includes("invalid api key") || lower.includes("incorrect api key") || lower.includes("api_key_invalid")) {
    return `The provider rejected the API key (401). ${raw}`;
  }
  if (lower.includes("402") || lower.includes("credits") || lower.includes("insufficient")) {
    return `The provider account has no credits or active plan (402). ${raw}`;
  }
  if (lower.includes("404") && /model/i.test(raw)) {
    return `The model name is not available for this key/provider (404). Pick another model in Settings. ${raw}`;
  }
  if (lower.includes("429") || lower.includes("rate limit") || lower.includes("quota")) {
    return `Rate limited or out of quota (429). Wait a moment or switch model/provider. ${raw}`;
  }
  return raw;
}

app.post(
  "/api/settings/test",
  requireAuth,
  ah(async (req, res) => {
    const input = ProbeSchema.parse(req.body ?? {});
    const user = authedUser(res);
    const stored = getStoredSettings(user.id, base);
    const provider = input.provider ?? stored.provider;
    const key =
      cleanKey(input.apiKey) ||
      cleanKey(stored.apiKeys[provider]) ||
      (provider === base.provider ? base.apiKey : "") ||
      providerEnvKey(provider) ||
      "";
    if (!key && providerNeedsKey(provider)) {
      const envName = providerKeyEnv(provider) ?? "the matching env var";
      res.status(400).json({
        error: `No API key configured for ${provider}. Paste one above, or set ${envName} in .env and restart the server.`,
      });
      return;
    }

    const model =
      input.model ??
      (provider === stored.provider ? stored.models.supervisor : providerDefaults(provider).supervisor);

    try {
      const llm = new OpenAiCompatibleLlm({
        model,
        apiKey: key,
        baseUrl: providerBaseUrl(provider),
        temperature: 0,
        maxTokens: 32,
        timeoutMs: 25_000,
      });
      const started = Date.now();
      const result = await llm.complete({
        node: "supervisor",
        system: "You are a connectivity probe. Reply with the single word: ok",
        user: "ping",
      });
      res.json({
        ok: true,
        provider,
        model,
        latencyMs: Date.now() - started,
        reply: result.text.slice(0, 120),
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
      });
    } catch (error) {
      res.status(400).json({
        error: providerErrorMessage(provider, error),
        provider,
        model,
      });
    }
  }),
);

app.get("/api/memory", requireAuth, (_req, res) => {
  const user = authedUser(res);
  res.json(readMemory(user.id));
});

app.delete("/api/memory", requireAuth, (_req, res) => {
  const user = authedUser(res);
  resetMemory(user.id);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Runs                                                                */
/* ------------------------------------------------------------------ */

const StartRunSchema = z.object({
  task: z.string().trim().min(3, "Task must be at least 3 characters.").max(4000),
  mock: z.boolean().optional(),
  reflect: z.boolean().optional(),
});

app.post(
  "/api/runs",
  requireAuth,
  ah(async (req, res) => {
    const input = StartRunSchema.parse(req.body);
    const user = authedUser(res);
    const result = startRun(
      user.id,
      {
        task: input.task,
        mock: input.mock ?? false,
        reflect: input.reflect ?? true,
      },
      base,
    );
    if (!result.run) {
      res.status(409).json({
        error: "A run is already in progress for this account.",
        runId: result.conflict,
      });
      return;
    }
    res.status(202).json({ run: result.run });
  }),
);

app.get("/api/runs/active", requireAuth, (_req, res) => {
  const user = authedUser(res);
  res.json({ run: activeRun(user.id) });
});

app.get("/api/runs/history", requireAuth, (req, res) => {
  const user = authedUser(res);
  const rawLimit = Number.parseInt(String(req.query["limit"] ?? "50"), 10);
  const limit = Number.isNaN(rawLimit) ? 50 : Math.min(200, Math.max(1, rawLimit));
  res.json({ runs: listRuns(user.id, limit) });
});

app.get("/api/runs/history/:file", requireAuth, (req, res) => {
  const user = authedUser(res);
  const file = String(req.params["file"] ?? "");
  if (!/^[A-Za-z0-9._-]+\.(json|md)$/.test(file) || !logFilePath(user.id, file)) {
    res.status(404).json({ error: "Log not found." });
    return;
  }

  if (file.endsWith(".md")) {
    const body = readLogFile(user.id, file) ?? "";
    res.type("text/markdown; charset=utf-8").send(body);
    return;
  }

  const detail = readLogDetail(user.id, file);
  if (!detail) {
    res.status(404).json({ error: "Log not found." });
    return;
  }
  res.json({ run: detail });
});

app.delete("/api/runs/history", requireAuth, (_req, res) => {
  const user = authedUser(res);
  try {
    deleteHistory(user.id);
    res.json({ ok: true });
  } catch (error) {
    res.status(409).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.get("/api/dashboard", requireAuth, (_req, res) => {
  const user = authedUser(res);
  res.json(dashboard(user.id));
});

app.get("/api/runs/:id", requireAuth, (req, res) => {
  const user = authedUser(res);
  const run = getRun(user.id, String(req.params["id"] ?? ""));
  if (!run) {
    res.status(404).json({ error: "Run not found." });
    return;
  }
  res.json({ run });
});

app.post("/api/runs/:id/cancel", requireAuth, (req, res) => {
  const user = authedUser(res);
  if (!cancelRun(user.id, String(req.params["id"] ?? ""))) {
    res.status(404).json({ error: "No running task with that id." });
    return;
  }
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Meta + static                                                       */
/* ------------------------------------------------------------------ */

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    provider: base.provider,
    keyConfigured: Boolean(base.apiKey),
    roles: ROLES,
  });
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API route not found." });
});

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webDist = join(root, "dist", "web");
const webIndex = join(webDist, "index.html");
const hasWebBuild = existsSync(webIndex);

if (hasWebBuild) {
  app.use(
    express.static(webDist, {
      index: false,
      setHeaders: (res, filePath) => {
        // Hashed assets are immutable; the shell must revalidate so a new
        // build is picked up without a hard refresh.
        if (filePath.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-cache");
        } else if (filePath.replace(/\\/g, "/").includes("/assets/")) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    }),
  );
}

app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    next();
    return;
  }
  if (!hasWebBuild) {
    res
      .status(200)
      .type("text/plain")
      .send(
        "Multi-Agent Army API is running.\n\n" +
          "The dashboard bundle was not found. Start the dev UI with:\n  npm run dev\n" +
          "Then open http://localhost:5173\n\n" +
          "Or build it once with:\n  npm run build:web\n  npm run dashboard\n",
      );
    return;
  }
  // The SPA shell must be revalidated on each load so a freshly built bundle
  // is picked up; the hashed assets themselves are cached forever above.
  res.setHeader("Cache-Control", "no-cache");
  res.sendFile(webIndex);
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof ZodError) {
    const message = error.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    res.status(400).json({ error: message });
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  console.error("[api]", message);
  if (message.includes("entity.too.large")) {
    res.status(413).json({ error: "Request body is too large." });
    return;
  }
  res.status(500).json({ error: "Internal server error." });
});

const port = Number.parseInt(process.env["PORT"] ?? "8787", 10);
const host = process.env["HOST"] ?? "127.0.0.1";

/** Count `PROVIDER=` lines in .env so a duplicated key can't silently change the default. */
function envProviderLines(): string[] {
  const envFile = join(root, ".env");
  if (!existsSync(envFile)) return [];
  return readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .map((line) => /^\s*PROVIDER\s*=\s*([^\s#]+)/.exec(line)?.[1])
    .filter((value): value is string => Boolean(value));
}

app.listen(port, host, () => {
  const url = `http://localhost:${port}`;
  console.log("Multi-Agent Army — local dashboard API");
  console.log(`  API:  ${url}/api/health`);
  console.log(`  Default provider: ${base.provider}${base.apiKey ? " (env key found)" : " (no env key)"}`);
  const keyed = providersWithKeys();
  if (keyed.length > 0) console.log(`  Env keys found for: ${keyed.join(", ")}`);
  if (hasWebBuild) {
    console.log(`  App:  ${url}`);
  } else {
    console.log("  Dev UI: run `npm run dev` and open http://localhost:5173");
    console.log("  Or:     `npm run build:web` then `npm run dashboard`");
  }
  if (!base.apiKey && providerNeedsKey(base.provider)) {
    console.log(
      `  Note: no ${base.provider} key in the environment; add one in Settings, or use mock runs.`,
    );
  }
  const envFile = join(root, ".env");
  if (existsSync(envFile)) {
    const declared = envProviderLines();
    if (declared.length > 1) {
      console.log(
        `  Warning: .env declares PROVIDER ${declared.length} times (${declared.join(" → ")}); ` +
          `the last one (${base.provider}) wins. Keep a single PROVIDER= line.`,
      );
    }
    console.log("  Config: .env loaded (web settings override it per user)");
  }
});
