import type { ISODate } from "./dates";
import type { DataProvider, ExportData, ImportMode, ImportResult } from "./provider";
import { SubzeroError, type Activity, type AppNotification, type Payment, type PriceChange, type Settings, type Subscription, type SubscriptionInput, type SubscriptionPatch } from "./types";

export const API_VERSION = 1;

export interface ServerHealth {
  name: "subzero";
  version: string;
  apiVersion: number;
  registrationOpen: boolean;
  database: "postgres" | "sqlite";
  /** No account exists yet: the first admin is created with the setup code from the server log. */
  setupRequired?: boolean;
}

export interface ServerUser {
  id: string;
  username: string;
  displayName: string | null;
  isAdmin: boolean;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** "192.168.178.50", "nas.local:3000", "https://subzero.example.com" -> canonical base URL. */
export function normalizeServerUrl(input: string, port?: string | number): string {
  let s = input.trim().replace(/\/+$/, "");
  if (!s) throw new SubzeroError("validation", "Server URL is empty");
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  const u = new URL(s);
  if (port !== undefined && String(port).trim() !== "") {
    const p = Number(port);
    if (!Number.isInteger(p) || p < 1 || p > 65535) throw new SubzeroError("validation", "Invalid port");
    u.port = String(p);
  }
  return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
}

/** True for http:// to anything that is not loopback or a private LAN address. */
export function isInsecureRemote(baseUrl: string): boolean {
  const u = new URL(baseUrl);
  if (u.protocol === "https:") return false;
  const h = u.hostname.replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "::1" || h.endsWith(".local") || h.endsWith(".lan") || h.endsWith(".home.arpa")) return false;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127)) return false;
  }
  if (/^f[cd]/i.test(h) || /^fe80/i.test(h)) return false;
  return true;
}

export class ApiClient {
  constructor(
    readonly baseUrl: string,
    private token: string | null = null,
    private fetchImpl: FetchLike = (i, init) => fetch(i, init),
    private timeoutMs = 10_000,
  ) {}

  setToken(token: string | null) {
    this.token = token;
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/api/v1${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
          ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new SubzeroError("unavailable", `Server unavailable: ${(e as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 204) return undefined as T;
    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      throw new SubzeroError(res.ok ? "internal" : "unavailable", `Unexpected response from server (HTTP ${res.status})`);
    }
    if (!res.ok) {
      const err = (payload as { error?: { code?: string; message?: string; details?: unknown } })?.error;
      const code = (err?.code as SubzeroError["code"]) ?? (res.status === 401 ? "auth" : res.status === 404 ? "not_found" : "internal");
      throw new SubzeroError(code, err?.message ?? `HTTP ${res.status}`, err?.details);
    }
    return payload as T;
  }

  async health(): Promise<ServerHealth> {
    const h = await this.request<ServerHealth>("GET", "/health");
    if (h?.name !== "subzero") throw new SubzeroError("incompatible", "This is not a SUBZERO server");
    if (h.apiVersion !== API_VERSION) throw new SubzeroError("incompatible", `Server API v${h.apiVersion} is not supported (expected v${API_VERSION})`);
    return h;
  }

  login(username: string, password: string) {
    return this.request<{ token: string; user: ServerUser; expiresAt: string }>("POST", "/auth/login", { username, password });
  }
  setup(code: string, username: string, password: string) {
    return this.request<{ token: string; user: ServerUser; expiresAt: string }>("POST", "/setup", { code, username, password });
  }
  register(username: string, password: string) {
    return this.request<{ token: string; user: ServerUser; expiresAt: string }>("POST", "/auth/register", { username, password });
  }
  logout() {
    return this.request<void>("POST", "/auth/logout");
  }
  me() {
    return this.request<ServerUser>("GET", "/auth/me");
  }
  changePassword(currentPassword: string, newPassword: string) {
    return this.request<void>("POST", "/auth/password", { currentPassword, newPassword });
  }
}

/** DataProvider backed by a SUBZERO server. */
export class RemoteDataProvider implements DataProvider {
  readonly mode = "server" as const;
  constructor(readonly api: ApiClient) {}

  listSubscriptions() {
    return this.api.request<Subscription[]>("GET", "/subscriptions");
  }
  getSubscription(id: string) {
    return this.api.request<Subscription>("GET", `/subscriptions/${encodeURIComponent(id)}`);
  }
  createSubscription(input: SubscriptionInput) {
    return this.api.request<Subscription>("POST", "/subscriptions", input);
  }
  updateSubscription(id: string, patch: SubscriptionPatch, opts: { priceValidFrom?: ISODate } = {}) {
    return this.api.request<Subscription>("PUT", `/subscriptions/${encodeURIComponent(id)}`, { ...patch, ...(opts.priceValidFrom ? { priceValidFrom: opts.priceValidFrom } : {}) });
  }
  deleteSubscription(id: string) {
    return this.api.request<void>("DELETE", `/subscriptions/${encodeURIComponent(id)}`);
  }
  listPayments(subscriptionId?: string) {
    return this.api.request<Payment[]>("GET", `/payments${subscriptionId ? `?subscriptionId=${encodeURIComponent(subscriptionId)}` : ""}`);
  }
  deletePayment(id: string) {
    return this.api.request<void>("DELETE", `/payments/${encodeURIComponent(id)}`);
  }
  listPriceHistory(subscriptionId?: string) {
    return this.api.request<PriceChange[]>("GET", `/price-history${subscriptionId ? `?subscriptionId=${encodeURIComponent(subscriptionId)}` : ""}`);
  }
  listNotifications() {
    return this.api.request<AppNotification[]>("GET", "/notifications");
  }
  markNotificationsRead(ids: string[] | "all") {
    return this.api.request<void>("POST", "/notifications/read", { ids });
  }
  generateReminders(today: ISODate) {
    return this.api.request<AppNotification[]>("POST", "/notifications/generate", { today });
  }
  listActivity(limit = 20) {
    return this.api.request<Activity[]>("GET", `/activity?limit=${limit}`);
  }
  getSettings() {
    return this.api.request<Settings>("GET", "/settings");
  }
  updateSettings(patch: Partial<Settings>) {
    return this.api.request<Settings>("PUT", "/settings", patch);
  }
  async syncPayments(today: ISODate) {
    return (await this.api.request<{ booked: number }>("POST", "/payments/sync", { today })).booked;
  }
  exportData() {
    return this.api.request<ExportData>("GET", "/export");
  }
  importData(data: ExportData, mode: ImportMode) {
    return this.api.request<ImportResult>("POST", "/import", { data, mode });
  }
  deleteAllData() {
    return this.api.request<void>("DELETE", "/data");
  }
}
