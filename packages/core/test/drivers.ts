import { DatabaseSync } from "node:sqlite";
import { PGlite } from "@electric-sql/pglite";
import { toSqlitePlaceholders, type SqlDriver } from "../src/sql";

export function sqliteMemory(): SqlDriver {
  const db = new DatabaseSync(":memory:");
  return {
    dialect: "sqlite",
    async all(sql, params = []) {
      return db.prepare(toSqlitePlaceholders(sql)).all(...(params as never[])) as never[];
    },
    async run(sql, params = []) {
      return Number(db.prepare(toSqlitePlaceholders(sql)).run(...(params as never[])).changes);
    },
  };
}

export async function pgliteMemory(): Promise<SqlDriver> {
  const db = new PGlite();
  return {
    dialect: "postgres",
    async all(sql, params = []) {
      return (await db.query(sql, params as unknown[])).rows as never[];
    },
    async run(sql, params = []) {
      return (await db.query(sql, params as unknown[])).affectedRows ?? 0;
    },
  };
}
