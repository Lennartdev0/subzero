import { describe, expect, it } from "vitest";
import { ApiClient, CORE_MIGRATIONS, migrate, RemoteDataProvider, SubzeroError, type FetchLike } from "@subzero/core";
import { createApp } from "../src/app";
import { Auth, hashPassword, verifyPassword } from "../src/auth";
import { openDatabase, SERVER_MIGRATIONS } from "../src/db";

async function setup(allowRegistration = false) {
  const db = openDatabase(undefined, ":memory:");
  await migrate(db, [...CORE_MIGRATIONS, ...SERVER_MIGRATIONS]);
  const { app, auth } = createApp({ db, version: "test", allowRegistration, trustProxy: true });
  await auth.createUser("alice", "correct horse battery", true);
  await auth.createUser("bob", "another long password");
  // Route the real API client through the in-process app.
  const fetchImpl: FetchLike = async (url, init) => app.request(url.replace("http://test", ""), init);
  const client = async (user: string, password: string) => {
    const api = new ApiClient("http://test", null, fetchImpl);
    const { token } = await api.login(user, password);
    api.setToken(token);
    return { api, data: new RemoteDataProvider(api) };
  };
  return { app, auth, fetchImpl, client };
}

const sub = { name: "Netflix", category: "entertainment", amountCents: 1399, currency: "EUR", intervalUnit: "month", intervalCount: 1, anchorDate: "2026-11-15" } as const;

describe("SUBZERO server", () => {
  it("hashes passwords with scrypt and never stores plain text", async () => {
    const h = await hashPassword("secret password");
    expect(h).toMatch(/^scrypt\$/);
    expect(h).not.toContain("secret");
    expect(await verifyPassword("secret password", h)).toBe(true);
    expect(await verifyPassword("wrong password", h)).toBe(false);
  });

  it("reports health and version for the connection test", async () => {
    const { fetchImpl } = await setup();
    const h = await new ApiClient("http://test", null, fetchImpl).health();
    expect(h).toMatchObject({ name: "subzero", apiVersion: 1, database: "sqlite" });
  });

  it("rejects missing, wrong and logged-out tokens", async () => {
    const { app, fetchImpl, client } = await setup();
    expect((await app.request("/api/v1/subscriptions")).status).toBe(401);
    expect((await app.request("/api/v1/subscriptions", { headers: { authorization: "Bearer nope" } })).status).toBe(401);
    await expect(new ApiClient("http://test", null, fetchImpl).login("alice", "wrong password!")).rejects.toMatchObject({ code: "auth" });
    await expect(new ApiClient("http://test", null, fetchImpl).login("nobody", "wrong password!")).rejects.toMatchObject({ code: "auth" });
    const { api } = await client("alice", "correct horse battery");
    await api.logout();
    await expect(api.me()).rejects.toMatchObject({ code: "auth" });
  });

  it("serves the full DataProvider over REST", async () => {
    const { client } = await setup();
    const { data } = await client("alice", "correct horse battery");
    const s = await data.createSubscription(sub);
    expect((await data.listSubscriptions()).map((x) => x.name)).toEqual(["Netflix"]);
    await data.updateSubscription(s.id, { amountCents: 1499 }, { priceValidFrom: "2026-12-01" });
    expect((await data.listPriceHistory(s.id)).length).toBe(2);
    expect(await data.syncPayments("2026-12-20")).toBe(2);
    expect((await data.listPayments()).map((p) => p.amountCents)).toEqual([1499, 1399]);
    expect((await data.generateReminders("2027-01-13")).length).toBe(1);
    expect((await data.updateSettings({ language: "en" })).language).toBe("en");
    const exported = await data.exportData();
    expect(exported.subscriptions).toHaveLength(1);
    await data.deleteSubscription(s.id);
    expect(await data.listSubscriptions()).toEqual([]);
  });

  it("never shows one user's data to another", async () => {
    const { client, app } = await setup();
    const alice = await client("alice", "correct horse battery");
    const bob = await client("bob", "another long password");
    const s = await alice.data.createSubscription(sub);
    expect(await bob.data.listSubscriptions()).toEqual([]);
    await expect(bob.data.getSubscription(s.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(bob.data.updateSubscription(s.id, { amountCents: 1 })).rejects.toMatchObject({ code: "not_found" });
    await expect(bob.data.deleteSubscription(s.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await bob.data.exportData()).subscriptions).toEqual([]);
    // Admin endpoints are admin only.
    await expect(bob.api.request("GET", "/admin/users")).rejects.toMatchObject({ code: "forbidden" });
    expect((await alice.api.request<unknown[]>("GET", "/admin/users")).length).toBe(2);
    expect((await app.request("/api/v1/statistics")).status).toBe(401);
  });

  it("lets an admin reset another user's password and sign them out", async () => {
    const { client, fetchImpl } = await setup();
    const { api: admin } = await client("alice", "correct horse battery");
    const bob = await client("bob", "another long password");
    const bobId = (await admin.request<{ id: string; username: string }[]>("GET", "/admin/users")).find((u) => u.username === "bob")!.id;
    await expect(bob.api.request("PUT", `/admin/users/${bobId}/password`, { password: "new long password" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(admin.request("PUT", `/admin/users/${bobId}/password`, { password: "short" })).rejects.toMatchObject({ code: "validation" });
    await admin.request("PUT", `/admin/users/${bobId}/password`, { password: "new long password" });
    await expect(bob.api.me()).rejects.toMatchObject({ code: "auth" });
    await new ApiClient("http://test", null, fetchImpl).login("bob", "new long password");
  });

  it("creates the first admin in the browser only with the setup code, once", async () => {
    const db = openDatabase(undefined, ":memory:");
    await migrate(db, [...CORE_MIGRATIONS, ...SERVER_MIGRATIONS]);
    const { app } = createApp({ db, version: "test", allowRegistration: false, trustProxy: true, setupCode: "ABCD-EFGH" });
    const fetchImpl: FetchLike = async (url, init) => app.request(url.replace("http://test", ""), init);
    const api = new ApiClient("http://test", null, fetchImpl);
    expect((await api.health()).setupRequired).toBe(true);
    await expect(api.setup("WRONG-CODE", "owner", "long enough password")).rejects.toMatchObject({ code: "auth" });
    await expect(api.setup("abcd efgh", "owner", "short")).rejects.toMatchObject({ code: "validation" });
    const r = await api.setup("abcd efgh", "owner", "long enough password"); // case, spaces and dash don't matter
    expect(r.user).toMatchObject({ username: "owner", isAdmin: true });
    expect((await api.health()).setupRequired).toBe(false);
    await expect(api.setup("ABCD-EFGH", "intruder", "long enough password")).rejects.toMatchObject({ code: "forbidden" });
    api.setToken(r.token);
    expect((await api.me()).username).toBe("owner");
  });

  it("has no setup when accounts exist or no code was issued", async () => {
    const { fetchImpl } = await setup();
    const api = new ApiClient("http://test", null, fetchImpl);
    expect((await api.health()).setupRequired).toBe(false);
    await expect(api.setup("ABCD-EFGH", "x-user", "long enough password")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("validates input", async () => {
    const { client } = await setup();
    const { data, api } = await client("alice", "correct horse battery");
    await expect(data.createSubscription({ ...sub, amountCents: -5 })).rejects.toMatchObject({ code: "validation" });
    await expect(api.request("POST", "/import", { data: { format: "x" }, mode: "replace" })).rejects.toMatchObject({ code: "validation" });
    await expect(api.request("POST", "/notifications/read", { ids: 5 })).rejects.toMatchObject({ code: "validation" });
  });

  it("rate-limits login attempts", async () => {
    const { fetchImpl } = await setup();
    const api = new ApiClient("http://test", null, fetchImpl);
    const codes: string[] = [];
    for (let i = 0; i < 12; i++) codes.push(await api.login("alice", "wrong password!").catch((e: SubzeroError) => e.code) as string);
    expect(codes.slice(0, 10).every((c) => c === "auth")).toBe(true);
    expect(codes.at(-1)).toBe("rate_limited");
  });

  it("keeps registration closed unless enabled; first user becomes admin", async () => {
    const closed = await setup(false);
    await expect(new ApiClient("http://test", null, closed.fetchImpl).register("carol", "a long password 1")).rejects.toMatchObject({ code: "forbidden" });
    const open = await setup(true);
    const r = await new ApiClient("http://test", null, open.fetchImpl).register("carol", "a long password 1");
    expect(r.user.isAdmin).toBe(false); // alice already exists
    await expect(new ApiClient("http://test", null, open.fetchImpl).register("carol", "a long password 1")).rejects.toMatchObject({ code: "conflict" });
  });

  it("changing the password signs out all sessions", async () => {
    const { client, fetchImpl } = await setup();
    const { api } = await client("bob", "another long password");
    await api.changePassword("another long password", "brand new password 2");
    await expect(api.me()).rejects.toMatchObject({ code: "auth" });
    await expect(new ApiClient("http://test", null, fetchImpl).login("bob", "brand new password 2")).resolves.toBeTruthy();
  });

  it("maps connection failures and bad responses to clear errors", async () => {
    const down = new ApiClient("http://test", null, async () => {
      throw new TypeError("fetch failed");
    });
    await expect(down.health()).rejects.toMatchObject({ code: "unavailable" });
    const html = new ApiClient("http://test", null, async () => new Response("<html>", { status: 200 }));
    await expect(html.health()).rejects.toBeInstanceOf(SubzeroError);
    const other = new ApiClient("http://test", null, async () => Response.json({ name: "subzero", apiVersion: 99 }));
    await expect(other.health()).rejects.toMatchObject({ code: "incompatible" });
    const notSubzero = new ApiClient("http://test", null, async () => Response.json({ hello: 1 }));
    await expect(notSubzero.health()).rejects.toMatchObject({ code: "incompatible" });
  });

  it("deletes a user together with all of their data", async () => {
    const db = openDatabase(undefined, ":memory:");
    await migrate(db, [...CORE_MIGRATIONS, ...SERVER_MIGRATIONS]);
    const auth = new Auth(db);
    const u = await auth.createUser("dave", "long enough pw");
    const { SqlStore } = await import("@subzero/core");
    await new SqlStore(db, u.id).createSubscription(sub);
    await auth.deleteUser(u.id);
    expect((await db.all(`SELECT * FROM subscriptions`)).length).toBe(0);
  });
});
