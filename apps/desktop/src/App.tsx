import { useEffect, useMemo } from "react";
import { Toaster } from "sonner";
import { localeFor } from "@subzero/core";
import { Layout } from "./components/Layout";
import { BrandMark } from "./components/logos";
import { SubscriptionFormProvider } from "./components/SubscriptionForm";
import { AppStateProvider, useApp } from "./lib/app-state";
import { I18nContext, makeT } from "./lib/i18n";
import { useRoute } from "./lib/router";
import { Calendar } from "./pages/Calendar";
import { Dashboard } from "./pages/Dashboard";
import { Offline, Onboarding } from "./pages/Onboarding";
import { Savings } from "./pages/Savings";
import { Settings } from "./pages/Settings";
import { applyAccent } from "./lib/accent";
import { Statistics } from "./pages/Statistics";
import { SubscriptionDetail } from "./pages/SubscriptionDetail";
import { Subscriptions } from "./pages/Subscriptions";

export function App() {
  return (
    <AppStateProvider>
      <Shell />
    </AppStateProvider>
  );
}

function Shell() {
  const app = useApp();
  const lang = app.settings.language;
  const i18n = useMemo(() => ({ t: makeT(lang), lang, locale: localeFor(lang) }), [lang]);
  const theme = app.settings.theme;
  const accent = app.settings.accentColor;

  useEffect(() => {
    const apply = () => {
      const light = theme === "light" || (theme === "system" && window.matchMedia("(prefers-color-scheme: light)").matches);
      document.documentElement.classList.toggle("light", light);
      document.documentElement.classList.toggle("dark", !light);
      applyAccent(accent, light);
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, accent]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <I18nContext.Provider value={i18n}>
      {app.phase === "boot" ? (
        <div className="flex h-full items-center justify-center">
          <BrandMark size={48} className="animate-pulse" />
        </div>
      ) : app.phase === "onboarding" ? (
        <Onboarding />
      ) : app.phase === "offline" ? (
        <Offline />
      ) : (
        <SubscriptionFormProvider>
          <Routes />
        </SubscriptionFormProvider>
      )}
      <Toaster theme={theme === "light" ? "light" : "dark"} position="bottom-right" toastOptions={{ className: "!bg-surface !border-border-strong !text-fg" }} />
    </I18nContext.Provider>
  );
}

function Routes() {
  const route = useRoute();
  return (
    <Layout route={route}>
      {route.page === "dashboard" && <Dashboard />}
      {route.page === "subscriptions" && <Subscriptions />}
      {route.page === "subscription" && <SubscriptionDetail id={route.id} />}
      {route.page === "calendar" && <Calendar />}
      {route.page === "savings" && <Savings />}
      {route.page === "statistics" && <Statistics />}
      {route.page === "settings" && <Settings tab={route.tab} />}
    </Layout>
  );
}
