import { BarChart3, CalendarRange, Receipt, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { computeStats } from "@subzero/core";
import { BarsChart, CategoryDonut, HistoryChart, HorizontalBars } from "../components/charts";
import { ProviderLogo } from "../components/logos";
import { Card, CardHeader, EmptyState, Segmented, StatCard } from "../components/ui";
import { useApp } from "../lib/app-state";
import { CATEGORY_COLORS, useFormat } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { navigate } from "../lib/router";

export function Statistics() {
  const { t } = useI18n();
  const { subscriptions, payments, priceHistory, today, settings } = useApp();
  const f = useFormat();
  const st = useMemo(() => computeStats(subscriptions, payments, today, settings.currency, priceHistory), [subscriptions, payments, today, settings.currency, priceHistory]);
  const [providerMode, setProviderMode] = useState<"monthly" | "paid">("monthly");
  const [year, setYear] = useState("all");
  const years = [...new Set(payments.map((p) => p.dueDate.slice(0, 4)))].sort().reverse();
  const shownPayments = payments.filter((p) => year === "all" || p.dueDate.startsWith(year));

  if (!subscriptions.length) {
    return (
      <Card>
        <EmptyState icon={<BarChart3 size={22} />} title={t("dash.emptyTitle")} body={t("dash.emptyBody")} />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-semibold tracking-tight">{t("stats.title")}</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard label={t("dash.monthly")} value={f.money(st.monthlyCents)} hint={t("common.perMonth")} icon={<Wallet size={15} />} accent />
        <StatCard label={t("dash.yearly")} value={f.money(st.yearlyCents)} hint={t("dash.yearlyHint")} icon={<CalendarRange size={15} />} delay={50} />
        <StatCard label={t("stats.totalPaid")} value={f.money(st.totalPaidCents)} hint={t("stats.totalPaidHint")} icon={<Receipt size={15} />} delay={100} />
        <StatCard label={t("stats.forecast")} value={f.money(st.forecastNext12Cents)} hint={`${t("stats.thisYear")}: ${f.money(st.paidThisYearCents)}`} icon={<BarChart3 size={15} />} delay={150} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("dash.history")} hint={t("dash.historyHint")} />
          <div className="px-3 pb-4">
            <HistoryChart data={st.history} height={240} />
          </div>
        </Card>
        <Card>
          <CardHeader title={t("stats.forecastChart")} hint={t("stats.forecastHint")} />
          <div className="px-3 pb-4">
            <BarsChart data={st.forecast} height={240} />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title={t("stats.byCategory")} hint={t("stats.monthly")} />
          <div className="px-5 pb-5">
            <CategoryDonut data={st.byCategory} size={160} />
          </div>
        </Card>
        <Card>
          <CardHeader
            title={t("stats.byProvider")}
            action={<Segmented value={providerMode} onChange={setProviderMode} options={[{ value: "monthly", label: t("stats.monthly") }, { value: "paid", label: t("stats.paid") }]} />}
          />
          <div className="max-h-[320px] overflow-y-auto px-5 pb-5">
            <HorizontalBars
              rows={[...st.byProvider]
                .sort((a, b) => (providerMode === "paid" ? b.paidCents - a.paidCents : b.monthlyCents - a.monthlyCents))
                .filter((p) => (providerMode === "paid" ? p.paidCents : p.monthlyCents) > 0)
                .map((p) => ({ label: p.name, cents: providerMode === "paid" ? p.paidCents : p.monthlyCents, onClick: () => navigate({ page: "subscription", id: p.subscriptionId }) }))}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title={t("stats.mostExpensive")} hint={t("stats.monthly")} />
          <ol className="space-y-1 px-3 pb-4">
            {st.mostExpensive.map(({ subscription: s, monthlyCents }, i) => (
              <li key={s.id}>
                <button onClick={() => navigate({ page: "subscription", id: s.id })} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface-2">
                  <span className="w-4 text-xs text-subtle">{i + 1}</span>
                  <ProviderLogo sub={s} size={30} />
                  <span className="flex-1 truncate text-sm">{s.name}</span>
                  <span className="tabular text-sm">{f.money(monthlyCents)}</span>
                </button>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Card>
        <CardHeader
          title={t("stats.payments")}
          action={
            years.length > 0 && (
              <Segmented value={year} onChange={setYear} options={[{ value: "all", label: t("common.all") }, ...years.slice(0, 4).map((y) => ({ value: y, label: y }))]} />
            )
          }
        />
        {shownPayments.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-subtle">{t("stats.noPayments")}</p>
        ) : (
          <div className="max-h-[420px] overflow-y-auto px-2 pb-3">
            <table className="w-full text-sm">
              <tbody>
                {shownPayments.slice(0, 500).map((p) => {
                  const s = subscriptions.find((x) => x.id === p.subscriptionId);
                  return (
                    <tr key={p.id} className="border-b border-border last:border-0">
                      <td className="px-3 py-2 text-muted">{f.date(p.dueDate)}</td>
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-2">
                          {s && <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLORS[s.category] }} />}
                          {p.name}
                        </span>
                      </td>
                      <td className="tabular px-3 py-2 text-right">{f.money(p.amountCents, p.currency)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
