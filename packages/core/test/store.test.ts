import { describe, expect, it } from "vitest";
import { migrate, previewImport, SqlStore, SubzeroError, verifyTransfer, type SqlDriver } from "../src";
import { pgliteMemory, sqliteMemory } from "./drivers";

const netflix = {
  name: "Netflix",
  category: "entertainment" as const,
  amountCents: 1399,
  currency: "EUR",
  intervalUnit: "month" as const,
  intervalCount: 1,
  anchorDate: "2026-09-15",
  providerId: "netflix",
};

for (const [name, make] of [
  ["sqlite", async () => sqliteMemory()],
  ["postgres (pglite)", pgliteMemory],
] as [string, () => Promise<SqlDriver>][]) {
  describe(`SqlStore on ${name}`, () => {
    async function setup() {
      const db = await make();
      await migrate(db);
      return { db, a: new SqlStore(db, "alice"), b: new SqlStore(db, "bob") };
    }

    it("migrates idempotently", async () => {
      const db = await make();
      expect(await migrate(db)).toEqual([1]);
      expect(await migrate(db)).toEqual([]);
    });

    it("creates, edits and deletes subscriptions", async () => {
      const { a } = await setup();
      const s = await a.createSubscription(netflix);
      expect(s.status).toBe("active");
      expect(s.amountCents).toBe(1399);

      const u = await a.updateSubscription(s.id, { amountCents: 1499, notes: "4K" }, { priceValidFrom: "2026-11-01" });
      expect(u.amountCents).toBe(1499);
      expect(u.notes).toBe("4K");
      expect((await a.listPriceHistory(s.id)).map((p) => p.amountCents).sort()).toEqual([1399, 1499]);

      await a.syncPayments("2026-12-12");
      const payments = await a.listPayments(s.id);
      expect(payments.map((p) => [p.dueDate, p.amountCents])).toEqual([
        ["2026-11-15", 1499],
        ["2026-10-15", 1399],
        ["2026-09-15", 1399],
      ]);

      await a.deleteSubscription(s.id);
      expect(await a.listSubscriptions()).toEqual([]);
      expect(await a.listPayments()).toEqual([]);
      const activity = await a.listActivity();
      expect(activity.map((x) => x.action)).toContain("deleted");
    });

    it("rejects invalid input", async () => {
      const { a } = await setup();
      await expect(a.createSubscription({ ...netflix, amountCents: -1 })).rejects.toBeInstanceOf(SubzeroError);
      await expect(a.createSubscription({ ...netflix, anchorDate: "2026-02-30" })).rejects.toBeInstanceOf(SubzeroError);
      await expect(a.createSubscription({ ...netflix, cancelUrl: "javascript:alert(1)" })).rejects.toBeInstanceOf(SubzeroError);
    });

    it("keeps users apart", async () => {
      const { a, b } = await setup();
      const s = await a.createSubscription(netflix);
      expect(await b.listSubscriptions()).toEqual([]);
      await expect(b.getSubscription(s.id)).rejects.toMatchObject({ code: "not_found" });
      await expect(b.updateSubscription(s.id, { name: "x" })).rejects.toMatchObject({ code: "not_found" });
      await expect(b.deleteSubscription(s.id)).rejects.toMatchObject({ code: "not_found" });
      // Importing alice's ids into bob's account must not steal or overwrite them.
      const exported = await a.exportData();
      const r = await b.importData(exported, "merge");
      expect(r.subscriptions).toBe(0);
      expect(r.skipped).toBe(1);
      expect((await a.getSubscription(s.id)).name).toBe("Netflix");
    });

    it("pauses without booking charges and resumes from the resume date", async () => {
      const { a } = await setup();
      const s = await a.createSubscription({ ...netflix, anchorDate: "2026-01-10" });
      await a.updateSubscription(s.id, { status: "paused", pausedOn: "2026-03-01" });
      await a.syncPayments("2026-06-30");
      expect((await a.listPayments(s.id)).length).toBe(2); // Jan + Feb
      const resumed = await a.updateSubscription(s.id, { status: "active", anchorDate: "2026-07-05" });
      expect(resumed.pausedOn).toBeNull();
      await a.syncPayments("2026-08-10");
      expect((await a.listPayments(s.id)).map((p) => p.dueDate)).toEqual(["2026-08-05", "2026-07-05", "2026-02-10", "2026-01-10"]);
    });

    it("does not re-book a payment the user deleted", async () => {
      const { a } = await setup();
      const s = await a.createSubscription(netflix);
      await a.syncPayments("2026-10-01");
      const [p] = await a.listPayments(s.id);
      await a.deletePayment(p.id);
      await a.syncPayments("2026-10-02");
      expect(await a.listPayments(s.id)).toEqual([]);
    });

    it("never stores the same reminder twice", async () => {
      const { a } = await setup();
      await a.updateSettings({ defaultRemindDays: [3, 1] });
      await a.createSubscription({ ...netflix, anchorDate: "2026-12-15" });
      const first = await a.generateReminders("2026-12-13");
      expect(first).toHaveLength(1);
      expect(first[0].body).toContain("13,99");
      expect(await a.generateReminders("2026-12-13")).toEqual([]);
      expect(await a.generateReminders("2026-12-14")).toHaveLength(1); // "1 day" reminder is a new one
      await a.markNotificationsRead("all");
      expect((await a.listNotifications()).every((n) => n.readAt)).toBe(true);
    });

    it("stores settings with defaults and validation", async () => {
      const { a } = await setup();
      expect((await a.getSettings()).currency).toBe("EUR");
      expect((await a.updateSettings({ language: "en" })).language).toBe("en");
      await expect(a.updateSettings({ currency: "euro" } as never)).rejects.toMatchObject({ code: "validation" });
    });

    it("exports, previews and imports with merge and replace", async () => {
      const { a, db } = await setup();
      await a.createSubscription(netflix);
      await a.syncPayments("2026-12-12");
      const data = await a.exportData();
      expect(data.subscriptions).toHaveLength(1);

      const c = new SqlStore(db, "carol");
      expect(previewImport([], data).duplicates).toBe(0);
      // A file can only be imported once into an account (ids are global).
      const fresh = JSON.parse(JSON.stringify(data).replaceAll(data.subscriptions[0].id, "copy-1"));
      fresh.payments = fresh.payments.map((p: { id: string }, i: number) => ({ ...p, id: `pay-${i}` }));
      fresh.priceHistory = fresh.priceHistory.map((p: { id: string }, i: number) => ({ ...p, id: `ph-${i}` }));
      const r = await c.importData(fresh, "merge");
      expect(r).toMatchObject({ subscriptions: 1, payments: 3, skipped: 0 });
      expect(verifyTransfer(fresh, await c.exportData())).toEqual([]);
      // Merge again: nothing duplicated.
      expect((await c.importData(fresh, "merge")).skipped).toBe(1);
      expect(await c.listSubscriptions()).toHaveLength(1);
      // Booked history is kept; no duplicate charges after import.
      await c.syncPayments("2026-12-12");
      expect(await c.listPayments()).toHaveLength(3);

      await expect(c.importData({ ...fresh, format: "nope" } as never, "replace")).rejects.toMatchObject({ code: "validation" });
      expect(await c.listSubscriptions()).toHaveLength(1); // invalid file deleted nothing
    });
  });
}
