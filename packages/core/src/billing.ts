import { addDays, addMonths, diffDays, parseISODate, type ISODate } from "./dates";
import type { IntervalUnit, PriceChange, Subscription } from "./types";

const DAYS_PER_YEAR = 365.2425;

/** How often a plan bills per year (weekly = 52.18, quarterly = 4, ...). */
export function chargesPerYear(unit: IntervalUnit, count: number): number {
  switch (unit) {
    case "day":
      return DAYS_PER_YEAR / count;
    case "week":
      return DAYS_PER_YEAR / 7 / count;
    case "month":
      return 12 / count;
    case "year":
      return 1 / count;
  }
}

/** Monthly equivalent in minor units (unrounded; round only for display). */
export function monthlyCost(s: Pick<Subscription, "amountCents" | "intervalUnit" | "intervalCount">): number {
  return (s.amountCents * chargesPerYear(s.intervalUnit, s.intervalCount)) / 12;
}

export function yearlyCost(s: Pick<Subscription, "amountCents" | "intervalUnit" | "intervalCount">): number {
  return monthlyCost(s) * 12;
}

/** The k-th charge date (k = 0 is the anchor). Months are always counted from the anchor,
 *  so a plan anchored on the 31st bills on the last day of short months and on the 31st again after. */
export function nthCharge(anchor: ISODate, unit: IntervalUnit, count: number, k: number): ISODate {
  switch (unit) {
    case "day":
      return addDays(anchor, k * count);
    case "week":
      return addDays(anchor, k * count * 7);
    case "month":
      return addMonths(anchor, k * count, parseISODate(anchor).d);
    case "year":
      return addMonths(anchor, k * count * 12, parseISODate(anchor).d);
  }
}

/** Last date on which the subscription can still bill (inclusive), or null when open ended. */
export function billingEnd(s: Subscription): ISODate | null {
  if (s.status === "cancelled") return s.cancelledOn ? addDays(s.cancelledOn, -1) : null;
  if (s.status === "paused") return s.pausedOn ? addDays(s.pausedOn, -1) : null;
  return null;
}

/** All charge dates within [from, to], inclusive, honouring pause/cancel. */
export function chargesBetween(s: Subscription, from: ISODate, to: ISODate): ISODate[] {
  const end = billingEnd(s);
  // A paused/cancelled plan without a date never bills in the future.
  if ((s.status === "paused" || s.status === "cancelled") && !end) return [];
  const last = end && end < to ? end : to;
  if (last < from || last < s.anchorDate) return [];

  // Jump close to `from` instead of iterating from the anchor.
  const approxStep = 365.2425 / chargesPerYear(s.intervalUnit, s.intervalCount);
  let k = Math.max(0, Math.floor(diffDays(s.anchorDate, from) / approxStep) - 2);
  const out: ISODate[] = [];
  for (;;) {
    const date = nthCharge(s.anchorDate, s.intervalUnit, s.intervalCount, k++);
    if (date > last) break;
    if (date >= from) out.push(date);
  }
  return out;
}

/** Next charge on or after `today`, or null for paused/cancelled plans. */
export function nextCharge(s: Subscription, today: ISODate): ISODate | null {
  if (s.status === "paused" || s.status === "cancelled") return null;
  // Look ahead far enough for any interval (max 120 years would be silly; 11 years covers 10-year plans).
  const horizon = addDays(today, Math.ceil(366 * Math.max(1, s.intervalUnit === "year" ? s.intervalCount + 1 : 2)));
  return chargesBetween(s, today, horizon)[0] ?? null;
}

/** Price in effect on `date`, using recorded price changes (newest validFrom <= date). */
export function priceOn(s: Subscription, history: PriceChange[], date: ISODate): number {
  const applicable = history
    .filter((h) => h.subscriptionId === s.id && h.validFrom <= date)
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : a.validFrom > b.validFrom ? -1 : 0));
  if (applicable.length) return applicable[0].amountCents;
  // Before the first recorded change, the oldest recorded price applies.
  const oldest = history.filter((h) => h.subscriptionId === s.id).sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1))[0];
  return oldest ? oldest.amountCents : s.amountCents;
}

/** True when the subscription currently costs money. */
export function isBilling(s: Subscription): boolean {
  return s.status === "active" || s.status === "trial";
}
