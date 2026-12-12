import { z } from "zod";
import type { ISODate } from "./dates";
import type { Activity, AppNotification, Payment, PriceChange, Settings, Subscription, SubscriptionInput, SubscriptionPatch } from "./types";
import { settingsPatchSchema, subscriptionInputSchema } from "./types";

/**
 * The one data interface the UI talks to. LocalDataProvider (SQLite on this PC) and
 * RemoteDataProvider (SUBZERO server REST API) both implement it, so every screen works the
 * same in both modes.
 */
export interface DataProvider {
  readonly mode: "local" | "server";

  listSubscriptions(): Promise<Subscription[]>;
  getSubscription(id: string): Promise<Subscription>;
  createSubscription(input: SubscriptionInput): Promise<Subscription>;
  updateSubscription(id: string, patch: SubscriptionPatch, opts?: { priceValidFrom?: ISODate }): Promise<Subscription>;
  deleteSubscription(id: string): Promise<void>;

  listPayments(subscriptionId?: string): Promise<Payment[]>;
  deletePayment(id: string): Promise<void>;
  listPriceHistory(subscriptionId?: string): Promise<PriceChange[]>;

  listNotifications(): Promise<AppNotification[]>;
  markNotificationsRead(ids: string[] | "all"): Promise<void>;
  /** Stores reminders due today; returns only the ones that are new (never shown before). */
  generateReminders(today: ISODate): Promise<AppNotification[]>;

  listActivity(limit?: number): Promise<Activity[]>;

  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;

  /** Books charges that fell due up to `today` as payments (idempotent). */
  syncPayments(today: ISODate): Promise<number>;

  exportData(): Promise<ExportData>;
  importData(data: ExportData, mode: ImportMode): Promise<ImportResult>;
  /** Deletes every subscription, payment, notification, activity and setting of this user. */
  deleteAllData(): Promise<void>;
}

export type ImportMode = "merge" | "replace";

const row = z.record(z.string(), z.unknown());
export const exportDataSchema = z.object({
  format: z.literal("subzero-export"),
  version: z.literal(1),
  exportedAt: z.string(),
  subscriptions: z.array(subscriptionInputSchema.extend({ id: z.string().min(1).max(64), createdAt: z.string(), updatedAt: z.string() })),
  payments: z.array(z.object({ id: z.string().min(1).max(64), subscriptionId: z.string(), name: z.string(), amountCents: z.number().int(), currency: z.string(), dueDate: z.string(), createdAt: z.string() })),
  priceHistory: z.array(z.object({ id: z.string().min(1).max(64), subscriptionId: z.string(), amountCents: z.number().int(), currency: z.string(), validFrom: z.string(), createdAt: z.string() })),
  settings: settingsPatchSchema,
  activity: z.array(row).optional(),
});
export type ExportData = z.infer<typeof exportDataSchema>;

export interface ImportResult {
  subscriptions: number;
  payments: number;
  priceHistory: number;
  skipped: number;
}

export interface ImportPreview {
  subscriptions: number;
  payments: number;
  priceHistory: number;
  /** Subscriptions already present (same id) - merge keeps the existing ones. */
  duplicates: number;
  newSubscriptions: string[];
}

export function previewImport(existing: Subscription[], data: ExportData): ImportPreview {
  const ids = new Set(existing.map((s) => s.id));
  const fresh = data.subscriptions.filter((s) => !ids.has(s.id));
  return {
    subscriptions: data.subscriptions.length,
    payments: data.payments.length,
    priceHistory: data.priceHistory.length,
    duplicates: data.subscriptions.length - fresh.length,
    newSubscriptions: fresh.map((s) => s.name),
  };
}

/** Compares two exports after a transfer; returns human-readable problems (empty = ok). */
export function verifyTransfer(source: ExportData, target: ExportData): string[] {
  const problems: string[] = [];
  const targetSubs = new Map(target.subscriptions.map((s) => [s.id, s]));
  for (const s of source.subscriptions) {
    const t = targetSubs.get(s.id);
    if (!t) problems.push(`missing subscription ${s.name}`);
    else if (t.amountCents !== s.amountCents || t.anchorDate !== s.anchorDate) problems.push(`subscription ${s.name} differs`);
  }
  const targetPayments = new Set(target.payments.map((p) => p.id));
  const missingPayments = source.payments.filter((p) => !targetPayments.has(p.id)).length;
  if (missingPayments) problems.push(`${missingPayments} payments missing`);
  return problems;
}
