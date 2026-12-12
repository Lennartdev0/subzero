import { Bell, Database, Download, FileUp, Globe, HardDriveDownload, KeyRound, LogOut, Plug, RotateCcw, Shield, Trash2, Upload, User } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { exportDataSchema, LANGUAGES, previewImport, todayISO, type ExportData, type ImportMode } from "@subzero/core";
import { RemoteDataProvider } from "@subzero/core";
import { ConnectionManager } from "../components/Connection";
import { Button, Card, ConfirmDialog, Dialog, Field, Input, Select, Switch, cn } from "../components/ui";
import { ACCENT_PRESETS } from "../lib/accent";
import { useApp } from "../lib/app-state";
import { useI18n, type MessageKey } from "../lib/i18n";
import { backupLocalDb, localDbPath, readDbBackup } from "../lib/local";
import { autostart, isTauri, notify, pickFile, saveTextFile } from "../lib/platform";
import { navigate } from "../lib/router";

const TABS: { id: string; key: MessageKey; icon: typeof Globe }[] = [
  { id: "general", key: "set.general", icon: Globe },
  { id: "connection", key: "set.connection", icon: Plug },
  { id: "notifications", key: "set.notifications", icon: Bell },
  { id: "privacy", key: "set.privacy", icon: Shield },
  { id: "account", key: "set.account", icon: User },
];

export function Settings({ tab = "general" }: { tab?: string }) {
  const { t } = useI18n();
  const active = TABS.some((x) => x.id === tab) ? tab : "general";
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">{t("set.title")}</h2>
      <div className="flex flex-col gap-4 lg:flex-row">
        <nav className="flex gap-1 overflow-x-auto lg:w-52 lg:shrink-0 lg:flex-col">
          {TABS.map(({ id, key, icon: Icon }) => (
            <button
              key={id}
              onClick={() => navigate({ page: "settings", tab: id })}
              className={cn("flex shrink-0 cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors", active === id ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg")}
            >
              <Icon size={16} className={active === id ? "text-accent" : ""} /> {t(key)}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 space-y-4">
          {active === "general" && <General />}
          {active === "connection" && (
            <Card className="p-5">
              <ConnectionManager />
            </Card>
          )}
          {active === "notifications" && <Notifications />}
          {active === "privacy" && <Privacy />}
          {active === "account" && <Account />}
        </div>
      </div>
    </div>
  );
}

function Row({ title, hint, children }: { title: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 last:border-0">
      <div className="min-w-0 flex-1">
        <div className="text-sm">{title}</div>
        {hint && <div className="mt-0.5 text-xs text-subtle">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

function General() {
  const { t } = useI18n();
  const { settings, updateSettings } = useApp();
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    void autostart().then(setAuto).catch(() => undefined);
  }, []);
  return (
    <Card>
      <Row title={t("set.language")}>
        <Select value={settings.language} onChange={(e) => void updateSettings({ language: e.target.value as "de" })} className="w-40">
          {LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l === "de" ? "Deutsch" : "English"}
            </option>
          ))}
        </Select>
      </Row>
      <Row title={t("set.currency")} hint={t("set.currencyHint")}>
        <Select value={settings.currency} onChange={(e) => void updateSettings({ currency: e.target.value })} className="w-40">
          {["EUR", "USD", "GBP", "CHF", "PLN", "SEK", "DKK", "NOK", "CZK"].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </Row>
      <Row title={t("set.region")}>
        <Select value={settings.region} onChange={(e) => void updateSettings({ region: e.target.value })} className="w-40">
          {["DE", "AT", "CH", "NL", "BE", "LU", "FR", "IT", "ES", "PL", "GB", "US"].map((r) => (
            <option key={r} value={r}>
              {new Intl.DisplayNames([settings.language], { type: "region" }).of(r)}
            </option>
          ))}
        </Select>
      </Row>
      <Row title={t("set.theme")}>
        <Select value={settings.theme} onChange={(e) => void updateSettings({ theme: e.target.value as "dark" })} className="w-40">
          <option value="dark">{t("set.themeDark")}</option>
          <option value="light">{t("set.themeLight")}</option>
          <option value="system">{t("set.themeSystem")}</option>
        </Select>
      </Row>
      <Row title={t("set.accent")} hint={t("set.accentHint")}>
        <AccentPicker value={settings.accentColor ?? null} onChange={(c) => void updateSettings({ accentColor: c })} />
      </Row>
      {isTauri && (
        <Row title={t("set.autostart")} hint={t("set.autostartHint")}>
          <Switch label={t("set.autostart")} checked={auto} onChange={async (v) => setAuto(await autostart(v))} />
        </Row>
      )}
    </Card>
  );
}

/** Preset swatches, the system colour picker (spectrum + sliders + RGB/hex) and a hex field. */
function AccentPicker({ value, onChange }: { value: string | null; onChange: (c: string | null) => void }) {
  const { t } = useI18n();
  const current = value ?? ACCENT_PRESETS[0];
  const [hex, setHex] = useState(current);
  useEffect(() => setHex(current), [current]);
  const commit = (v: string) => {
    setHex(v);
    if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v.toLowerCase() === ACCENT_PRESETS[0] ? null : v.toLowerCase());
  };
  return (
    <div className="flex flex-wrap items-center justify-end gap-2.5">
      {ACCENT_PRESETS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c}
          aria-pressed={current.toLowerCase() === c}
          onClick={() => commit(c)}
          style={{ background: c }}
          className={cn("h-6 w-6 cursor-pointer rounded-full border border-border-strong", current.toLowerCase() === c && "ring-2 ring-fg ring-offset-2 ring-offset-surface")}
        />
      ))}
      <input type="color" aria-label={t("set.accentCustom")} title={t("set.accentCustom")} value={current} onChange={(e) => commit(e.target.value)} className="h-8 w-9 cursor-pointer rounded-md border border-border-strong bg-transparent p-0.5" />
      <Input value={hex} onChange={(e) => commit(e.target.value.startsWith("#") ? e.target.value : "#" + e.target.value)} maxLength={7} spellCheck={false} aria-label="Hex" className="w-24 font-mono text-xs" />
      {value && (
        <Button variant="ghost" size="icon" aria-label={t("set.accentReset")} title={t("set.accentReset")} onClick={() => onChange(null)}>
          <RotateCcw size={15} />
        </Button>
      )}
    </div>
  );
}

function Notifications() {
  const { t } = useI18n();
  const { settings, updateSettings, config } = useApp();
  const [days, setDays] = useState(settings.defaultRemindDays.join(", "));
  const [email, setEmail] = useState(settings.email ?? "");
  const off = !settings.notificationsEnabled;
  return (
    <Card>
      <Row title={t("set.notifEnabled")}>
        <Switch label={t("set.notifEnabled")} checked={settings.notificationsEnabled} onChange={(v) => void updateSettings({ notificationsEnabled: v })} />
      </Row>
      <Row title={t("set.notifInApp")}>
        <Switch label={t("set.notifInApp")} disabled={off} checked={settings.inAppNotifications} onChange={(v) => void updateSettings({ inAppNotifications: v })} />
      </Row>
      <Row title={t("set.notifDesktop")} hint={t("set.notifDesktopHint")}>
        <Switch label={t("set.notifDesktop")} disabled={off} checked={settings.desktopNotifications} onChange={(v) => void updateSettings({ desktopNotifications: v })} />
      </Row>
      <Row title={t("set.defaultDays")} hint={t("set.defaultDaysHint")}>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = days.split(/[,;\s]+/).filter(Boolean).map(Number);
            if (parsed.some((n) => !Number.isInteger(n) || n < 0 || n > 365)) return toast.error(t("form.remindCustomHint"));
            void updateSettings({ defaultRemindDays: [...new Set(parsed)].sort((a, b) => b - a) }).then(() => toast.success(t("common.saved")));
          }}
        >
          <Select value={["1", "3", "7", "14", ""].includes(days) ? days : "custom"} onChange={(e) => e.target.value !== "custom" && setDays(e.target.value)} className="w-28" aria-label={t("set.defaultDays")}>
            {["1", "3", "7", "14"].map((d) => (
              <option key={d} value={d}>
                {d} d
              </option>
            ))}
            <option value="">{t("common.none")}</option>
            <option value="custom">{t("interval.custom")}</option>
          </Select>
          <Input value={days} onChange={(e) => setDays(e.target.value)} className="w-28" placeholder="7, 3, 1" />
          <Button type="submit" variant="outline">
            {t("common.save")}
          </Button>
        </form>
      </Row>
      <Row title={t("set.notifEmail")} hint={t("set.notifEmailHint")}>
        <Switch label={t("set.notifEmail")} disabled={off || config.mode !== "server"} checked={settings.emailNotifications} onChange={(v) => void updateSettings({ emailNotifications: v })} />
      </Row>
      {config.mode === "server" && settings.emailNotifications && (
        <Row title={t("set.email")}>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void updateSettings({ email: email.trim() || null }).then(() => toast.success(t("common.saved")));
            }}
          >
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-60" />
            <Button type="submit" variant="outline">
              {t("common.save")}
            </Button>
          </form>
        </Row>
      )}
      <Row title={t("set.testNotification")}>
        <Button variant="outline" onClick={() => void notify("SUBZERO", t("set.testNotificationBody")).then(() => toast(t("set.testNotificationBody")))}>
          <Bell size={15} /> {t("set.testNotification")}
        </Button>
      </Row>
    </Card>
  );
}

function Privacy() {
  const { t } = useI18n();
  const app = useApp();
  const [importing, setImporting] = useState<ExportData | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteWord, setDeleteWord] = useState("");
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    if (isTauri && app.config.mode === "local") void localDbPath().then(setPath);
  }, [app.config.mode]);

  const exportJson = async () => {
    const data = await app.provider!.exportData();
    const r = await saveTextFile(`subzero-export-${todayISO()}.json`, JSON.stringify(data, null, 2));
    if (r) toast.success(t("set.exported"));
  };

  const openImport = async (exts: string[]) => {
    try {
      const f = await pickFile(exts);
      if (!f) return;
      const raw = f.text != null ? JSON.parse(f.text) : f.path ? await readDbBackup(f.path) : null;
      const parsed = exportDataSchema.safeParse(raw);
      if (!parsed.success) return toast.error(t("import.invalid"));
      setImporting(parsed.data);
    } catch {
      toast.error(t("import.invalid"));
    }
  };

  const backup = async () => {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const dest = await save({ defaultPath: `subzero-backup-${todayISO()}.db`, filters: [{ name: "SQLite", extensions: ["db"] }] });
    if (!dest) return;
    try {
      await backupLocalDb(dest);
      toast.success(t("set.backupDone"), { description: dest });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <>
      <Card>
        <Row title={t("set.export")} hint={t("set.exportHint")}>
          <Button variant="outline" onClick={exportJson}>
            <Download size={15} /> {t("set.export")}
          </Button>
        </Row>
        <Row title={t("set.import")} hint={t("set.importHint")}>
          <Button variant="outline" onClick={() => openImport(["json"])}>
            <Upload size={15} /> {t("set.import")}
          </Button>
        </Row>
        {isTauri && app.config.mode === "local" && (
          <>
            <Row title={t("set.backup")} hint={t("set.backupHint")}>
              <Button variant="outline" onClick={backup}>
                <HardDriveDownload size={15} /> {t("set.backup")}
              </Button>
            </Row>
            <Row title={t("set.restore")} hint={t("set.restoreHint")}>
              <Button variant="outline" onClick={() => openImport(["db", "json"])}>
                <RotateCcw size={15} /> {t("set.restore")}
              </Button>
            </Row>
            <Row title={t("set.dbLocation")} hint={<code className="text-[11px] break-all">{path}</code>}>
              <Database size={16} className="text-subtle" />
            </Row>
          </>
        )}
        <Row title={t("set.telemetry")} hint={t("set.telemetryBody")}>
          <Shield size={16} className="text-success" />
        </Row>
      </Card>

      <Card className="border-danger/20">
        <Row title={<span className="text-danger">{t("set.deleteAll")}</span>} hint={t("set.deleteAllHint")}>
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={15} /> {t("set.deleteAll")}
          </Button>
        </Row>
      </Card>

      <ImportDialog data={importing} onClose={() => setImporting(null)} />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(o) => {
          setConfirmDelete(o);
          setDeleteWord("");
        }}
        title={t("set.deleteAll")}
        danger
        body={
          <div className="space-y-3">
            <p>{t("set.deleteAllHint")}</p>
            <Field label={t("set.deleteAllConfirm")}>
              <Input value={deleteWord} onChange={(e) => setDeleteWord(e.target.value)} />
            </Field>
          </div>
        }
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        onConfirm={async () => {
          if (deleteWord.trim() !== t("set.deleteAllWord")) return;
          await app.mutate((p) => p.deleteAllData(), t("set.deleted"));
        }}
      />
    </>
  );
}

function ImportDialog({ data, onClose }: { data: ExportData | null; onClose: () => void }) {
  const { t } = useI18n();
  const app = useApp();
  const [mode, setMode] = useState<ImportMode>("merge");
  const [busy, setBusy] = useState(false);
  const preview = data ? previewImport(app.subscriptions, data) : null;

  const run = async () => {
    if (!data) return;
    setBusy(true);
    // Replacing local data: snapshot the database first so nothing is ever lost.
    if (mode === "replace" && isTauri && app.config.mode === "local") {
      const path = await localDbPath();
      await backupLocalDb(path.replace(/subzero\.db$/i, `subzero-before-import-${todayISO()}-${Date.now()}.db`));
    }
    const r = await app.mutate((p) => p.importData(data, mode));
    setBusy(false);
    if (r) {
      toast.success(t("import.done", { n: r.subscriptions, skipped: r.skipped }));
      onClose();
    }
  };

  return (
    <Dialog open={!!data} onOpenChange={(o) => !o && onClose()} title={t("import.title")}>
      {preview && (
        <div className="space-y-4 text-sm">
          <div className="rounded-xl border border-border bg-surface-2 p-3">
            <div>{t("import.summary", { subs: preview.subscriptions, payments: preview.payments, prices: preview.priceHistory })}</div>
            {preview.duplicates > 0 && mode === "merge" && <div className="mt-1 text-xs text-warning">{t("import.duplicates", { n: preview.duplicates })}</div>}
            {preview.newSubscriptions.length > 0 && <div className="mt-2 text-xs text-subtle">{preview.newSubscriptions.slice(0, 15).join(" · ")}</div>}
          </div>
          <div className="space-y-2">
            <div className="text-xs font-medium text-muted">{t("import.mode")}</div>
            {(["merge", "replace"] as const).map((m) => (
              <label key={m} className={cn("flex cursor-pointer gap-3 rounded-xl border p-3", mode === m ? (m === "replace" ? "border-danger/40 bg-danger/5" : "border-accent/40 bg-accent-soft") : "border-border")}>
                <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} className="mt-0.5 accent-[var(--accent)]" />
                <div>
                  <div className="font-medium">{t(`import.${m}`)}</div>
                  <div className="text-xs text-subtle">{t(`import.${m}Hint`)}</div>
                </div>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button variant={mode === "replace" ? "danger" : "primary"} onClick={run} disabled={busy}>
              <FileUp size={15} /> {t("import.start")}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

type AdminUser = { id: string; username: string; isAdmin: boolean };

/** Admin-only: create users, reset their passwords, delete them. Talks to /admin/users. */
function UserAdmin() {
  const { t } = useI18n();
  const app = useApp();
  const api = app.provider instanceof RemoteDataProvider ? app.provider.api : null;
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [resets, setResets] = useState<Record<string, string>>({});
  const [toDelete, setToDelete] = useState<AdminUser | null>(null);

  const load = () => api?.request<AdminUser[]>("GET", "/admin/users").then(setUsers).catch((e) => toast.error((e as Error).message));
  useEffect(() => void load(), []);
  if (!api) return null;
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center gap-2 text-sm font-medium">
        <User size={15} /> {t("users.title")}
      </div>
      <p className="mb-4 text-xs text-subtle">{t("users.hint")}</p>
      <div className="divide-y divide-border">
        {users.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="min-w-32 text-sm">
              {u.username}
              {u.isAdmin && <span className="ml-2 text-xs text-subtle">{t("users.admin")}</span>}
              {u.id === app.user?.id && <span className="ml-2 text-xs text-subtle">({t("users.you")})</span>}
            </span>
            <Input
              type="password"
              value={resets[u.id] ?? ""}
              onChange={(e) => setResets({ ...resets, [u.id]: e.target.value })}
              placeholder={t("users.resetPassword")}
              autoComplete="new-password"
              className="w-48"
            />
            <Button
              variant="outline"
              disabled={(resets[u.id] ?? "").length < 10}
              onClick={() => void run(() => api.request("PUT", `/admin/users/${u.id}/password`, { password: resets[u.id] }).then(() => setResets({ ...resets, [u.id]: "" })), t("users.passwordSet"))}
            >
              <KeyRound size={15} />
            </Button>
            {u.id !== app.user?.id && (
              <Button variant="danger" aria-label={t("common.delete")} onClick={() => setToDelete(u)}>
                <Trash2 size={15} />
              </Button>
            )}
          </div>
        ))}
      </div>
      <form
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => api.request("POST", "/admin/users", { username: name.trim(), password, isAdmin }).then(() => (setName(""), setPassword(""), setIsAdmin(false))), t("users.created"));
        }}
      >
        <Field label={t("users.username")}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className="w-44" />
        </Field>
        <Field label={t("users.password")}>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="w-56" />
        </Field>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <Switch checked={isAdmin} onChange={setIsAdmin} label={t("users.admin")} /> {t("users.admin")}
        </label>
        <Button type="submit" variant="primary" disabled={name.trim().length < 3 || password.length < 10}>
          {t("users.add")}
        </Button>
      </form>
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("users.deleteTitle")}
        body={t("users.deleteBody", { user: toDelete?.username ?? "" })}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        danger
        onConfirm={async () => {
          if (toDelete) await run(() => api.request("DELETE", `/admin/users/${toDelete.id}`), t("common.delete"));
        }}
      />
    </Card>
  );
}

function Account() {
  const { t } = useI18n();
  const app = useApp();
  const [name, setName] = useState(app.settings.displayName ?? "");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  return (
    <>
      <Card>
        <Row title={t("set.displayName")}>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void app.updateSettings({ displayName: name.trim() || null }).then(() => toast.success(t("common.saved")));
            }}
          >
            <Input value={name} onChange={(e) => setName(e.target.value)} className="w-56" maxLength={80} />
            <Button type="submit" variant="outline">
              {t("common.save")}
            </Button>
          </form>
        </Row>
        {app.config.mode === "local" && (
          <Row title={t("conn.local")} hint={t("set.localAccount")}>
            <User size={16} className="text-subtle" />
          </Row>
        )}
        {app.config.mode === "server" && app.user && (
          <Row title={t("conn.signedInAs", { user: app.user.username })} hint={app.config.serverUrl}>
            <Button variant="danger" onClick={() => void app.signOut()}>
              <LogOut size={15} /> {t("set.logout")}
            </Button>
          </Row>
        )}
      </Card>
      {app.config.mode === "server" && (
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium">
            <KeyRound size={15} /> {t("set.changePassword")}
          </div>
          <form
            className="grid max-w-md gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const p = app.provider;
              if (!(p instanceof RemoteDataProvider)) return;
              try {
                await p.api.changePassword(current, next);
                toast.success(t("set.passwordChanged"));
                await app.signOut();
              } catch (err) {
                toast.error((err as Error).message);
              }
            }}
          >
            <Field label={t("set.currentPassword")}>
              <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
            </Field>
            <Field label={t("set.newPassword")}>
              <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={10} />
            </Field>
            <Button type="submit" variant="primary" disabled={!current || next.length < 10} className="justify-self-start">
              {t("set.changePassword")}
            </Button>
          </form>
        </Card>
      )}
      {app.config.mode === "server" && app.user?.isAdmin && <UserAdmin />}
      <p className="text-xs text-subtle">
        SUBZERO {__APP_VERSION__} · MIT License · {t("app.claim")}
      </p>
    </>
  );
}
