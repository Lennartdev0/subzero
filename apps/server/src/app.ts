import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  API_VERSION,
  SqlStore,
  SubzeroError,
  computeStats,
  isISODate,
  savingsOverview,
  todayISO,
  type ServerUser,
} from "@subzero/core";
import { Auth, MIN_PASSWORD, RateLimiter, safeEqual } from "./auth";
import type { ServerDb } from "./db";

export interface AppOptions {
  db: ServerDb;
  version: string;
  allowRegistration: boolean;
  /** Read the client IP from X-Forwarded-For (only behind a trusted reverse proxy). */
  trustProxy: boolean;
  getRemoteIp?: (c: Context) => string | undefined;
  timeZone?: string;
  /** One-time code printed to the server log; lets the first visitor who knows it create the admin. */
  setupCode?: string;
}

/** Codes are shown as XXXX-XXXX; accept them with any case, spaces or dashes. */
const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

type Env = { Variables: { user: ServerUser; store: SqlStore; token: string } };

const STATUS: Record<SubzeroError["code"], number> = {
  validation: 400,
  auth: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  incompatible: 409,
  rate_limited: 429,
  unavailable: 503,
  internal: 500,
};

const credentials = z.object({ username: z.string().min(1).max(64), password: z.string().min(1).max(1024) });
const dateBody = z.object({ today: z.string().refine(isISODate).optional() });

export function createApp(opts: AppOptions) {
  const { db } = opts;
  const auth = new Auth(db);
  const loginLimiter = new RateLimiter(10, 60_000);
  const apiLimiter = new RateLimiter(600, 60_000);
  const app = new Hono<Env>();

  const ip = (c: Context) => {
    if (opts.trustProxy) {
      const fwd = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
      if (fwd) return fwd;
    }
    return opts.getRemoteIp?.(c) ?? "unknown";
  };
  // The client's own date (it knows the user's time zone); the server's date otherwise.
  const today = (requested?: string) => (requested && isISODate(requested) ? requested : todayISO(opts.timeZone));

  app.onError((err, c) => {
    if (err instanceof SubzeroError) return c.json({ error: { code: err.code, message: err.message, details: err.details } }, STATUS[err.code] as 400);
    if (err instanceof z.ZodError) return c.json({ error: { code: "validation", message: "Invalid input", details: err.issues } }, 400);
    if (err instanceof SyntaxError) return c.json({ error: { code: "validation", message: "Malformed JSON" } }, 400);
    console.error(err);
    return c.json({ error: { code: "internal", message: "Internal server error" } }, 500);
  });
  app.notFound((c) => (c.req.path.startsWith("/api/") ? c.json({ error: { code: "not_found", message: "Not found" } }, 404) : c.text("Not found", 404)));

  app.use("*", secureHeaders());
  // Bearer tokens, no cookies: any origin may call the API (desktop app, web UI, scripts).
  app.use("/api/*", cors({ origin: "*", allowHeaders: ["authorization", "content-type"], allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"], maxAge: 600 }));
  app.use("/api/*", bodyLimit({ maxSize: 20 * 1024 * 1024, onError: (c) => c.json({ error: { code: "validation", message: "Request too large" } }, 413) }));
  app.use("/api/*", async (c, next) => {
    if (!apiLimiter.take(ip(c))) throw new SubzeroError("rate_limited", "Too many requests");
    await next();
  });

  const api = new Hono<Env>();

  api.get("/health", async (c) => {
    await db.all(`SELECT 1 AS ok`);
    const setupRequired = !!opts.setupCode && (await auth.userCount()) === 0;
    return c.json({ name: "subzero", version: opts.version, apiVersion: API_VERSION, registrationOpen: opts.allowRegistration, database: db.dialect, setupRequired });
  });

  // First start without any account: create the admin with the code from the server log.
  let setupBusy = false;
  api.post("/setup", async (c) => {
    if (!loginLimiter.take(`${ip(c)}:setup`)) throw new SubzeroError("rate_limited", "Too many attempts, try again in a minute");
    const body = credentials.extend({ code: z.string().max(64) }).parse(await c.req.json());
    if (!opts.setupCode || setupBusy || (await auth.userCount()) > 0) throw new SubzeroError("forbidden", "This server is already set up");
    if (!safeEqual(normalizeCode(body.code), normalizeCode(opts.setupCode))) throw new SubzeroError("auth", "Wrong setup code. It is shown in the server log.");
    setupBusy = true; // one request at a time, so two visitors can't both become admin
    try {
      if ((await auth.userCount()) > 0) throw new SubzeroError("forbidden", "This server is already set up");
      const user = await auth.createUser(body.username, body.password, true);
      console.log(`Setup complete: administrator "${user.username}" created`);
      return c.json({ ...(await auth.createSession(user.id, c.req.header("user-agent"))), user }, 201);
    } finally {
      setupBusy = false;
    }
  });

  api.post("/auth/login", async (c) => {
    const body = credentials.parse(await c.req.json());
    if (!loginLimiter.take(`${ip(c)}:${body.username.toLowerCase()}`) || !loginLimiter.take(ip(c) + ":*")) {
      throw new SubzeroError("rate_limited", "Too many login attempts, try again in a minute");
    }
    return c.json(await auth.login(body.username, body.password, c.req.header("user-agent")));
  });

  api.post("/auth/register", async (c) => {
    if (!opts.allowRegistration) throw new SubzeroError("forbidden", "Registration is disabled on this server. Ask the administrator for an account.");
    if (!loginLimiter.take(`${ip(c)}:register`)) throw new SubzeroError("rate_limited", "Too many attempts");
    const body = credentials.parse(await c.req.json());
    const user = await auth.createUser(body.username, body.password, (await auth.userCount()) === 0);
    return c.json({ ...(await auth.createSession(user.id, c.req.header("user-agent"))), user }, 201);
  });

  // Everything below needs a valid session token.
  api.use("*", async (c, next) => {
    const header = c.req.header("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const user = token ? await auth.userForToken(token) : null;
    if (!user) throw new SubzeroError("auth", "Not signed in or session expired");
    c.set("user", user);
    c.set("token", token);
    c.set("store", new SqlStore(db, user.id, "server", opts.timeZone));
    await next();
  });

  api.post("/auth/logout", async (c) => {
    await auth.logout(c.get("token"));
    return c.body(null, 204);
  });
  api.get("/auth/me", (c) => c.json(c.get("user")));
  api.post("/auth/password", async (c) => {
    const body = z.object({ currentPassword: z.string().max(1024), newPassword: z.string().min(MIN_PASSWORD).max(1024) }).parse(await c.req.json());
    if (!(await auth.checkPassword(c.get("user").id, body.currentPassword))) throw new SubzeroError("auth", "Current password is wrong");
    await auth.setPassword(c.get("user").id, body.newPassword);
    return c.body(null, 204);
  });

  api.get("/subscriptions", async (c) => c.json(await c.get("store").listSubscriptions()));
  api.post("/subscriptions", async (c) => c.json(await c.get("store").createSubscription(await c.req.json()), 201));
  api.get("/subscriptions/:id", async (c) => c.json(await c.get("store").getSubscription(c.req.param("id"))));
  api.put("/subscriptions/:id", async (c) => {
    const { priceValidFrom, ...patch } = (await c.req.json()) as Record<string, unknown>;
    const from = typeof priceValidFrom === "string" && isISODate(priceValidFrom) ? priceValidFrom : undefined;
    return c.json(await c.get("store").updateSubscription(c.req.param("id"), patch, { priceValidFrom: from }));
  });
  api.delete("/subscriptions/:id", async (c) => {
    await c.get("store").deleteSubscription(c.req.param("id"));
    return c.body(null, 204);
  });

  api.get("/payments", async (c) => c.json(await c.get("store").listPayments(c.req.query("subscriptionId") || undefined)));
  api.delete("/payments/:id", async (c) => {
    await c.get("store").deletePayment(c.req.param("id"));
    return c.body(null, 204);
  });
  api.post("/payments/sync", async (c) => {
    const body = dateBody.parse(await c.req.json().catch(() => ({})));
    return c.json({ booked: await c.get("store").syncPayments(today(body.today)) });
  });
  api.get("/price-history", async (c) => c.json(await c.get("store").listPriceHistory(c.req.query("subscriptionId") || undefined)));

  api.get("/statistics", async (c) => {
    const store = c.get("store");
    const [subs, payments, history, settings] = await Promise.all([store.listSubscriptions(), store.listPayments(), store.listPriceHistory(), store.getSettings()]);
    const t = today(c.req.query("today"));
    return c.json({
      stats: computeStats(subs, payments, t, settings.currency, history),
      savings: savingsOverview(subs, t, settings.currency, settings.region),
    });
  });

  api.get("/notifications", async (c) => c.json(await c.get("store").listNotifications()));
  api.post("/notifications/read", async (c) => {
    const body = z.object({ ids: z.union([z.literal("all"), z.array(z.string().max(64)).max(500)]) }).parse(await c.req.json());
    await c.get("store").markNotificationsRead(body.ids);
    return c.body(null, 204);
  });
  api.post("/notifications/generate", async (c) => {
    const body = dateBody.parse(await c.req.json().catch(() => ({})));
    return c.json(await c.get("store").generateReminders(today(body.today)));
  });

  api.get("/activity", async (c) => c.json(await c.get("store").listActivity(Number(c.req.query("limit")) || 20)));
  api.get("/settings", async (c) => c.json(await c.get("store").getSettings()));
  api.put("/settings", async (c) => c.json(await c.get("store").updateSettings(await c.req.json())));

  api.get("/export", async (c) => c.json(await c.get("store").exportData()));
  api.post("/import", async (c) => {
    const body = z.object({ data: z.unknown(), mode: z.enum(["merge", "replace"]) }).parse(await c.req.json());
    return c.json(await c.get("store").importData(body.data as never, body.mode));
  });
  api.delete("/data", async (c) => {
    await c.get("store").deleteAllData();
    return c.body(null, 204);
  });

  // Administration: user accounts (admins only).
  const admin = async (c: Context<Env>, next: () => Promise<void>) => {
    if (!c.get("user").isAdmin) throw new SubzeroError("forbidden", "Administrator only");
    await next();
  };
  api.get("/admin/users", admin, async (c) => c.json(await auth.listUsers()));
  api.post("/admin/users", admin, async (c) => {
    const body = credentials.extend({ isAdmin: z.boolean().optional() }).parse(await c.req.json());
    return c.json(await auth.createUser(body.username, body.password, body.isAdmin ?? false), 201);
  });
  api.put("/admin/users/:id/password", admin, async (c) => {
    const { password } = z.object({ password: z.string() }).parse(await c.req.json());
    await auth.setPassword(c.req.param("id")!, password);
    return c.body(null, 204);
  });
  api.delete("/admin/users/:id", admin, async (c) => {
    if (c.req.param("id") === c.get("user").id) throw new SubzeroError("validation", "You cannot delete your own account here");
    await auth.deleteUser(c.req.param("id")!);
    return c.body(null, 204);
  });

  app.route("/api/v1", api);
  return { app, auth };
}
