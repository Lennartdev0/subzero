import { invoke } from "@tauri-apps/api/core";
import type Database from "@tauri-apps/plugin-sql";
import { migrate, pendingMigrations, SqlStore, toSqlitePlaceholders, todayISO, type ExportData, type SqlDriver } from "@subzero/core";

let dbPath: string | null = null;
let driver: (SqlDriver & { raw: Database }) | null = null;

async function load(path: string): Promise<SqlDriver & { raw: Database }> {
  const { default: Db } = await import("@tauri-apps/plugin-sql");
  const raw = await Db.load(`sqlite:${path}`);
  return {
    dialect: "sqlite",
    raw,
    all: (sql, params = []) => raw.select(toSqlitePlaceholders(sql), params),
    run: async (sql, params = []) => (await raw.execute(toSqlitePlaceholders(sql), params)).rowsAffected,
  };
}

/** %APPDATA%\SUBZERO\subzero.db - created by the Rust side, never inside the install folder. */
export async function localDbPath(): Promise<string> {
  dbPath ??= await invoke<string>("db_path");
  return dbPath;
}

/** Opens the local database, backing it up before any schema migration. */
export async function openLocalStore(): Promise<SqlStore> {
  if (!driver) {
    const path = await localDbPath();
    const d = await load(path);
    await d.run("PRAGMA busy_timeout = 5000");
    const hasSchema = (await d.all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'`)).length > 0;
    if (hasSchema && (await pendingMigrations(d)) > 0) {
      await d.run(`VACUUM INTO $1`, [path.replace(/subzero\.db$/i, `subzero-before-update-${todayISO()}-${Date.now()}.db`)]);
    }
    await migrate(d);
    driver = d;
  }
  return new SqlStore(driver, "local", "local");
}

/** Writes a consistent copy of the live database to `dest` (any path the user picked). */
export async function backupLocalDb(dest: string): Promise<void> {
  const { exists, remove } = await import("@tauri-apps/plugin-fs");
  if (await exists(dest)) await remove(dest); // the user confirmed overwriting in the save dialog
  await openLocalStore();
  await driver!.run(`VACUUM INTO $1`, [dest]);
}

/** Reads a SUBZERO .db backup into the export format, so restore goes through the same validated import. */
export async function readDbBackup(path: string): Promise<ExportData> {
  const d = await load(path);
  try {
    const tables = (await d.all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table'`)).map((r) => r.name);
    if (!tables.includes("subscriptions") || !tables.includes("schema_migrations")) throw new Error("not a SUBZERO database");
    return await new SqlStore(d, "local").exportData();
  } finally {
    await d.raw.close();
  }
}
