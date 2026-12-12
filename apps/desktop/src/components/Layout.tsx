import * as DM from "@radix-ui/react-dropdown-menu";
import { Bell, Moon, Sun, BarChart3, CalendarDays, CheckCheck, CreditCard, Database, LayoutDashboard, LogOut, PiggyBank, Plus, Search, Server, Settings as SettingsIcon, User } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { searchProviders } from "@subzero/core";
import { useApp } from "../lib/app-state";
import { greetingKey, useFormat } from "../lib/format";
import { useI18n, type MessageKey } from "../lib/i18n";
import { href, navigate, type Route } from "../lib/router";
import { BrandMark, ProviderLogo, Wordmark } from "./logos";
import { useSubscriptionForm } from "./SubscriptionForm";
import { Badge, Button, cn, Dialog, Input } from "./ui";

const NAV: { page: Route["page"]; key: MessageKey; icon: typeof LayoutDashboard }[] = [
  { page: "dashboard", key: "nav.dashboard", icon: LayoutDashboard },
  { page: "subscriptions", key: "nav.subscriptions", icon: CreditCard },
  { page: "calendar", key: "nav.calendar", icon: CalendarDays },
  { page: "savings", key: "nav.savings", icon: PiggyBank },
  { page: "statistics", key: "nav.statistics", icon: BarChart3 },
  { page: "settings", key: "nav.settings", icon: SettingsIcon },
];

export function Layout({ route, children }: { route: Route; children: ReactNode }) {
  const { t } = useI18n();
  const { config, status } = useApp();
  const active = route.page === "subscription" ? "subscriptions" : route.page;

  return (
    <div className="ambient flex h-full">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface/40 px-3 py-5 md:flex">
        <a href="#/" className="px-3 pb-6">
          <Wordmark />
        </a>
        <nav className="space-y-0.5">
          {NAV.map(({ page, key, icon: Icon }) => (
            <a
              key={page}
              href={href({ page } as Route)}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                active === page ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
              aria-current={active === page ? "page" : undefined}
            >
              <Icon size={17} className={active === page ? "text-accent" : "text-subtle group-hover:text-muted"} />
              {t(key)}
            </a>
          ))}
        </nav>
        <div className="mt-auto rounded-xl border border-border bg-surface-2/60 p-3 text-xs">
          <div className="flex items-center gap-2 text-muted">
            {config.mode === "server" ? <Server size={14} /> : <Database size={14} />}
            {config.mode === "server" ? t("conn.server") : t("conn.local")}
          </div>
          {config.mode === "server" && (
            <div className="mt-1.5 flex items-center gap-1.5 text-subtle">
              <span className={cn("h-1.5 w-1.5 rounded-full", status === "connected" ? "bg-success" : "bg-danger")} />
              {t(`conn.status.${status}`)}
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main id="main" className="flex-1 overflow-y-auto px-4 pt-2 pb-24 sm:px-6 md:pb-10 lg:px-8">
          <div className="mx-auto max-w-[1400px]">{children}</div>
        </main>
      </div>

      {/* Mobile / narrow navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map(({ page, key, icon: Icon }) => (
          <a key={page} href={href({ page } as Route)} className={cn("flex min-w-14 flex-col items-center gap-1 py-2.5 text-[10px]", active === page ? "text-accent" : "text-subtle")}>
            <Icon size={20} />
            <span className="max-w-16 truncate">{t(key)}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}

function Header() {
  const { t, locale } = useI18n();
  const { settings, user } = useApp();
  const form = useSubscriptionForm();
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        form.open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [form]);

  const name = settings.displayName || user?.displayName;
  return (
    <header className="flex items-center gap-3 px-4 py-4 sm:px-6 lg:px-8">
      <div className="min-w-0 flex-1">
        <div className="md:hidden">
          <BrandMark size={28} />
        </div>
        <div className="hidden md:block">
          <h1 className="truncate text-lg font-semibold tracking-tight">
            {t(greetingKey())}
            {name ? `, ${name}` : ""}
          </h1>
          <p className="text-xs text-subtle">{new Date().toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
        </div>
      </div>
      <button
        onClick={() => setSearchOpen(true)}
        className="hidden h-9 w-64 cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 text-sm text-subtle transition-colors hover:border-border-strong lg:flex"
      >
        <Search size={15} />
        <span className="flex-1 text-left">{t("common.search")}</span>
        <kbd className="rounded border border-border px-1.5 text-[10px]">Ctrl K</kbd>
      </button>
      <Button size="icon" variant="ghost" className="lg:hidden" onClick={() => setSearchOpen(true)} aria-label={t("search.title")}>
        <Search size={18} />
      </Button>
      <ThemeToggle />
      <NotificationsMenu />
      <ProfileMenu />
      <Button variant="primary" onClick={() => form.open()} className="max-sm:hidden">
        <Plus size={16} /> {t("common.add")}
      </Button>
      <Button variant="primary" size="icon" onClick={() => form.open()} className="sm:hidden" aria-label={t("common.add")}>
        <Plus size={18} />
      </Button>
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </header>
  );
}

/** One click between dark and light; "system" counts as whatever it currently resolves to. */
function ThemeToggle() {
  const { t } = useI18n();
  const { settings, updateSettings } = useApp();
  const light = settings.theme === "light" || (settings.theme === "system" && window.matchMedia("(prefers-color-scheme: light)").matches);
  return (
    <Button size="icon" variant="ghost" aria-label={t("set.theme")} title={t("set.theme")} onClick={() => void updateSettings({ theme: light ? "dark" : "light" })}>
      {light ? <Moon size={18} /> : <Sun size={18} />}
    </Button>
  );
}

function NotificationsMenu() {
  const { t } = useI18n();
  const { notifications, mutate } = useApp();
  const f = useFormat();
  const unread = notifications.filter((n) => !n.readAt).length;
  return (
    <DM.Root>
      <DM.Trigger asChild>
        <Button size="icon" variant="ghost" aria-label={t("notif.title")} className="relative">
          <Bell size={18} />
          {unread > 0 && <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-fg">{unread}</span>}
        </Button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={8} className="dialog-in z-50 w-[min(380px,calc(100vw-24px))] rounded-xl border border-border-strong bg-surface p-2 shadow-2xl" style={{ animationName: "fade-up" }}>
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-sm font-medium">{t("notif.title")}</span>
            {unread > 0 && (
              <button onClick={() => mutate((p) => p.markNotificationsRead("all"))} className="flex cursor-pointer items-center gap-1 text-xs text-accent hover:underline">
                <CheckCheck size={13} /> {t("notif.markAll")}
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 && <p className="px-2 py-8 text-center text-sm text-subtle">{t("notif.empty")}</p>}
            {notifications.slice(0, 30).map((n) => (
              <DM.Item
                key={n.id}
                onSelect={() => {
                  if (!n.readAt) void mutate((p) => p.markNotificationsRead([n.id]));
                  if (n.subscriptionId) navigate({ page: "subscription", id: n.subscriptionId });
                }}
                className="flex cursor-pointer gap-3 rounded-lg px-2 py-2.5 outline-none data-[highlighted]:bg-surface-2"
              >
                <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-accent")} />
                <div className="min-w-0">
                  <div className="text-sm">{n.title}</div>
                  <div className="text-xs text-subtle">{n.body}</div>
                  <div className="mt-1 text-[11px] text-subtle">{f.dateTime(n.createdAt)}</div>
                </div>
              </DM.Item>
            ))}
          </div>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

function ProfileMenu() {
  const { t } = useI18n();
  const { config, user, signOut, settings } = useApp();
  const label = user?.displayName ?? settings.displayName ?? (config.mode === "local" ? t("conn.local") : "");
  return (
    <DM.Root>
      <DM.Trigger asChild>
        <Button size="icon" variant="ghost" aria-label={t("set.account")}>
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-border-strong bg-surface-3 text-xs font-medium">
            {label ? label[0].toUpperCase() : <User size={14} />}
          </span>
        </Button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={8} className="z-50 w-56 rounded-xl border border-border-strong bg-surface p-1.5 shadow-2xl">
          <div className="px-2.5 py-2">
            <div className="truncate text-sm font-medium">{label || "SUBZERO"}</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-subtle">
              {t("profile.mode")}: <Badge tone="accent">{config.mode === "server" ? t("conn.server") : t("conn.local")}</Badge>
            </div>
          </div>
          <DM.Separator className="my-1 h-px bg-border" />
          {[
            { tab: "account", key: "set.account" as const, icon: User },
            { tab: "connection", key: "set.connection" as const, icon: Server },
            { tab: "general", key: "nav.settings" as const, icon: SettingsIcon },
          ].map((i) => (
            <DM.Item key={i.tab} onSelect={() => navigate({ page: "settings", tab: i.tab })} className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm text-muted outline-none data-[highlighted]:bg-surface-2 data-[highlighted]:text-fg">
              <i.icon size={15} /> {t(i.key)}
            </DM.Item>
          ))}
          {config.mode === "server" && (
            <DM.Item onSelect={() => void signOut()} className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm text-danger outline-none data-[highlighted]:bg-danger/10">
              <LogOut size={15} /> {t("set.logout")}
            </DM.Item>
          )}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

function GlobalSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const { subscriptions } = useApp();
  const f = useFormat();
  const form = useSubscriptionForm();
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  const pages = NAV.filter((n) => !query || t(n.key).toLowerCase().includes(query));
  const subs = subscriptions.filter((s) => !query || s.name.toLowerCase().includes(query) || (s.notes ?? "").toLowerCase().includes(query)).slice(0, 8);
  const providers = useMemo(() => (query ? searchProviders(query, 4).filter((p) => !subscriptions.some((s) => s.providerId === p.id)) : []), [query, subscriptions]);

  const go = (fn: () => void) => {
    onOpenChange(false);
    setQ("");
    fn();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t("search.title")}>
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search.placeholder")} />
      <div className="mt-4 max-h-[50vh] space-y-4 overflow-y-auto">
        {subs.length > 0 && (
          <Section title={t("search.subs")}>
            {subs.map((s) => (
              <Row key={s.id} onClick={() => go(() => navigate({ page: "subscription", id: s.id }))}>
                <ProviderLogo sub={s} size={26} />
                <span className="flex-1">{s.name}</span>
                <span className="tabular text-xs text-subtle">{f.money(s.amountCents, s.currency)}</span>
              </Row>
            ))}
          </Section>
        )}
        {providers.length > 0 && (
          <Section title={t("search.providers")}>
            {providers.map((p) => (
              <Row key={p.id} onClick={() => go(() => form.open(undefined, p.id))}>
                <ProviderLogo providerId={p.id} size={26} />
                <span className="flex-1">{p.name}</span>
                <Plus size={14} className="text-subtle" />
              </Row>
            ))}
          </Section>
        )}
        {pages.length > 0 && (
          <Section title={t("search.pages")}>
            {pages.map((n) => (
              <Row key={n.page} onClick={() => go(() => navigate({ page: n.page } as Route))}>
                <n.icon size={16} className="text-subtle" />
                {t(n.key)}
              </Row>
            ))}
          </Section>
        )}
        {!subs.length && !providers.length && !pages.length && <p className="py-6 text-center text-sm text-subtle">{t("search.empty")}</p>}
      </div>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 px-2 text-[11px] font-medium tracking-wide text-subtle uppercase">{title}</div>
      {children}
    </div>
  );
}

function Row({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-2">
      {children}
    </button>
  );
}
