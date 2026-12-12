import { isBilling, monthlyCost } from "./billing";
import { catalogPrice, getProvider, type CatalogPlan, type Provider } from "./catalog";
import { diffDays, type ISODate } from "./dates";
import type { Category, Subscription } from "./types";

export interface UnusedRecommendation {
  type: "unused";
  subscription: Subscription;
  monthlyCents: number;
}

export interface OverlapRecommendation {
  type: "overlap";
  category: Category;
  subscriptions: Subscription[];
  monthlyCents: number;
  /** Estimated saving if all but the one to keep are cancelled. */
  savingMonthlyCents: number;
  keep: Subscription;
}

export interface AlternativeRecommendation {
  type: "alternative";
  subscription: Subscription;
  currentMonthlyCents: number;
  alternative: Provider;
  plan: CatalogPlan;
  alternativeMonthlyCents: number;
  source: string;
  checkedOn: string;
}

/** Categories where several plans usually mean paying twice for the same thing. */
const OVERLAP_CATEGORIES: Category[] = ["entertainment", "music", "cloud", "ai", "gaming"];
const USAGE_RANK = { frequent: 3, occasional: 2, rare: 1, never: 0 } as const;

/** Plans the user rated "rare" or "never". Based only on the user's own rating. */
export function unusedSubscriptions(subs: Subscription[]): UnusedRecommendation[] {
  return subs
    .filter((s) => isBilling(s) && (s.usage === "rare" || s.usage === "never"))
    .map((s) => ({ type: "unused" as const, subscription: s, monthlyCents: monthlyCost(s) }))
    .sort((a, b) => b.monthlyCents - a.monthlyCents);
}

/** Possible overlaps: two or more billing plans in the same overlap-prone category. */
export function possibleOverlaps(subs: Subscription[]): OverlapRecommendation[] {
  const out: OverlapRecommendation[] = [];
  for (const category of OVERLAP_CATEGORIES) {
    const group = subs.filter((s) => isBilling(s) && s.category === category);
    if (group.length < 2) continue;
    // Keep the best-used plan; ties go to the cheaper one.
    const keep = [...group].sort(
      (a, b) => (USAGE_RANK[b.usage ?? "occasional"] - USAGE_RANK[a.usage ?? "occasional"]) || monthlyCost(a) - monthlyCost(b),
    )[0];
    const total = group.reduce((s, x) => s + monthlyCost(x), 0);
    out.push({ type: "overlap", category, subscriptions: group, monthlyCents: total, savingMonthlyCents: total - monthlyCost(keep), keep });
  }
  return out;
}

/** Cheaper plans from the catalog, only where the catalog holds a sourced price. */
export function cheaperAlternatives(subs: Subscription[], region: string): AlternativeRecommendation[] {
  const out: AlternativeRecommendation[] = [];
  for (const s of subs.filter(isBilling)) {
    const provider = getProvider(s.providerId);
    if (!provider) continue;
    const current = monthlyCost(s);
    const candidates = [provider, ...provider.alternatives.map((id) => getProvider(id)).filter((p): p is Provider => !!p)];
    for (const alt of candidates) {
      for (const plan of alt.plans) {
        const price = catalogPrice(plan, region, s.currency);
        if (!price) continue;
        const altMonthly = monthlyCost({ amountCents: price.amountCents, intervalUnit: plan.intervalUnit, intervalCount: plan.intervalCount });
        if (alt.id === provider.id && plan.name === s.planName) continue;
        if (altMonthly < current) {
          out.push({ type: "alternative", subscription: s, currentMonthlyCents: current, alternative: alt, plan, alternativeMonthlyCents: altMonthly, source: price.source, checkedOn: price.checkedOn });
        }
      }
    }
  }
  return out.sort((a, b) => b.currentMonthlyCents - b.alternativeMonthlyCents - (a.currentMonthlyCents - a.alternativeMonthlyCents));
}

export interface SavingsOverview {
  /** Estimated, not guaranteed: what cancelling the flagged plans would save per month. */
  potentialMonthlyCents: number;
  potentialYearlyCents: number;
  recommendationCount: number;
  /** Plans the user actually cancelled: their monthly cost no longer paid. */
  realizedMonthlyCents: number;
  /** Money not spent since cancellation (monthly cost × months since cancelling). */
  realizedToDateCents: number;
  unused: UnusedRecommendation[];
  overlaps: OverlapRecommendation[];
  alternatives: AlternativeRecommendation[];
}

export function savingsOverview(subs: Subscription[], today: ISODate, currency: string, region: string): SavingsOverview {
  const same = subs.filter((s) => s.currency === currency);
  const unused = unusedSubscriptions(same);
  const overlaps = possibleOverlaps(same);
  const alternatives = cheaperAlternatives(same, region);

  // Count each plan's saving once, even when several recommendations name it.
  const saving = new Map<string, number>();
  for (const u of unused) saving.set(u.subscription.id, u.monthlyCents);
  for (const o of overlaps) for (const s of o.subscriptions) if (s.id !== o.keep.id) saving.set(s.id, monthlyCost(s));
  for (const a of alternatives) {
    if (!saving.has(a.subscription.id)) saving.set(a.subscription.id, a.currentMonthlyCents - a.alternativeMonthlyCents);
  }
  const potential = [...saving.values()].reduce((a, b) => a + b, 0);

  const cancelled = same.filter((s) => s.status === "cancelled" && s.cancelledOn);
  const realizedMonthly = cancelled.reduce((sum, s) => sum + monthlyCost(s), 0);
  const realizedToDate = cancelled.reduce((sum, s) => {
    const months = Math.max(0, diffDays(s.cancelledOn!, today)) / 30.436875;
    return sum + monthlyCost(s) * months;
  }, 0);

  return {
    potentialMonthlyCents: potential,
    potentialYearlyCents: potential * 12,
    recommendationCount: unused.length + overlaps.length + alternatives.length,
    realizedMonthlyCents: realizedMonthly,
    realizedToDateCents: realizedToDate,
    unused,
    overlaps,
    alternatives,
  };
}

export interface WhatIfResult {
  currentMonthlyCents: number;
  newMonthlyCents: number;
  savingMonthlyCents: number;
  currentYearlyCents: number;
  newYearlyCents: number;
  savingYearlyCents: number;
}

/** Pure simulation: never touches stored data. */
export function simulateCancellation(subs: Subscription[], cancelIds: Iterable<string>, currency: string): WhatIfResult {
  const cancel = new Set(cancelIds);
  const billing = subs.filter((s) => isBilling(s) && s.currency === currency);
  const current = billing.reduce((s, x) => s + monthlyCost(x), 0);
  const next = billing.filter((s) => !cancel.has(s.id)).reduce((s, x) => s + monthlyCost(x), 0);
  return {
    currentMonthlyCents: current,
    newMonthlyCents: next,
    savingMonthlyCents: current - next,
    currentYearlyCents: current * 12,
    newYearlyCents: next * 12,
    savingYearlyCents: (current - next) * 12,
  };
}
