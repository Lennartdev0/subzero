import { Check, HardDrive, Loader2, RefreshCw, Server, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { ServerConnectForm, StatusPill } from "../components/Connection";
import { BrandMark } from "../components/logos";
import { Button, Card } from "../components/ui";
import { useApp } from "../lib/app-state";
import { useI18n } from "../lib/i18n";
import { isTauri } from "../lib/platform";

export function Onboarding() {
  const { t } = useI18n();
  const app = useApp();
  const [busy, setBusy] = useState(false);

  return (
    <div className="ambient flex min-h-full items-center justify-center overflow-y-auto px-4 py-10">
      <div className="w-full max-w-4xl">
        <div className="animate-fade-up mb-10 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-border-strong bg-surface shadow-[var(--glow)]">
            <BrandMark size={40} />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("onb.welcome")}</h1>
          <p className="mt-2 text-muted">{t("app.claim")}</p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card className="animate-fade-up flex flex-col p-6" style={{ animationDelay: "80ms" }}>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-2 text-accent">
              <HardDrive size={18} />
            </div>
            <h2 className="mt-4 text-lg font-semibold">{t("conn.local")}</h2>
            <p className="mt-1 text-sm text-muted">{t("conn.localDesc")}</p>
            <ul className="mt-4 space-y-2 text-sm text-muted">
              {(["onb.noAccount", "onb.noServer", "onb.sqlite", "onb.offline"] as const).map((k) => (
                <li key={k} className="flex items-center gap-2">
                  <Check size={14} className="text-accent" /> {t(k)}
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-6">
              {isTauri ? (
                <Button
                  variant="primary"
                  className="w-full"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await app.useLocal().finally(() => setBusy(false));
                  }}
                >
                  {busy && <Loader2 size={15} className="animate-spin" />} {t("onb.startLocal")}
                </Button>
              ) : (
                <p className="rounded-lg border border-border bg-surface-2 p-3 text-xs text-subtle">{t("conn.localOnlyDesktop")}</p>
              )}
            </div>
          </Card>

          <Card className="animate-fade-up p-6" style={{ animationDelay: "160ms" }}>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-2 text-accent">
              <Server size={18} />
            </div>
            <h2 className="mt-4 text-lg font-semibold">{t("conn.server")}</h2>
            <p className="mt-1 mb-5 text-sm text-muted">{t("conn.serverDesc")}</p>
            <ServerConnectForm onConnected={(c) => app.useServer(c.api, c.user, c.health, c.token)} />
          </Card>
        </div>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-subtle">
          <ShieldCheck size={13} /> {t("onb.later")}
        </p>
      </div>
    </div>
  );
}

/** Shown when the saved server cannot be reached or the session ended. Nothing is lost. */
export function Offline() {
  const { t } = useI18n();
  const app = useApp();
  return (
    <div className="ambient flex min-h-full items-center justify-center px-4 py-10">
      <Card className="w-full max-w-lg p-6">
        <div className="flex items-center gap-3">
          <BrandMark size={32} />
          <div>
            <div className="font-semibold">{t("conn.server")}</div>
            <div className="text-xs text-subtle">{app.config.serverUrl}</div>
          </div>
          <div className="ml-auto">
            <StatusPill status={app.status} />
          </div>
        </div>
        {app.error && <p className="mt-4 rounded-lg border border-border bg-surface-2 p-3 text-xs text-muted">{app.error}</p>}
        {app.status === "auth" ? (
          <div className="mt-5">
            <ServerConnectForm onConnected={(c) => app.useServer(c.api, c.user, c.health, c.token)} initialUrl={app.config.serverUrl} initialUser={app.config.username} />
          </div>
        ) : (
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void app.retry()}>
              <RefreshCw size={15} /> {t("common.retry")}
            </Button>
          </div>
        )}
        {isTauri && (
          <div className="mt-5 border-t border-border pt-4">
            <Button variant="ghost" onClick={() => void app.useLocal()}>
              <HardDrive size={15} /> {t("conn.switchLocal")}
            </Button>
            <p className="mt-1 text-xs text-subtle">{t("conn.dataStays")}</p>
          </div>
        )}
      </Card>
    </div>
  );
}
