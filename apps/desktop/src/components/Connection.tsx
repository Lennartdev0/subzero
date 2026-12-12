import { AlertTriangle, CheckCircle2, Loader2, PlugZap, ShieldAlert, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ApiClient,
  RemoteDataProvider,
  SubzeroError,
  isInsecureRemote,
  normalizeServerUrl,
  previewImport,
  verifyTransfer,
  type DataProvider,
  type ExportData,
  type ServerHealth,
  type ServerUser,
} from "@subzero/core";
import { statusFromError, useApp, type ConnStatus } from "../lib/app-state";
import { useI18n } from "../lib/i18n";
import { openLocalStore } from "../lib/local";
import { isTauri, setToken } from "../lib/platform";
import { Badge, Button, Dialog, Field, Input, cn } from "./ui";

export interface Connected {
  api: ApiClient;
  user: ServerUser;
  health: ServerHealth;
  token: string;
}

export function StatusPill({ status }: { status: ConnStatus }) {
  const { t } = useI18n();
  const tone = status === "connected" ? "success" : status === "connecting" ? "accent" : status === "disconnected" ? "neutral" : "danger";
  return (
    <Badge tone={tone}>
      {status === "connecting" ? <Loader2 size={11} className="animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {t(`conn.status.${status}`)}
    </Badge>
  );
}

/** Server address + credentials, with "Test connection" and "Connect". */
export function ServerConnectForm({ onConnected, submitLabel, initialUrl, initialUser }: { onConnected: (c: Connected) => Promise<void> | void; submitLabel?: string; initialUrl?: string | null; initialUser?: string | null }) {
  const { t } = useI18n();
  const initial = (() => {
    try {
      // In the browser the page itself is served by the server, so its origin is the address.
      const src = initialUrl ?? (isTauri ? null : window.location.origin);
      if (!src) return { url: "", port: "" };
      const u = new URL(src);
      return { url: `${u.protocol}//${u.hostname}${u.pathname.replace(/\/$/, "")}`, port: u.port };
    } catch {
      return { url: initialUrl ?? "", port: "" };    }
  })();
  const [url, setUrl] = useState(initial.url);
  const [port, setPort] = useState(initial.port);
  const [username, setUsername] = useState(initialUser ?? "");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<ConnStatus>("disconnected");
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const setupMode = !!health?.setupRequired;

  let base: string | null = null;
  try {
    base = url.trim() ? normalizeServerUrl(url, port) : null;
  } catch {
    base = null;
  }
  const insecure = base ? isInsecureRemote(base) : false;

  const test = async () => {
    if (!base) return setMessage(t("form.required"));
    setStatus("connecting");
    setMessage(null);
    try {
      const h = await new ApiClient(base).health();
      setHealth(h);
      setStatus("connected");
      return h;
    } catch (e) {
      setStatus(statusFromError(e));
      setMessage((e as Error).message);
      return null;
    }
  };

  // In the browser the page comes from the server itself: check it right away, so a fresh server shows its setup form.
  useEffect(() => {
    if (!isTauri && base) void test();
  }, []); // run once on open

  const connect = async (register = false) => {
    setBusy(true);
    try {
      const h = await test();
      if (!h || !base) return;
      const api = new ApiClient(base);
      const r = h.setupRequired
        ? await api.setup(code, username.trim(), password)
        : register
          ? await api.register(username.trim(), password)
          : await api.login(username.trim(), password);
      api.setToken(r.token);
      setPassword("");
      await onConnected({ api, user: r.user, health: h, token: r.token });
    } catch (e) {
      const err = e as SubzeroError;
      setStatus(err.code === "auth" ? "auth" : err.code === "forbidden" || err.code === "conflict" || err.code === "validation" ? "connected" : statusFromError(e));
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void connect();
      }}
    >
      <div className="grid grid-cols-[1fr_96px] gap-2">
        <Field label={t("conn.url")} hint={t("onb.example")}>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.178.50" autoComplete="url" spellCheck={false} />
        </Field>
        <Field label={t("conn.port")}>
          <Input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))} placeholder="3000" inputMode="numeric" />
        </Field>
      </div>
      {setupMode && (
        <div className="space-y-3 rounded-lg border border-accent/30 bg-accent-soft p-3">
          <div className="text-sm">
            <div className="font-medium">{t("setup.title")}</div>
            <div className="mt-1 text-xs text-muted">{t("setup.hint")}</div>
            <code className="mt-2 block rounded-md bg-surface-2 px-2 py-1.5 text-xs text-muted">docker compose logs subzero</code>
          </div>
          <Field label={t("setup.code")}>
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX" maxLength={12} autoComplete="one-time-code" spellCheck={false} className="font-mono tracking-widest" />
          </Field>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={setupMode ? t("setup.username") : t("conn.username")}>
          <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" spellCheck={false} />
        </Field>
        <Field label={setupMode ? t("set.newPassword") : t("conn.password")}>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={setupMode ? "new-password" : "current-password"} />
        </Field>
      </div>

      {base && insecure && (
        <div className="flex gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
          <ShieldAlert size={16} className="shrink-0" /> {t("conn.insecure")}
        </div>
      )}
      {base && !insecure && base.startsWith("http://") && (
        <div className="flex gap-2 rounded-lg border border-border bg-surface-2 p-2.5 text-xs text-subtle">
          <AlertTriangle size={14} className="shrink-0" /> {t("conn.lan")}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <StatusPill status={status} />
        {health && status === "connected" && <span className="text-subtle">{t("conn.serverVersion", { v: health.version, db: health.database })}</span>}
        {message && <span className="text-danger">{message}</span>}
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="button" variant="outline" onClick={() => void test()} disabled={!base || status === "connecting"}>
          <PlugZap size={15} /> {t("conn.test")}
        </Button>
        <Button type="submit" variant="primary" disabled={!base || !username || !password || busy || (setupMode && (code.replace(/[^A-Z0-9]/g, "").length < 8 || password.length < 10))}>
          {busy && <Loader2 size={15} className="animate-spin" />} {setupMode ? t("setup.submit") : (submitLabel ?? t("conn.connect"))}
        </Button>
        {health?.registrationOpen && !setupMode && (
          <Button type="button" variant="ghost" onClick={() => void connect(true)} disabled={!username || password.length < 10 || busy}>
            {t("conn.register")}
          </Button>
        )}
      </div>
    </form>
  );
}

/**
 * Explicit, previewed data transfer between modes. Data is only ever merged into the target,
 * never deleted from either side.
 */
export function TransferDialog({
  open,
  direction,
  source,
  target,
  onDone,
  onCancel,
}: {
  open: boolean;
  direction: "toServer" | "toLocal";
  source: ExportData | null;
  target: DataProvider | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<ReturnType<typeof previewImport> | null>(null);

  useEffect(() => {
    setPreview(null);
    if (open && source && target) void target.listSubscriptions().then((existing) => setPreview(previewImport(existing, source)));
  }, [open, source, target]);

  const transfer = async () => {
    if (!source || !target) return;
    setBusy(true);
    try {
      await target.importData(source, "merge");
      const problems = verifyTransfer(source, await target.exportData());
      if (problems.length) toast.warning(t("conn.transferProblems", { problems: problems.slice(0, 3).join(", ") }));
      else toast.success(t("conn.transferDone", { n: source.subscriptions.length }));
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()} title={t("conn.switchTitle")}>
      <p className="text-sm text-muted">{direction === "toServer" ? t("conn.toServerBody", { n: source?.subscriptions.length ?? 0 }) : t("conn.toLocalBody", { n: source?.subscriptions.length ?? 0 })}</p>
      {preview && (
        <div className="mt-4 rounded-xl border border-border bg-surface-2 p-3 text-sm">
          <div>{t("import.summary", { subs: preview.subscriptions, payments: preview.payments, prices: preview.priceHistory })}</div>
          {preview.duplicates > 0 && <div className="mt-1 text-xs text-warning">{t("import.duplicates", { n: preview.duplicates })}</div>}
          {preview.newSubscriptions.length > 0 && <div className="mt-2 text-xs text-subtle">{preview.newSubscriptions.slice(0, 12).join(" · ")}</div>}
        </div>
      )}
      <p className="mt-3 text-xs text-subtle">{t("conn.dataStays")}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button variant="outline" onClick={onDone} disabled={busy}>
          {t("conn.skipTransfer")}
        </Button>
        <Button variant="primary" onClick={transfer} disabled={busy || !preview}>
          {busy && <Loader2 size={15} className="animate-spin" />} {t("conn.transfer")}
        </Button>
      </div>
    </Dialog>
  );
}

/** Settings → Connection: shows the active mode and switches between them safely. */
export function ConnectionManager() {
  const { t } = useI18n();
  const app = useApp();
  const [pending, setPending] = useState<null | { direction: "toServer" | "toLocal"; source: ExportData; target: DataProvider; finish: () => Promise<void> }>(null);
  const [showServerForm, setShowServerForm] = useState(false);
  const isServer = app.config.mode === "server";

  const switchToServer = async (c: Connected) => {
    const finish = () => app.useServer(c.api, c.user, c.health, c.token);
    const local = await app.provider!.exportData();
    if (!local.subscriptions.length) return finish();
    setPending({ direction: "toServer", source: local, target: new RemoteDataProvider(c.api), finish });
  };

  const switchToLocal = async () => {
    const finish = async () => {
      // Disconnect: end the server session and forget the token.
      if (app.provider instanceof RemoteDataProvider) await app.provider.api.logout().catch(() => undefined);
      await setToken(null);
      await app.useLocal();
    };
    try {
      const remote = await app.provider!.exportData();
      if (!remote.subscriptions.length) return finish();
      setPending({ direction: "toLocal", source: remote, target: await openLocalStore(), finish });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        {(["local", "server"] as const).map((m) => {
          const active = app.config.mode === m;
          return (
            <div key={m} className={cn("rounded-2xl border p-4", active ? "border-accent/40 bg-accent-soft shadow-[var(--glow)]" : "border-border bg-surface-2/40")}>
              <div className="flex items-center justify-between">
                <span className="font-medium">{m === "local" ? t("conn.local") : t("conn.server")}</span>
                {active ? (
                  <Badge tone="accent">
                    <CheckCircle2 size={11} /> {t("conn.active")}
                  </Badge>
                ) : (
                  <XCircle size={14} className="text-subtle" />
                )}
              </div>
              <p className="mt-2 text-sm text-muted">{m === "local" ? t("conn.localDesc") : t("conn.serverDesc")}</p>
              <p className="mt-2 text-xs text-subtle">{m === "local" ? t("conn.localPoints") : t("conn.serverPoints")}</p>
            </div>
          );
        })}
      </div>

      {isServer && (
        <div className="space-y-3 rounded-2xl border border-border p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <StatusPill status={app.status} />
            <span className="text-muted">{app.config.serverUrl}</span>
            {app.health && <span className="text-xs text-subtle">{t("conn.serverVersion", { v: app.health.version, db: app.health.database })}</span>}
          </div>
          {app.user && <p className="text-sm text-subtle">{t("conn.signedInAs", { user: app.user.username })}</p>}
          {app.config.serverUrl && isInsecureRemote(app.config.serverUrl) && (
            <div className="flex gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
              <ShieldAlert size={16} className="shrink-0" /> {t("conn.insecure")}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void app.retry()}>
              <PlugZap size={15} /> {t("conn.test")}
            </Button>
            {isTauri ? (
              <Button variant="outline" onClick={() => void switchToLocal()}>
                {t("conn.switchLocal")}
              </Button>
            ) : (
              <span className="self-center text-xs text-subtle">{t("conn.localOnlyDesktop")}</span>
            )}
            <Button variant="danger" onClick={() => void app.signOut()}>
              {t("conn.disconnect")}
            </Button>
          </div>
        </div>
      )}

      {!isServer && (
        <div className="rounded-2xl border border-border p-4">
          {showServerForm ? (
            <ServerConnectForm onConnected={switchToServer} submitLabel={t("conn.switchServer")} initialUrl={app.config.serverUrl} initialUser={app.config.username} />
          ) : (
            <Button variant="outline" onClick={() => setShowServerForm(true)}>
              {t("conn.switchServer")}
            </Button>
          )}
        </div>
      )}

      <TransferDialog
        open={!!pending}
        direction={pending?.direction ?? "toServer"}
        source={pending?.source ?? null}
        target={pending?.target ?? null}
        onCancel={() => setPending(null)}
        onDone={async () => {
          const p = pending;
          setPending(null);
          await p?.finish();
        }}
      />
    </div>
  );
}
