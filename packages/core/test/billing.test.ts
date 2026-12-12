import { describe, expect, it } from "vitest";
import {
  addMonths,
  chargesBetween,
  computeStats,
  dueReminders,
  monthlyCost,
  nextCharge,
  parseMoney,
  possibleOverlaps,
  savingsOverview,
  simulateCancellation,
  startOfWeek,
  todayISO,
  DEFAULT_SETTINGS,
  normalizeServerUrl,
  isInsecureRemote,
  searchProviders,
  type Subscription,
} from "../src";

function sub(p: Partial<Subscription>): Subscription {
  return {
    id: p.id ?? "s1",
    providerId: null,
    name: "Test",
    category: "entertainment",
    planName: null,
    amountCents: 1000,
    currency: "EUR",
    intervalUnit: "month",
    intervalCount: 1,
    anchorDate: "2024-01-31",
    status: "active",
    trialEndsOn: null,
    pausedOn: null,
    cancelledOn: null,
    usage: null,
    remindDays: null,
    notes: null,
    website: null,
    cancelUrl: null,
    logo: null,
    color: null,
    priceSource: null,
    priceCheckedOn: null,
    createdAt: "",
    updatedAt: "",
    ...p,
  };
}

describe("dates", () => {
  it("clamps month ends and returns to the 31st", () => {
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29"); // leap year
    expect(addMonths("2023-01-31", 1)).toBe("2023-02-28");
    expect(chargesBetween(sub({}), "2024-01-01", "2024-05-31")).toEqual(["2024-01-31", "2024-02-29", "2024-03-31", "2024-04-30", "2024-05-31"]);
  });

  it("handles yearly plans anchored on Feb 29", () => {
    const s = sub({ anchorDate: "2024-02-29", intervalUnit: "year" });
    expect(chargesBetween(s, "2024-01-01", "2028-12-31")).toEqual(["2024-02-29", "2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);
  });

  it("ignores DST: weekly charges across the March/October switch stay 7 days apart", () => {
    const s = sub({ anchorDate: "2026-03-23", intervalUnit: "week" });
    expect(chargesBetween(s, "2026-03-23", "2026-04-06")).toEqual(["2026-03-23", "2026-03-30", "2026-04-06"]);
    const o = sub({ anchorDate: "2026-10-19", intervalUnit: "week" });
    expect(chargesBetween(o, "2026-10-19", "2026-11-02")).toEqual(["2026-10-19", "2026-10-26", "2026-11-02"]);
  });

  it("computes today in a given time zone", () => {
    const instant = new Date("2026-03-29T22:30:00Z"); // after the DST switch in Berlin
    expect(todayISO("Europe/Berlin", instant)).toBe("2026-03-30");
    expect(todayISO("America/New_York", instant)).toBe("2026-03-29");
  });

  it("starts weeks on Monday", () => {
    expect(startOfWeek("2026-12-13")).toBe("2026-12-07"); // Sunday
    expect(startOfWeek("2026-12-07")).toBe("2026-12-07");
  });
});

describe("billing", () => {
  it("converts intervals to monthly cost", () => {
    expect(monthlyCost({ amountCents: 1200, intervalUnit: "year", intervalCount: 1 })).toBe(100);
    expect(monthlyCost({ amountCents: 300, intervalUnit: "month", intervalCount: 3 })).toBe(100);
    expect(monthlyCost({ amountCents: 600, intervalUnit: "month", intervalCount: 6 })).toBe(100);
    expect(Math.round(monthlyCost({ amountCents: 100, intervalUnit: "week", intervalCount: 1 }))).toBe(435);
  });

  it("finds the next charge and respects pause/cancel", () => {
    expect(nextCharge(sub({}), "2024-02-01")).toBe("2024-02-29");
    expect(nextCharge(sub({ status: "paused", pausedOn: "2024-02-10" }), "2024-02-01")).toBeNull();
    expect(chargesBetween(sub({ status: "cancelled", cancelledOn: "2024-03-15" }), "2024-01-01", "2024-12-31")).toEqual(["2024-01-31", "2024-02-29"]);
  });

  it("finds next charge for a 2-yearly plan", () => {
    expect(nextCharge(sub({ anchorDate: "2020-06-01", intervalUnit: "year", intervalCount: 2 }), "2026-06-02")).toBe("2028-06-01");
  });

  it("parses German and English money input", () => {
    expect(parseMoney("12,99")).toBe(1299);
    expect(parseMoney("1.299,00 €")).toBe(129900);
    expect(parseMoney("12.5")).toBe(1250);
    expect(parseMoney("abc")).toBeNull();
  });
});

describe("stats and savings", () => {
  const subs = [
    sub({ id: "a", name: "Netflix", amountCents: 1399, anchorDate: "2026-01-05", usage: "rare" }),
    sub({ id: "b", name: "Disney+", amountCents: 999, anchorDate: "2026-01-10", usage: "frequent" }),
    sub({ id: "c", name: "Spotify", category: "music", amountCents: 1199, anchorDate: "2026-01-01" }),
    sub({ id: "d", name: "Old", amountCents: 500, status: "cancelled", cancelledOn: "2026-06-01", anchorDate: "2026-01-01" }),
    sub({ id: "e", name: "USD", amountCents: 2000, currency: "USD", anchorDate: "2026-01-01" }),
  ];

  it("sums only billing plans in the chosen currency", () => {
    const st = computeStats(subs, [], "2026-12-12", "EUR");
    expect(st.monthlyCents).toBe(1399 + 999 + 1199);
    expect(st.activeCount).toBe(3);
    expect(st.otherCurrencyCount).toBe(1);
    expect(st.forecast).toHaveLength(12);
    expect(st.forecast[0].month).toBe("2026-12");
    expect(st.history.at(-1)!.month).toBe("2026-12");
  });

  it("flags overlaps and keeps the best-used plan", () => {
    const o = possibleOverlaps(subs.filter((s) => s.currency === "EUR"));
    expect(o).toHaveLength(1);
    expect(o[0].keep.id).toBe("b");
    expect(o[0].savingMonthlyCents).toBe(1399);
  });

  it("does not double count a plan that is both unused and overlapping", () => {
    const s = savingsOverview(subs, "2026-12-12", "EUR", "DE");
    expect(s.potentialMonthlyCents).toBe(1399);
    expect(s.realizedMonthlyCents).toBe(500);
    expect(s.alternatives).toEqual([]); // catalog has no sourced prices
  });

  it("simulates without changing anything", () => {
    const r = simulateCancellation(subs, ["a", "c"], "EUR");
    expect(r.savingMonthlyCents).toBe(1399 + 1199);
    expect(r.newYearlyCents).toBe(999 * 12);
    expect(subs[0].status).toBe("active");
  });
});

describe("reminders", () => {
  const settings = { ...DEFAULT_SETTINGS, defaultRemindDays: [7, 3, 1] };

  it("fires only the closest offset", () => {
    const r = dueReminders([sub({ name: "Netflix", amountCents: 1399, anchorDate: "2026-12-15" })], settings, "2026-12-13");
    expect(r).toHaveLength(1);
    expect(r[0].daysBefore).toBe(3);
    expect(r[0].body.replace(/\s/g, " ")).toBe("Netflix wird in 2 Tagen für 13,99 € verlängert.");
  });

  it("produces a stable key so a reminder is never stored twice", () => {
    const s = [sub({ anchorDate: "2026-12-15" })];
    expect(dueReminders(s, settings, "2026-12-12")[0].key).toBe(dueReminders(s, settings, "2026-12-12")[0].key);
  });

  it("respects per-subscription none and global off", () => {
    expect(dueReminders([sub({ anchorDate: "2026-12-15", remindDays: [] })], settings, "2026-12-14")).toEqual([]);
    expect(dueReminders([sub({ anchorDate: "2026-12-15" })], { ...settings, notificationsEnabled: false }, "2026-12-14")).toEqual([]);
  });

  it("reminds before a trial ends", () => {
    const r = dueReminders([sub({ status: "trial", trialEndsOn: "2026-12-20", anchorDate: "2026-12-20" })], settings, "2026-12-13");
    expect(r.map((x) => x.kind)).toEqual(["trial_end"]);
  });
});

describe("connection helpers", () => {
  it("normalizes server addresses", () => {
    expect(normalizeServerUrl("192.168.178.50", 3000)).toBe("http://192.168.178.50:3000");
    expect(normalizeServerUrl("https://subzero.example.com/")).toBe("https://subzero.example.com");
    expect(() => normalizeServerUrl("x", 70000)).toThrow();
  });

  it("warns only for plain http outside the LAN", () => {
    expect(isInsecureRemote("http://192.168.178.50:3000")).toBe(false);
    expect(isInsecureRemote("http://localhost:3000")).toBe(false);
    expect(isInsecureRemote("http://203.0.113.5:3000")).toBe(true);
    expect(isInsecureRemote("https://203.0.113.5")).toBe(false);
  });

  it("searches providers by name and alias", () => {
    expect(searchProviders("netf")[0].id).toBe("netflix");
    expect(searchProviders("disney+")[0].id).toBe("disney-plus");
    expect(searchProviders("office")[0].id).toBe("microsoft-365");
  });
});
