import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ApiClient,
  DEFAULT_SETTINGS,
  RemoteDataProvider,
  SubzeroError,
  todayISO,
  type Activity,
  type AppNotification,
  type DataProvider,
  type Payment,
  type PriceChange,
  type ServerHealth,
  type ServerUser,
  type Settings,
  type Subscription,
} from "@subzero/core";
import { openLocalStore } from "./local";
import { getToken, isTauri, notify, setToken } from "./platform";

export type Mode = "local" | "server";
export type ConnStatus = "connected" | "disconnected" | "connecting" | "auth" | "unavailable" | "incompatible";

export interface ConnectionConfig {
  mode: Mode | null;
  serverUrl: string | null;
  username: string | null;
}

const CONFIG_KEY = "subzero.connection";
export function loadConfig(): ConnectionConfig {
  try {
    return { mode: null, serverUrl: null, username: null, ...JSON.parse(localStorage.getItem(CONFIG_KEY) ?? "{}") };
  } catch {
    return { mode: null, serverUrl: null, username: null };
  }
}
function saveConfig(c: ConnectionConfig) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
}

export function statusFromError(e: unknown): ConnStatus {
  if (e instanceof SubzeroError) {
    if (e.code === "auth") return "auth";
    if (e.code === "incompatible") return "incompatible";
  }
  return "unavailable";
}

interface Data {
  subscriptions: Subscription[];
  payments: Payment[];
  priceHistory: PriceChange[];
  notifications: AppNotification[];
  activity: Activity[];
  settings: Settings;
}

const EMPTY: Data = { subscriptions: [], payments: [], priceHistory: [], notifications: [], activity: [], settings: DEFAULT_SETTINGS };

interface AppState extends Data {
  phase: "boot" | "onboarding" | "ready" | "offline";
  loading: boolean;
  config: ConnectionConfig;
  provider: DataProvider | null;
  status: ConnStatus;
  health: ServerHealth | null;
  user: ServerUser | null;
  error: string | null;
  today: string;
  refresh(): Promise<void>;
  /** Runs a data change, refreshes, and reports errors as a toast. Returns the result or undefined on error. */
  mutate<R>(fn: (p: DataProvider) => Promise<R>, success?: string): Promise<R | undefined>;
  useLocal(): Promise<void>;
  useServer(api: ApiClient, user: ServerUser, health: ServerHealth, token: string): Promise<void>;
  signOut(): Promise<void>;
  retry(): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
}

const Ctx = createContext<AppState | null>(null);
export const useApp = () => useContext(Ctx)!;

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ConnectionConfig>(loadConfig);
  const [phase, setPhase] = useState<AppState["phase"]>("boot");
  const [provider, setProvider] = useState<DataProvider | null>(null);
  const [status, setStatus] = useState<ConnStatus>("disconnected");
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [user, setUser] = useState<ServerUser | null>(null);
  const [data, setData] = useState<Data>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState(() => todayISO());
  const providerRef = useRef<DataProvider | null>(null);

  const load = useCallback(async (p: DataProvider) => {
    const [subscriptions, payments, priceHistory, notifications, activity, settings] = await Promise.all([
      p.listSubscriptions(),
      p.listPayments(),
      p.listPriceHistory(),
      p.listNotifications(),
      p.listActivity(15),
      p.getSettings(),
    ]);
    setData({ subscriptions, payments, priceHistory, notifications, activity, settings });
  }, []);

  const refresh = useCallback(async () => {
    const p = providerRef.current;
    if (!p) return;
    try {
      await load(p);
      if (p.mode === "server") setStatus("connected");
    } catch (e) {
      if (p.mode === "server") {
        setStatus(statusFromError(e));
        if (statusFromError(e) !== "connected") setPhase("offline");
      }
      setError((e as Error).message);
    }
  }, [load]);

  /** Books due payments and fires reminders once (dedupe is enforced by the database). */
  const runScheduler = useCallback(async () => {
    const p = providerRef.current;
    if (!p) return;
    const t = todayISO();
    setToday(t);
    try {
      await p.syncPayments(t);
      const fresh = await p.generateReminders(t);
      const s = await p.getSettings();
      if (s.notificationsEnabled) {
        for (const n of fresh) {
          if (s.desktopNotifications) await notify(n.title, n.body).catch(() => undefined);
          if (s.inAppNotifications) toast(n.title, { description: n.body });
        }
      }
      await load(p);
    } catch (e) {
      if (p.mode === "server") setStatus(statusFromError(e));
    }
  }, [load]);

  const activate = useCallback(
    async (p: DataProvider) => {
      providerRef.current = p;
      setProvider(p);
      setLoading(true);
      await load(p);
      setPhase("ready");
      setLoading(false);
      void runScheduler();
    },
    [load, runScheduler],
  );

  const connectSaved = useCallback(async (c: ConnectionConfig) => {
    setError(null);
    if (c.mode === "local") {
      if (!isTauri) return setPhase("onboarding");
      return activate(await openLocalStore());
    }
    if (c.mode === "server" && c.serverUrl) {
      setStatus("connecting");
      const token = await getToken();
      const api = new ApiClient(c.serverUrl, token);
      try {
        const h = await api.health();
        setHealth(h);
        if (!token) throw new SubzeroError("auth", "Not signed in");
        setUser(await api.me());
        setStatus("connected");
        return activate(new RemoteDataProvider(api));
      } catch (e) {
        setStatus(statusFromError(e));
        setError((e as Error).message);
        setLoading(false);
        return setPhase("offline");
      }
    }
    setLoading(false);
    setPhase("onboarding");
  }, [activate]);

  useEffect(() => {
    connectSaved(loadConfig()).catch((e) => {
      setError(String(e?.message ?? e));
      setLoading(false);
      setPhase("offline");
    });
  }, [connectSaved]);

  // Background scheduler: every 30 minutes and when the window regains focus.
  useEffect(() => {
    if (phase !== "ready") return;
    const id = setInterval(runScheduler, 30 * 60 * 1000);
    const onFocus = () => void runScheduler();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [phase, runScheduler]);

  const state = useMemo<AppState>(
    () => ({
      ...data,
      phase,
      loading,
      config,
      provider,
      status,
      health,
      user,
      error,
      today,
      refresh,
      async mutate(fn, success) {
        const p = providerRef.current;
        if (!p) return undefined;
        try {
          const r = await fn(p);
          if (success) toast.success(success);
          // New or changed schedules may have charges that already fell due.
          await p.syncPayments(todayISO()).catch(() => undefined);
          await load(p);
          return r;
        } catch (e) {
          const err = e as SubzeroError;
          toast.error(err.message || "Error", { description: err.code === "validation" ? JSON.stringify(err.details)?.slice(0, 200) : undefined });
          if (p.mode === "server" && err.code !== "validation" && err.code !== "not_found") setStatus(statusFromError(e));
          return undefined;
        }
      },
      async useLocal() {
        const c = { ...config, mode: "local" as const };
        saveConfig(c);
        setConfig(c);
        setStatus("disconnected");
        setUser(null);
        setHealth(null);
        await activate(await openLocalStore());
      },
      async useServer(api, u, h, token) {
        await setToken(token);
        const c = { mode: "server" as const, serverUrl: api.baseUrl, username: u.username };
        saveConfig(c);
        setConfig(c);
        setUser(u);
        setHealth(h);
        setStatus("connected");
        await activate(new RemoteDataProvider(api));
      },
      async signOut() {
        const p = providerRef.current;
        if (p instanceof RemoteDataProvider) await p.api.logout().catch(() => undefined);
        await setToken(null);
        setUser(null);
        setStatus("auth");
        setPhase("offline");
      },
      async retry() {
        setPhase("boot");
        await connectSaved(loadConfig());
      },
      async updateSettings(patch) {
        const p = providerRef.current;
        if (!p) return;
        try {
          const s = await p.updateSettings(patch);
          setData((d) => ({ ...d, settings: s }));
        } catch (e) {
          toast.error((e as Error).message);
        }
      },
    }),
    [data, phase, loading, config, provider, status, health, user, error, today, refresh, load, activate, connectSaved],
  );

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}
