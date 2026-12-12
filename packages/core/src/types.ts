import { z } from "zod";
import { isISODate } from "./dates";

export const CATEGORIES = [
  "entertainment",
  "music",
  "software",
  "cloud",
  "gaming",
  "productivity",
  "ai",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const STATUSES = ["active", "trial", "paused", "cancelled"] as const;
export type Status = (typeof STATUSES)[number];

export const USAGE_LEVELS = ["frequent", "occasional", "rare", "never"] as const;
export type UsageLevel = (typeof USAGE_LEVELS)[number];

export const INTERVAL_UNITS = ["day", "week", "month", "year"] as const;
export type IntervalUnit = (typeof INTERVAL_UNITS)[number];

/** Presets shown in the UI; "custom" maps to any unit/count pair. */
export const INTERVAL_PRESETS = {
  weekly: { unit: "week", count: 1 },
  monthly: { unit: "month", count: 1 },
  quarterly: { unit: "month", count: 3 },
  halfyearly: { unit: "month", count: 6 },
  yearly: { unit: "year", count: 1 },
} as const satisfies Record<string, { unit: IntervalUnit; count: number }>;

const isoDate = z.string().refine(isISODate, "Invalid date (YYYY-MM-DD)");
const currency = z.string().regex(/^[A-Z]{3}$/, "ISO 4217 currency code");
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
// Only https/http links (cancel pages, websites), never javascript: URLs.
const url = z.string().trim().max(500).regex(/^https?:\/\//i, "URL must start with http(s)://").nullable().optional();
// Custom logos are small data URLs picked by the user.
const logo = z.string().max(300_000).regex(/^data:image\/(png|jpeg|webp|svg\+xml);base64,/).nullable().optional();

export const subscriptionInputSchema = z.object({
  providerId: z.string().max(64).nullable().optional(),
  name: z.string().trim().min(1).max(120),
  category: z.enum(CATEGORIES),
  planName: optionalText(120),
  amountCents: z.number().int().min(0).max(100_000_000),
  currency,
  intervalUnit: z.enum(INTERVAL_UNITS),
  intervalCount: z.number().int().min(1).max(120),
  anchorDate: isoDate,
  status: z.enum(STATUSES).optional(),
  trialEndsOn: isoDate.nullable().optional(),
  pausedOn: isoDate.nullable().optional(),
  cancelledOn: isoDate.nullable().optional(),
  usage: z.enum(USAGE_LEVELS).nullable().optional(),
  /** null = use the global default, [] = no reminders. */
  remindDays: z.array(z.number().int().min(0).max(365)).max(10).nullable().optional(),
  notes: optionalText(5000),
  website: url,
  cancelUrl: url,
  logo,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  priceSource: optionalText(300),
  priceCheckedOn: isoDate.nullable().optional(),
});
export type SubscriptionInput = z.input<typeof subscriptionInputSchema>;
export const subscriptionPatchSchema = subscriptionInputSchema.partial();
export type SubscriptionPatch = z.input<typeof subscriptionPatchSchema>;

export interface Subscription {
  id: string;
  providerId: string | null;
  name: string;
  category: Category;
  planName: string | null;
  amountCents: number;
  currency: string;
  intervalUnit: IntervalUnit;
  intervalCount: number;
  /** First billing date; every later charge is computed from it. */
  anchorDate: string;
  status: Status;
  trialEndsOn: string | null;
  pausedOn: string | null;
  cancelledOn: string | null;
  usage: UsageLevel | null;
  remindDays: number[] | null;
  notes: string | null;
  website: string | null;
  cancelUrl: string | null;
  logo: string | null;
  color: string | null;
  priceSource: string | null;
  priceCheckedOn: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  subscriptionId: string;
  name: string;
  amountCents: number;
  currency: string;
  dueDate: string;
  createdAt: string;
}

export interface PriceChange {
  id: string;
  subscriptionId: string;
  amountCents: number;
  currency: string;
  validFrom: string;
  createdAt: string;
}

export type NotificationKind = "renewal" | "trial_end";

export interface AppNotification {
  id: string;
  subscriptionId: string | null;
  kind: NotificationKind;
  dueDate: string;
  daysBefore: number;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export interface Activity {
  id: string;
  action: "created" | "updated" | "deleted" | "paused" | "resumed" | "cancelled" | "price_changed" | "imported";
  subscriptionId: string | null;
  label: string;
  createdAt: string;
}

export const LANGUAGES = ["de", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export const settingsSchema = z.object({
  language: z.enum(LANGUAGES),
  currency,
  region: z.string().regex(/^[A-Z]{2}$/),
  theme: z.enum(["dark", "light", "system"]),
  /** Custom accent as #rrggbb; null = built-in cyan. Optional so older exports still import. */
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  notificationsEnabled: z.boolean(),
  inAppNotifications: z.boolean(),
  desktopNotifications: z.boolean(),
  emailNotifications: z.boolean(),
  email: z.string().email().max(200).nullable(),
  defaultRemindDays: z.array(z.number().int().min(0).max(365)).max(10),
  savingsGoalMonthlyCents: z.number().int().min(0).max(100_000_000).nullable(),
  displayName: z.string().trim().max(80).nullable(),
});
export type Settings = z.infer<typeof settingsSchema>;
export const settingsPatchSchema = settingsSchema.partial();

export const DEFAULT_SETTINGS: Settings = {
  language: "de",
  currency: "EUR",
  region: "DE",
  theme: "dark",
  accentColor: null,
  notificationsEnabled: true,
  inAppNotifications: true,
  desktopNotifications: true,
  emailNotifications: false,
  email: null,
  defaultRemindDays: [3],
  savingsGoalMonthlyCents: null,
  displayName: null,
};

export class SubzeroError extends Error {
  constructor(
    public code:
      | "validation"
      | "not_found"
      | "auth"
      | "forbidden"
      | "unavailable"
      | "incompatible"
      | "rate_limited"
      | "conflict"
      | "internal",
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
