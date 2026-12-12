import { Activity as ActivityIcon, CalendarClock, CreditCard, Layers, PiggyBank, Plus, TrendingUp, Wallet } from "lucide-react";
import { useMemo } from "react";
import { addDays, computeStats, savingsOverview, upcomingCharges } from "@subzero/core";
import { CategoryDonut, HistoryChart, SemiCircleChart } from "../components/charts";
import { ProviderLogo } from "../components/logos";
import { useSubscriptionForm } from "../components/SubscriptionForm";
import { Button, Card, CardHeader, EmptyState, Skeleton, StatCard, cn } from "../components/ui";
import { useApp } from "../lib/app-state";
import { CATEGORY_COLORS, useFormat } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { navigate } from "../lib/router";

export function Dashboard() {
  const { t } = useI18n();
  const { subscriptions, payments, priceHistory, activity, settings, today, loading } = useApp();
  const f = useFormat();
  const form = useSubscriptionForm();

  const stats = useMemo(() => computeStats(subscriptions, payments, today, settings.currency, priceHistory), [subscriptions, payments, today, settings.currency, priceHistory]);
  const savings = useMemo(() => savingsOverview(subscriptions, today, settings.currency, settings.region), [subscriptions, today, settings.currency, settings.region]);
  const timeline = useMemo(() => upcomingCharges(subscriptions, today, addDays(today, 13), priceHistory), [subscriptions, today, priceHistory]);
  const upcoming = useMemo(() => upcomingCharges(subscriptions, today, addDays(today, 60), priceHistory).slice(0, 6), [subscriptions, today, priceHistory]);

  if (loading) return <DashboardSkeleton />;

  if (!subscriptions.length) {
    return (
      <Card className="mt-4">
        <EmptyState
          icon={<CreditCard size={22} />}
          title={t("dash.emptyTitle")}
          body={t("dash.emptyBody")}
          action={
            <Button variant="primary" onClick={() => form.open()}>
              <Plus size={16} /> {t("common.add")}
            </Button>
          }
        />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard label={t("dash.monthly")} value={f.money(stats.monthlyCents)} hint={t("common.perMonth")} icon={<Wallet size={15} />} accent />
        <StatCard label={t("dash.yearly")} value={f.money(stats.yearlyCents)} hint={t("dash.yearlyHint")} icon={<TrendingUp size={15} />} delay={50} />
        <StatCard label={t("dash.active")} value={stats.activeCount} hint={stats.pausedCount ? t("dash.activeHint", { n: stats.pausedCount }) : `${stats.trialCount ? `${stats.trialCount} ${t("status.trial")}` : " "}`} icon={<Layers size={15} />} delay={100} />
        <StatCard
          label={t("dash.savings")}
          value={f.money(savings.potentialMonthlyCents)}
          hint={`${t("common.estimated")} · ${t("dash.savingsHint", { n: savings.recommendationCount })}`}
          icon={<PiggyBank size={15} />}
          delay={150}
        />
      </div>
      {stats.otherCurrencyCount > 0 && <p className="text-xs text-warning">{t("dash.otherCurrency", { n: stats.otherCurrencyCount })}</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="animate-fade-up">
          <CardHeader title={t("dash.spending")} />
          <div className="px-5 pb-5">
            <SemiCircleChart data={stats.byCategory} total={stats.monthlyCents} />
          </div>
        </Card>
        <Card className="animate-fade-up lg:col-span-2">
          <CardHeader title={t("dash.history")} hint={t("dash.historyHint")} />
          <div className="px-3 pb-4">
            <HistoryChart data={stats.history} />
          </div>
        </Card>
      </div>

      <Card className="animate-fade-up">
        <CardHeader title={t("dash.timeline")} action={<CalendarClock size={16} className="text-subtle" />} />
        <Timeline items={timeline} today={today} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="animate-fade-up">
          <CardHeader title={t("dash.categories")} />
          <div className="px-5 pb-5">
            <CategoryDonut data={stats.byCategory} size={150} />
          </div>
        </Card>
        <Card className="animate-fade-up">
          <CardHeader title={t("dash.upcoming")} action={<a href="#/calendar" className="text-xs text-accent hover:underline">{t("nav.calendar")}</a>} />
          <ul className="px-2 pb-3">
            {upcoming.length === 0 && <li className="px-3 py-6 text-center text-sm text-subtle">{t("dash.nothingUpcoming")}</li>}
            {upcoming.map((c) => (
              <li key={`${c.subscription.id}-${c.date}`}>
                <button onClick={() => navigate({ page: "subscription", id: c.subscription.id })} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-surface-2">
                  <ProviderLogo sub={c.subscription} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{c.subscription.name}</div>
                    <div className="text-xs text-subtle">
                      {f.date(c.date, { day: "2-digit", month: "short" })} · {f.relative(c.date)}
                    </div>
                  </div>
                  <span className="tabular text-sm">{f.money(c.amountCents, c.subscription.currency)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="animate-fade-up">
          <CardHeader title={t("dash.activity")} action={<ActivityIcon size={16} className="text-subtle" />} />
          <ul className="space-y-0.5 px-5 pb-5">
            {activity.length === 0 && <li className="py-6 text-center text-sm text-subtle">{t("dash.noActivity")}</li>}
            {activity.slice(0, 7).map((a) => (
              <li key={a.id} className="flex items-baseline gap-2 py-1.5 text-sm">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 self-start rounded-full bg-accent/60" />
                <span className="min-w-0 flex-1 truncate">
                  {a.action === "imported" ? (
                    <>
                      {a.label} {t("activity.imported")}
                    </>
                  ) : (
                    <>
                      <span className="text-fg">{a.label}</span> <span className="text-subtle">{t(`activity.${a.action}`)}</span>
                    </>
                  )}
                </span>
                <span className="shrink-0 text-[11px] text-subtle">{f.dateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Timeline({ items, today }: { items: ReturnType<typeof upcomingCharges>; today: string }) {
  const f = useFormat();
  const { t } = useI18n();
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  if (!items.length) return <p className="px-5 pb-6 text-sm text-subtle">{t("dash.nothingUpcoming")}</p>;
  return (
    <div className="overflow-x-auto px-5 pb-5">
      <div className="grid min-w-[700px] grid-cols-14 gap-1.5" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
        {days.map((d) => {
          const due = items.filter((c) => c.date === d);
          return (
            <div key={d} className={cn("min-h-[92px] rounded-xl border p-2", d === today ? "border-accent/40 bg-accent-soft" : "border-border bg-surface-2/40")}>
              <div className="flex items-baseline justify-between">
                <span className="text-[10px] text-subtle uppercase">{f.date(d, { weekday: "short" })}</span>
                <span className={cn("text-xs", d === today ? "font-semibold text-accent" : "text-muted")}>{f.date(d, { day: "numeric" })}</span>
              </div>
              <div className="mt-2 space-y-1.5">
                {due.map((c) => (
                  <button
                    key={c.subscription.id}
                    title={`${c.subscription.name} · ${f.money(c.amountCents, c.subscription.currency)}`}
                    onClick={() => navigate({ page: "subscription", id: c.subscription.id })}
                    className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-lg p-1 hover:bg-surface-3"
                  >
                    <ProviderLogo sub={c.subscription} size={24} />
                    <span className="tabular text-[10px] text-muted">{f.money(c.amountCents, c.subscription.currency)}</span>
                  </button>
                ))}
              </div>
              {due.length > 0 && <div className="mt-1 h-0.5 rounded-full" style={{ background: CATEGORY_COLORS[due[0].subscription.category] }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[118px] rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-[260px] rounded-2xl" />
        <Skeleton className="h-[260px] rounded-2xl lg:col-span-2" />
      </div>
      <Skeleton className="h-[150px] rounded-2xl" />
    </div>
  );
}
