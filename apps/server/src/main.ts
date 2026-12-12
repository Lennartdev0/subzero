import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { getConnInfo } from "@hono/node-server/conninfo";
import { CORE_MIGRATIONS, migrate, SqlStore, todayISO } from "@subzero/core";
import { createApp } from "./app";
import { Auth, newSetupCode } from "./auth";
import { openDatabase, SERVER_MIGRATIONS, type ServerDb } from "./db";
import { createMailer } from "./mail";

const VERSION = "1.1.0";
const env = process.env;
const flag = (v: string | undefined) => v === "1" || v?.toLowerCase() === "true";

async function open(): Promise<ServerDb> {
  const db = openDatabase(env.DATABASE_URL, resolve(env.SQLITE_PATH ?? "./data/subzero.db"));
  await migrate(db, [...CORE_MIGRATIONS, ...SERVER_MIGRATIONS]);
  return db;
}

/** `node server.js user add <name> <password> [--admin]`, `user list`, `user passwd <name> <password>`, `user delete <name>` */
async function cli(args: string[]) {
  const db = await open();
  const auth = new Auth(db);
  const [cmd, name, password] = args;
  try {
    if (cmd === "list") {
      for (const u of await auth.listUsers()) console.log(`${u.username}${u.isAdmin ? " (admin)" : ""}`);
    } else if (cmd === "add" && name && password) {
      const u = await auth.createUser(name, password, args.includes("--admin"));
      console.log(`Created user ${u.username}${u.isAdmin ? " (admin)" : ""}`);
    } else if (cmd === "passwd" && name && password) {
      const u = await auth.findByUsername(name);
      if (!u) throw new Error(`No user ${name}`);
      await auth.setPassword(u.id, password);
      console.log(`Password changed for ${name}; all sessions signed out`);
    } else if (cmd === "delete" && name) {
      const u = await auth.findByUsername(name);
      if (!u) throw new Error(`No user ${name}`);
      await auth.deleteUser(u.id);
      console.log(`Deleted user ${name} and all their data`);
    } else {
      console.log("Usage: user list | user add <name> <password> [--admin] | user passwd <name> <password> | user delete <name>");
      process.exitCode = 1;
    }
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}

/** The example passwords in .env.example are public; a server that still uses them is open to everyone. */
function refuseExamplePasswords() {
  const example = /change-me/i;
  for (const [name, value] of [["ADMIN_PASSWORD", env.ADMIN_PASSWORD], ["POSTGRES_PASSWORD / PGPASSWORD", env.PGPASSWORD], ["DATABASE_URL", env.DATABASE_URL]]) {
    if (value && example.test(value)) throw new Error(`${name} still contains the example value from .env.example. Set your own password in .env.`);
  }
}

async function main() {
  if (process.argv[2] === "user") return cli(process.argv.slice(3));
  refuseExamplePasswords();

  const db = await open();
  const auth = new Auth(db);
  if ((await auth.userCount()) === 0 && env.ADMIN_USERNAME && env.ADMIN_PASSWORD) {
    await auth.createUser(env.ADMIN_USERNAME, env.ADMIN_PASSWORD, true);
    console.log(`Created administrator "${env.ADMIN_USERNAME}"`);
  }
  // No account yet: the first admin is created in the browser with this code (new code on every start).
  const setupCode = (await auth.userCount()) === 0 ? newSetupCode() : undefined;
  if (setupCode) {
    console.log(
      [
        "",
        "  ============================================================",
        "   SUBZERO is not set up yet.",
        "   Open the web address of this server in your browser and",
        `   enter this setup code:   ${setupCode}`,
        "  ============================================================",
        "",
      ].join("\n"),
    );
  }

  const timeZone = env.TZ || undefined;
  const { app } = createApp({
    db,
    version: VERSION,
    allowRegistration: flag(env.ALLOW_REGISTRATION),
    trustProxy: flag(env.TRUST_PROXY),
    getRemoteIp: (c) => getConnInfo(c).remote.address,
    timeZone,
    setupCode,
  });

  // Optional: serve the web UI (same React app as the desktop client) from WEB_DIR.
  const webDir = resolve(env.WEB_DIR ?? join(import.meta.dirname ?? ".", "../web"));
  if (existsSync(join(webDir, "index.html"))) {
    app.use("/*", serveStatic({ root: webDir }));
    app.get("*", serveStatic({ path: join(webDir, "index.html") }));
    console.log(`Serving web UI from ${webDir}`);
  }

  const port = Number(env.PORT ?? 3000);
  const host = env.HOST ?? "0.0.0.0";
  const server = serve({ fetch: app.fetch, port, hostname: host }, () => console.log(`SUBZERO server ${VERSION} listening on http://${host}:${port} (${db.dialect})`));

  // Server-side reminders: book payments and create notifications once an hour for every user.
  const mailer = createMailer(env);
  const tick = async () => {
    try {
      const today = todayISO(timeZone);
      for (const u of await auth.listUsers()) {
        const store = new SqlStore(db, u.id, "server", timeZone);
        await store.syncPayments(today);
        await store.generateReminders(today);
        if (mailer) await mailer.sendPending(db, store, u.id);
      }
      await auth.purgeExpiredSessions();
    } catch (e) {
      console.error("Scheduler error:", e);
    }
  };
  void tick();
  const timer = setInterval(tick, 60 * 60 * 1000);

  const shutdown = () => {
    clearInterval(timer);
    server.close(() => void db.close().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((e) => {
  console.error(`SUBZERO could not start: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
