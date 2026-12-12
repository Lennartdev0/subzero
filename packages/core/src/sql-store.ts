import { addDays, todayISO, type ISODate } from "./dates";
import { chargesBetween, priceOn } from "./billing";
import type { DataProvider, ExportData, ImportMode, ImportResult } from "./provider";
import { exportDataSchema } from "./provider";
import { dueReminders } from "./reminders";
import type { SqlDriver } from "./sql";
import {
  DEFAULT_SETTINGS,
  SubzeroError,
  settingsPatchSchema,
  subscriptionInputSchema,
  subscriptionPatchSchema,
  type Activity,
  type AppNotification,
  type Payment,
  type PriceChange,
  type Settings,
  type Subscription,
  type SubscriptionInput,
  type SubscriptionPatch,
} from "./types";

type Row = Record<string, unknown>;

const SUB_COLUMNS: [keyof Subscription, string][] = [
  ["providerId", "provider_id"],
  ["name", "name"],
  ["category", "category"],
  ["planName", "plan_name"],
  ["amountCents", "amount_cents"],
  ["currency", "currency"],
  ["intervalUnit", "interval_unit"],
  ["intervalCount", "interval_count"],
  ["anchorDate", "anchor_date"],
  ["status", "status"],
  ["trialEndsOn", "trial_ends_on"],
  ["pausedOn", "paused_on"],
  ["cancelledOn", "cancelled_on"],
  ["usage", "usage"],
  ["remindDays", "remind_days"],
  ["notes", "notes"],
  ["website", "website"],
  ["cancelUrl", "cancel_url"],
  ["logo", "logo"],
  ["color", "color"],
  ["priceSource", "price_source"],
  ["priceCheckedOn", "price_checked_on"],
];

function toSub(r: Row): Subscription {
  const s = { id: String(r.id), createdAt: String(r.created_at), updatedAt: String(r.updated_at) } as Subscription;
  for (const [key, col] of SUB_COLUMNS) (s as unknown as Row)[key] = r[col] ?? null;
  s.amountCents = Number(r.amount_cents);
  s.intervalCount = Number(r.interval_count);
  s.remindDays = r.remind_days == null ? null : (JSON.parse(String(r.remind_days)) as number[]);
  return s;
}

function toDb(key: keyof Subscription, value: unknown): unknown {
  if (value === undefined) return null;
  if (key === "remindDays") return value == null ? null : JSON.stringify(value);
  return value;
}

const toPayment = (r: Row): Payment => ({
  id: String(r.id),
  subscriptionId: String(r.subscription_id),
  name: String(r.name),
  amountCents: Number(r.amount_cents),
  currency: String(r.currency),
  dueDate: String(r.due_date),
  createdAt: String(r.created_at),
});

const toPrice = (r: Row): PriceChange => ({
  id: String(r.id),
  subscriptionId: String(r.subscription_id),
  amountCents: Number(r.amount_cents),
  currency: String(r.currency),
  validFrom: String(r.valid_from),
  createdAt: String(r.created_at),
});

const toNotification = (r: Row): AppNotification => ({
  id: String(r.id),
  subscriptionId: (r.subscription_id as string) ?? null,
  kind: r.kind as AppNotification["kind"],
  dueDate: String(r.due_date),
  daysBefore: Number(r.days_before),
  title: String(r.title),
  body: String(r.body),
  createdAt: String(r.created_at),
  readAt: (r.read_at as string) ?? null,
});

const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

/**
 * DataProvider over any SqlDriver. Every query is scoped to `userId`, so one user can never
 * read or change another user's rows. Desktop local mode uses userId "local".
 */
export class SqlStore implements DataProvider {
  constructor(
    private db: SqlDriver,
    private userId: string,
    readonly mode: "local" | "server" = "local",
    private timeZone?: string,
  ) {}

  private today(): ISODate {
    return todayISO(this.timeZone);
  }

  async listSubscriptions(): Promise<Subscription[]> {
    const rows = await this.db.all(`SELECT * FROM subscriptions WHERE user_id = $1 ORDER BY name`, [this.userId]);
    return rows.map(toSub);
  }

  async getSubscription(id: string): Promise<Subscription> {
    const rows = await this.db.all(`SELECT * FROM subscriptions WHERE id = $1 AND user_id = $2`, [id, this.userId]);
    if (!rows.length) throw new SubzeroError("not_found", "Subscription not found");
    return toSub(rows[0]);
  }

  async createSubscription(input: SubscriptionInput, ids?: { id: string; createdAt: string; updatedAt: string }): Promise<Subscription> {
    const data = parse(subscriptionInputSchema, input);
    data.status ??= "active";
    const id = ids?.id ?? uuid();
    const ts = now();
    const cols = SUB_COLUMNS.map(([, c]) => c);
    const values = SUB_COLUMNS.map(([k]) => toDb(k, (data as Row)[k]));
    const params = [id, this.userId, ...values, ids?.createdAt ?? ts, ids?.updatedAt ?? ts];
    const placeholders = params.map((_, i) => `$${i + 1}`).join(", ");
    const inserted = await this.db.run(
      `INSERT INTO subscriptions (id, user_id, ${cols.join(", ")}, created_at, updated_at) VALUES (${placeholders}) ON CONFLICT (id) DO NOTHING`,
      params,
    );
    if (!inserted) throw new SubzeroError("conflict", "A subscription with this id already exists");
    if (!ids) {
      await this.addPrice(id, data.amountCents, data.currency, data.anchorDate);
      await this.log("created", id, data.name);
    }
    return this.getSubscription(id);
  }

  async updateSubscription(id: string, patch: SubscriptionPatch, opts: { priceValidFrom?: ISODate } = {}): Promise<Subscription> {
    const before = await this.getSubscription(id);
    const data = parse(subscriptionPatchSchema, patch) as Partial<Subscription>;
    const today = this.today();

    // Status transitions keep the billing schedule truthful.
    if (data.status && data.status !== before.status) {
      if (data.status === "paused") data.pausedOn ??= today;
      if (data.status === "cancelled") data.cancelledOn ??= today;
      if ((before.status === "paused" || before.status === "cancelled") && (data.status === "active" || data.status === "trial")) {
        // Billing restarts from the resume date; no charges are invented for the pause.
        data.anchorDate ??= today;
        data.pausedOn = null;
        data.cancelledOn = null;
      }
    }

    const entries = SUB_COLUMNS.filter(([k]) => k in data);
    if (!entries.length) return before;
    const scheduleChanged = ["anchorDate", "intervalUnit", "intervalCount"].some(
      (k) => k in data && (data as Row)[k] !== (before as unknown as Row)[k],
    );
    const sets = entries.map(([, c], i) => `${c} = $${i + 1}`);
    const params: unknown[] = entries.map(([k]) => toDb(k, (data as Row)[k]));
    if (scheduleChanged) sets.push(`booked_until = NULL`);
    params.push(now(), id, this.userId);
    const n = params.length;
    await this.db.run(`UPDATE subscriptions SET ${sets.join(", ")}, updated_at = $${n - 2} WHERE id = $${n - 1} AND user_id = $${n}`, params);

    const after = await this.getSubscription(id);
    if (after.amountCents !== before.amountCents || after.currency !== before.currency) {
      await this.addPrice(id, after.amountCents, after.currency, opts.priceValidFrom ?? today);
      await this.log("price_changed", id, after.name);
    }
    if (after.status !== before.status) {
      const action = after.status === "paused" ? "paused" : after.status === "cancelled" ? "cancelled" : "resumed";
      await this.log(action, id, after.name);
    } else if (after.amountCents === before.amountCents) {
      await this.log("updated", id, after.name);
    }
    return after;
  }

  async deleteSubscription(id: string): Promise<void> {
    const s = await this.getSubscription(id);
    // Children first: SQLite only enforces ON DELETE CASCADE when foreign keys are switched on.
    for (const table of ["payments", "price_history", "notifications"]) {
      await this.db.run(`DELETE FROM ${table} WHERE subscription_id = $1 AND user_id = $2`, [id, this.userId]);
    }
    await this.db.run(`DELETE FROM subscriptions WHERE id = $1 AND user_id = $2`, [id, this.userId]);
    await this.log("deleted", null, s.name);
  }

  async listPayments(subscriptionId?: string): Promise<Payment[]> {
    const rows = subscriptionId
      ? await this.db.all(`SELECT * FROM payments WHERE user_id = $1 AND subscription_id = $2 ORDER BY due_date DESC`, [this.userId, subscriptionId])
      : await this.db.all(`SELECT * FROM payments WHERE user_id = $1 ORDER BY due_date DESC`, [this.userId]);
    return rows.map(toPayment);
  }

  async deletePayment(id: string): Promise<void> {
    const n = await this.db.run(`DELETE FROM payments WHERE id = $1 AND user_id = $2`, [id, this.userId]);
    if (!n) throw new SubzeroError("not_found", "Payment not found");
  }

  async listPriceHistory(subscriptionId?: string): Promise<PriceChange[]> {
    const rows = subscriptionId
      ? await this.db.all(`SELECT * FROM price_history WHERE user_id = $1 AND subscription_id = $2 ORDER BY valid_from DESC`, [this.userId, subscriptionId])
      : await this.db.all(`SELECT * FROM price_history WHERE user_id = $1 ORDER BY valid_from DESC`, [this.userId]);
    return rows.map(toPrice);
  }

  async syncPayments(today: ISODate): Promise<number> {
    const subs = await this.listSubscriptions();
    const history = await this.listPriceHistory();
    let booked = 0;
    for (const s of subs) {
      const from = s.anchorDate;
      const bookedUntil = (await this.db.all<{ booked_until: string | null }>(`SELECT booked_until FROM subscriptions WHERE id = $1`, [s.id]))[0]?.booked_until;
      const start = bookedUntil && bookedUntil >= from ? addDays(bookedUntil, 1) : from;
      if (start > today) continue;
      for (const date of chargesBetween(s, start, today)) {
        booked += await this.db.run(
          `INSERT INTO payments (id, user_id, subscription_id, name, amount_cents, currency, due_date, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (subscription_id, due_date) DO NOTHING`,
          [uuid(), this.userId, s.id, s.name, priceOn(s, history, date), s.currency, date, now()],
        );
      }
      await this.db.run(`UPDATE subscriptions SET booked_until = $1 WHERE id = $2 AND user_id = $3`, [today, s.id, this.userId]);
    }
    return booked;
  }

  async listNotifications(): Promise<AppNotification[]> {
    const rows = await this.db.all(`SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200`, [this.userId]);
    return rows.map(toNotification);
  }

  async markNotificationsRead(ids: string[] | "all"): Promise<void> {
    if (ids === "all") {
      await this.db.run(`UPDATE notifications SET read_at = $1 WHERE user_id = $2 AND read_at IS NULL`, [now(), this.userId]);
      return;
    }
    for (const id of ids) await this.db.run(`UPDATE notifications SET read_at = $1 WHERE id = $2 AND user_id = $3`, [now(), id, this.userId]);
  }

  async generateReminders(today: ISODate): Promise<AppNotification[]> {
    const settings = await this.getSettings();
    const due = dueReminders(await this.listSubscriptions(), settings, today);
    const fresh: AppNotification[] = [];
    for (const r of due) {
      // The unique dedupe key makes this idempotent across restarts, devices and processes.
      const rows = await this.db.all(
        `INSERT INTO notifications (id, user_id, subscription_id, dedupe_key, kind, due_date, days_before, title, body, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING *`,
        [uuid(), this.userId, r.subscriptionId, r.key, r.kind, r.dueDate, r.daysBefore, r.title, r.body, now()],
      );
      fresh.push(...rows.map(toNotification));
    }
    return fresh;
  }

  async listActivity(limit = 20): Promise<Activity[]> {
    const rows = await this.db.all(`SELECT * FROM activity WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`, [this.userId, Math.min(Math.max(1, limit), 200)]);
    return rows.map((r) => ({
      id: String(r.id),
      action: r.action as Activity["action"],
      subscriptionId: (r.subscription_id as string) ?? null,
      label: String(r.label),
      createdAt: String(r.created_at),
    }));
  }

  async getSettings(): Promise<Settings> {
    const rows = await this.db.all<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE user_id = $1`, [this.userId]);
    const stored: Record<string, unknown> = {};
    for (const r of rows) stored[r.key] = JSON.parse(r.value);
    const parsed = settingsPatchSchema.safeParse(stored);
    return { ...DEFAULT_SETTINGS, ...(parsed.success ? parsed.data : {}) };
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    const data = parse(settingsPatchSchema, patch);
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      await this.db.run(
        `INSERT INTO settings (user_id, key, value) VALUES ($1, $2, $3) ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value`,
        [this.userId, key, JSON.stringify(value)],
      );
    }
    return this.getSettings();
  }

  async exportData(): Promise<ExportData> {
    const subs = await this.listSubscriptions();
    return {
      format: "subzero-export",
      version: 1,
      exportedAt: now(),
      subscriptions: subs.map((s) => ({ ...s, remindDays: s.remindDays })),
      payments: await this.listPayments(),
      priceHistory: await this.listPriceHistory(),
      settings: await this.getSettings(),
      activity: (await this.listActivity(200)) as unknown as Record<string, unknown>[],
    };
  }

  async importData(raw: ExportData, mode: ImportMode): Promise<ImportResult> {
    // Validate the whole file before touching any stored row.
    const data = parse(exportDataSchema, raw);
    if (mode === "replace") await this.deleteAllData();
    const result: ImportResult = { subscriptions: 0, payments: 0, priceHistory: 0, skipped: 0 };
    const existing = new Set((await this.listSubscriptions()).map((s) => s.id));
    const imported = new Set<string>();

    for (const s of data.subscriptions) {
      if (existing.has(s.id)) {
        result.skipped++;
        continue;
      }
      const { id, createdAt, updatedAt, ...input } = s;
      try {
        await this.createSubscription(input, { id, createdAt, updatedAt });
        imported.add(id);
        result.subscriptions++;
      } catch (e) {
        // An id owned by another user (server mode) is skipped, never overwritten.
        if (e instanceof SubzeroError && e.code === "conflict") result.skipped++;
        else throw e;
      }
    }
    for (const p of data.payments) {
      if (!imported.has(p.subscriptionId)) continue;
      result.payments += await this.db.run(
        `INSERT INTO payments (id, user_id, subscription_id, name, amount_cents, currency, due_date, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
        [p.id, this.userId, p.subscriptionId, p.name, p.amountCents, p.currency, p.dueDate, p.createdAt],
      );
    }
    for (const h of data.priceHistory) {
      if (!imported.has(h.subscriptionId)) continue;
      result.priceHistory += await this.db.run(
        `INSERT INTO price_history (id, user_id, subscription_id, amount_cents, currency, valid_from, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
        [h.id, this.userId, h.subscriptionId, h.amountCents, h.currency, h.validFrom, h.createdAt],
      );
    }
    // Imported subscriptions whose history was exported are already booked up to the export.
    for (const id of imported) {
      const last = data.payments.filter((p) => p.subscriptionId === id).reduce<string | null>((m, p) => (!m || p.dueDate > m ? p.dueDate : m), null);
      if (last) await this.db.run(`UPDATE subscriptions SET booked_until = $1 WHERE id = $2 AND user_id = $3`, [last, id, this.userId]);
    }
    if (mode === "replace") await this.updateSettings(data.settings);
    if (result.subscriptions) await this.log("imported", null, `${result.subscriptions}`);
    return result;
  }

  async deleteAllData(): Promise<void> {
    for (const table of ["payments", "price_history", "notifications", "activity", "subscriptions", "settings"]) {
      await this.db.run(`DELETE FROM ${table} WHERE user_id = $1`, [this.userId]);
    }
  }

  private async addPrice(subscriptionId: string, amountCents: number, currency: string, validFrom: ISODate) {
    await this.db.run(
      `INSERT INTO price_history (id, user_id, subscription_id, amount_cents, currency, valid_from, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [uuid(), this.userId, subscriptionId, amountCents, currency, validFrom, now()],
    );
  }

  private async log(action: Activity["action"], subscriptionId: string | null, label: string) {
    await this.db.run(`INSERT INTO activity (id, user_id, action, subscription_id, label, created_at) VALUES ($1, $2, $3, $4, $5, $6)`, [
      uuid(),
      this.userId,
      action,
      subscriptionId,
      label,
      now(),
    ]);
  }
}

function parse<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: unknown[] } } }, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new SubzeroError("validation", "Invalid input", r.error.issues);
  return r.data;
}
