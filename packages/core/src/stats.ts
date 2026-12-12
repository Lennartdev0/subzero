import { chargesBetween, isBilling, monthlyCost, priceOn } from "./billing";
import { addDays, addMonths, monthKey, startOfMonth, type ISODate } from "./dates";
import type { Category, Payment, PriceChange, Subscription } from "./types";
import { CATEGORIES } from "./types";

export interface UpcomingCharge {
  subscription: Subscription;
  date: ISODate;
  amountCents: number;
}

/** Every charge in [from, to], sorted by date, using the price in effect on that date. */
export function upcomingCharges(subs: Subscription[], from: ISODate, to: ISODate, history: PriceChange[] = []): UpcomingCharge[] {
  const out: UpcomingCharge[] = [];
  for (const s of subs) {
    for (const date of chargesBetween(s, from, to)) {
      out.push({ subscription: s, date, amountCents: priceOn(s, history, date) });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.subscription.name.localeCompare(b.subscription.name)));
}

export interface Stats {
  currency: string;
  /** Subscriptions billed in another currency; excluded from totals (no FX conversion). */
  otherCurrencyCount: number;
  monthlyCents: number;
  yearlyCents: number;
  activeCount: number;
  pausedCount: number;
  cancelledCount: number;
  trialCount: number;
  totalPaidCents: number;
  paidThisYearCents: number;
  byCategory: { category: Category; monthlyCents: number; count: number }[];
  byProvider: { name: string; subscriptionId: string; monthlyCents: number; paidCents: number }[];
  /** Booked payments of the last 12 months, oldest first. */
  history: { month: string; cents: number }[];
  /** Expected charges for the next 12 months, starting with the current month. */
  forecast: { month: string; cents: number }[];
  forecastNext12Cents: number;
  mostExpensive: { subscription: Subscription; monthlyCents: number }[];
}

export function computeStats(
  subs: Subscription[],
  payments: Payment[],
  today: ISODate,
  currency: string,
  history: PriceChange[] = [],
): Stats {
  const same = subs.filter((s) => s.currency === currency);
  const billing = same.filter(isBilling);
  const sameIds = new Set(same.map((s) => s.id));
  const pay = payments.filter((p) => p.currency === currency);

  const monthly = billing.reduce((sum, s) => sum + monthlyCost(s), 0);

  const byCategory = CATEGORIES.map((category) => {
    const inCat = billing.filter((s) => s.category === category);
    return { category, monthlyCents: inCat.reduce((sum, s) => sum + monthlyCost(s), 0), count: inCat.length };
  }).filter((c) => c.count > 0);

  const paidBySub = new Map<string, number>();
  for (const p of pay) paidBySub.set(p.subscriptionId, (paidBySub.get(p.subscriptionId) ?? 0) + p.amountCents);
  const byProvider = same
    .map((s) => ({ name: s.name, subscriptionId: s.id, monthlyCents: isBilling(s) ? monthlyCost(s) : 0, paidCents: paidBySub.get(s.id) ?? 0 }))
    .filter((p) => p.monthlyCents > 0 || p.paidCents > 0)
    .sort((a, b) => b.monthlyCents - a.monthlyCents || b.paidCents - a.paidCents);

  const firstMonth = addMonths(startOfMonth(today), -11);
  const historyMap = new Map<string, number>();
  for (let i = 0; i < 12; i++) historyMap.set(monthKey(addMonths(firstMonth, i)), 0);
  for (const p of pay) {
    const k = monthKey(p.dueDate);
    if (historyMap.has(k)) historyMap.set(k, historyMap.get(k)! + p.amountCents);
  }

  const forecastStart = startOfMonth(today);
  const forecastEnd = addDays(addMonths(forecastStart, 12), -1);
  const forecastMap = new Map<string, number>();
  for (let i = 0; i < 12; i++) forecastMap.set(monthKey(addMonths(forecastStart, i)), 0);
  // Past days of the current month count as booked payments, future days as forecast.
  for (const p of pay) if (p.dueDate >= forecastStart && p.dueDate < today) forecastMap.set(monthKey(p.dueDate), forecastMap.get(monthKey(p.dueDate))! + p.amountCents);
  for (const c of upcomingCharges(same, today, forecastEnd, history)) {
    forecastMap.set(monthKey(c.date), forecastMap.get(monthKey(c.date))! + c.amountCents);
  }
  const next12 = upcomingCharges(same, today, addDays(addMonths(today, 12), -1), history).reduce((s, c) => s + c.amountCents, 0);

  return {
    currency,
    otherCurrencyCount: subs.filter((s) => !sameIds.has(s.id) && isBilling(s)).length,
    monthlyCents: monthly,
    yearlyCents: monthly * 12,
    activeCount: billing.length,
    pausedCount: same.filter((s) => s.status === "paused").length,
    cancelledCount: same.filter((s) => s.status === "cancelled").length,
    trialCount: same.filter((s) => s.status === "trial").length,
    totalPaidCents: pay.reduce((s, p) => s + p.amountCents, 0),
    paidThisYearCents: pay.filter((p) => p.dueDate.slice(0, 4) === today.slice(0, 4) && p.dueDate <= today).reduce((s, p) => s + p.amountCents, 0),
    byCategory,
    byProvider,
    history: [...historyMap].map(([month, cents]) => ({ month, cents })),
    forecast: [...forecastMap].map(([month, cents]) => ({ month, cents })),
    forecastNext12Cents: next12,
    mostExpensive: billing
      .map((s) => ({ subscription: s, monthlyCents: monthlyCost(s) }))
      .sort((a, b) => b.monthlyCents - a.monthlyCents)
      .slice(0, 5),
  };
}

