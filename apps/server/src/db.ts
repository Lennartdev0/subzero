import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";
import { toSqlitePlaceholders, type Migration, type SqlDriver } from "@subzero/core";

export interface ServerDb extends SqlDriver {
  close(): Promise<void>;
}

/**
 * PostgreSQL when DATABASE_URL or PGHOST is set, otherwise a SQLite file. Docker uses PGHOST/PGUSER/
 * PGPASSWORD/PGDATABASE (read by `pg` itself), so passwords need no URL escaping.
 */
export function openDatabase(databaseUrl: string | undefined, sqlitePath: string): ServerDb {
  if (databaseUrl || process.env.PGHOST) {
    const pool = new pg.Pool({ connectionString: databaseUrl || undefined, max: 10 });
    return {
      dialect: "postgres",
      async all(sql, params = []) {
        return (await pool.query(sql, params)).rows;
      },
      async run(sql, params = []) {
        return (await pool.query(sql, params)).rowCount ?? 0;
      },
      close: () => pool.end(),
    };
  }
  if (sqlitePath !== ":memory:") mkdirSync(dirname(sqlitePath), { recursive: true });
  const db = new DatabaseSync(sqlitePath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  return {
    dialect: "sqlite",
    async all(sql, params = []) {
      return db.prepare(toSqlitePlaceholders(sql)).all(...(params as never[])) as never[];
    },
    async run(sql, params = []) {
      return Number(db.prepare(toSqlitePlaceholders(sql)).run(...(params as never[])).changes);
    },
    async close() {
      db.close();
    },
  };
}

export const SERVER_MIGRATIONS: Migration[] = [
  {
    id: 100,
    name: "users and sessions",
    statements: [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name TEXT,
        is_admin INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        user_agent TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
    ],
  },
];
