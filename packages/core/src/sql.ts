/**
 * Minimal SQL driver contract. SQL is written once with $1, $2 ... placeholders and portable
 * types (TEXT, INTEGER), so the same statements run on SQLite (desktop) and PostgreSQL (server).
 */
export interface SqlDriver {
  readonly dialect: "sqlite" | "postgres";
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Returns the number of affected rows. */
  run(sql: string, params?: unknown[]): Promise<number>;
}

/** SQLite binds "$1" by name in order of appearance; "?1" binds by number, which is what we mean. */
export function toSqlitePlaceholders(sql: string): string {
  return sql.replace(/\$(\d+)/g, "?$1");
}

export interface Migration {
  id: number;
  name: string;
  statements: string[];
}

export const CORE_MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: "initial schema",
    statements: [
      `CREATE TABLE IF NOT EXISTS subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        provider_id TEXT,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        plan_name TEXT,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        interval_unit TEXT NOT NULL,
        interval_count INTEGER NOT NULL,
        anchor_date TEXT NOT NULL,
        status TEXT NOT NULL,
        trial_ends_on TEXT,
        paused_on TEXT,
        cancelled_on TEXT,
        usage TEXT,
        remind_days TEXT,
        notes TEXT,
        website TEXT,
        cancel_url TEXT,
        logo TEXT,
        color TEXT,
        price_source TEXT,
        price_checked_on TEXT,
        booked_until TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id)`,
      `CREATE TABLE IF NOT EXISTS price_history (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        valid_from TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_price_history_sub ON price_history(user_id, subscription_id)`,
      `CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        due_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (subscription_id, due_date)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_payments_user_date ON payments(user_id, due_date)`,
      `CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        subscription_id TEXT,
        dedupe_key TEXT NOT NULL,
        kind TEXT NOT NULL,
        due_date TEXT NOT NULL,
        days_before INTEGER NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL,
        read_at TEXT,
        emailed_at TEXT,
        UNIQUE (user_id, dedupe_key)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS activity (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        action TEXT NOT NULL,
        subscription_id TEXT,
        label TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_activity_user ON activity(user_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS settings (
        user_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (user_id, key)
      )`,
    ],
  },
];

/** Applies pending migrations in order. Returns the ids applied. */
export async function migrate(db: SqlDriver, migrations: Migration[] = CORE_MIGRATIONS): Promise<number[]> {
  await db.run(`CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)`);
  const done = new Set((await db.all<{ id: number }>(`SELECT id FROM schema_migrations`)).map((r) => Number(r.id)));
  const applied: number[] = [];
  for (const m of [...migrations].sort((a, b) => a.id - b.id)) {
    if (done.has(m.id)) continue;
    for (const stmt of m.statements) await db.run(stmt);
    await db.run(`INSERT INTO schema_migrations (id, name, applied_at) VALUES ($1, $2, $3)`, [m.id, m.name, new Date().toISOString()]);
    applied.push(m.id);
  }
  return applied;
}

export async function pendingMigrations(db: SqlDriver, migrations: Migration[] = CORE_MIGRATIONS): Promise<number> {
  try {
    const done = new Set((await db.all<{ id: number }>(`SELECT id FROM schema_migrations`)).map((r) => Number(r.id)));
    return migrations.filter((m) => !done.has(m.id)).length;
  } catch {
    return migrations.length;
  }
}
