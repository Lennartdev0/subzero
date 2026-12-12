import { AlertTriangle, ArrowRight, Check, Copy, FlaskConical, PiggyBank, Sparkles, Target, TrendingDown } from "lucide-react";
import { useMemo, useState } from "react";
import { isBilling, monthlyCost, parseMoney, savingsOverview, simulateCancellation } from "@subzero/core";
import { ProviderLogo } from "../components/logos";
import { Badge, Button, Card, CardHeader, Input, StatCard, cn } from "../components/ui";
import { useApp } from "../lib/app-state";
import { useFormat } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { navigate } from "../lib/router";

export function Savings() {
  const { t } = useI18n();
  const { subscriptions, today, settings, updateSettings } = useApp();
  const f = useFormat();
  const s = useMemo(() => savingsOverview(subscriptions, today, settings.currency, settings.region), [subscriptions, today, settings.currency, settings.region]);
  const billing = subscriptions.filter((x) => isBilling(x) && x.currency === settings.currency);
  const unrated = billing.filter((x) => !x.usage).length;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const sim = simulateCancellation(subscriptions, selected, settings.currency);
  const [goalInput, setGoalInput] = useState(settings.savingsGoalMonthlyCents != null ? String(settings.savingsGoalMonthlyCents / 100) : "");

  const toggle = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <Sparkles size={18} className="text-accent" /> {t("sav.title")}
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-subtle">{t("sav.subtitle")}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard label={t("sav.potential")} value={f.money(s.potentialMonthlyCents)} hint={`${t("sav.potentialHint")} · ${t("sav.yearly", { amount: f.money(s.potentialYearlyCents) })}`} icon={<TrendingDown size={15} />} accent />
        <StatCard label={t("sav.realized")} value={f.money(s.realizedMonthlyCents)} hint={t("sav.realizedHint")} icon={<Check size={15} />} delay={50} />
        <StatCard label={t("sav.realizedToDate")} value={f.money(s.realizedToDateCents)} hint={t("sav.yearly", { amount: f.money(s.realizedMonthlyCents * 12) })} icon={<PiggyBank size={15} />} delay={100} />
        <StatCard label={t("sav.recommendations")} value={s.recommendationCount} hint={t("common.estimated")} icon={<Sparkles size={15} />} delay={150} />
      </div>

      {unrated > 0 && (
        <Card className="flex flex-wrap items-center gap-3 border-accent/20 bg-accent-soft p-4">
          <AlertTriangle size={18} className="text-accent" />
          <div className="flex-1 text-sm">
            <div className="font-medium">{t("sav.rateUsage")}</div>
            <div className="text-muted">{t("sav.rateUsageHint", { n: unrated })}</div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {billing
              .filter((x) => !x.usage)
              .slice(0, 6)
              .map((x) => (
                <Button key={x.id} size="sm" variant="outline" onClick={() => navigate({ page: "subscription", id: x.id })}>
                  <ProviderLogo sub={x} size={16} /> {x.name}
                </Button>
              ))}
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("sav.unused")} hint={t("sav.unusedHint")} />
          <ul className="space-y-2 px-5 pb-5">
            {s.unused.length === 0 && <li className="py-4 text-sm text-subtle">{t("sav.unusedEmpty")}</li>}
            {s.unused.map((u) => (
              <li key={u.subscription.id}>
                <button onClick={() => navigate({ page: "subscription", id: u.subscription.id })} className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface-2/50 p-3 text-left hover:border-border-strong">
                  <ProviderLogo sub={u.subscription} size={36} />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium">{u.subscription.name}</div>
                    <div className="text-xs text-muted">
                      {t("sav.unusedItem", { amount: f.money(u.monthlyCents), usage: u.subscription.usage === "never" ? t("sav.usageNever") : t("sav.usageRare") })}
                    </div>
                  </div>
                  <Badge tone="warning">{t(`usage.${u.subscription.usage!}`)}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title={t("sav.overlaps")} hint={t("sav.overlapsHint")} />
          <ul className="space-y-3 px-5 pb-5">
            {s.overlaps.length === 0 && <li className="py-4 text-sm text-subtle">{t("sav.overlapsEmpty")}</li>}
            {s.overlaps.map((o) => (
              <li key={o.category} className="rounded-xl border border-border bg-surface-2/50 p-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Copy size={14} className="text-warning" />
                  {t("sav.overlapItem", { n: o.subscriptions.length, category: t(`category.${o.category}`), amount: f.money(o.monthlyCents) })}
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {o.subscriptions.map((x) => (
                    <button key={x.id} onClick={() => navigate({ page: "subscription", id: x.id })} className={cn("flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-xs", x.id === o.keep.id ? "border-success/30 bg-success/10" : "border-border bg-surface-3/60")}>
                      <ProviderLogo sub={x} size={16} />
                      {x.name}
                      <span className="tabular text-subtle">{f.money(monthlyCost(x))}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted">{t("sav.overlapKeep", { name: o.keep.name, amount: f.money(o.savingMonthlyCents) })}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader title={t("sav.alternatives")} hint={t("sav.alternativesHint")} />
        <div className="px-5 pb-5">
          {s.alternatives.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border-strong p-4 text-sm text-subtle">{t("sav.alternativesEmpty")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-subtle">
                  <tr>
                    <th className="py-2 font-medium">{t("sav.altCurrent")}</th>
                    <th />
                    <th className="py-2 font-medium">{t("sav.altAlternative")}</th>
                    <th className="py-2 text-right font-medium">{t("sav.altSaving")}</th>
                  </tr>
                </thead>
                <tbody>
                  {s.alternatives.map((a, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="py-3">
                        {a.subscription.name} <span className="tabular text-subtle">{f.money(a.currentMonthlyCents)}</span>
                      </td>
                      <td>
                        <ArrowRight size={14} className="text-subtle" />
                      </td>
                      <td className="py-3">
                        {a.alternative.name} · {a.plan.name} <span className="tabular text-subtle">{f.money(a.alternativeMonthlyCents)}</span>
                        <div className="text-[11px] text-subtle">
                          {t("sav.altSource", { date: f.date(a.checkedOn) })}: {a.source}
                        </div>
                      </td>
                      <td className="tabular py-3 text-right text-success">
                        {f.money(a.currentMonthlyCents - a.alternativeMonthlyCents)} <span className="text-xs text-subtle">{t("common.perMonth")}</span>
                        <div className="text-xs text-subtle">{t("sav.yearly", { amount: f.money((a.currentMonthlyCents - a.alternativeMonthlyCents) * 12) })}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title={<span className="flex items-center gap-2"><FlaskConical size={15} className="text-accent" /> {t("sav.whatIf")}</span>}
            hint={t("sav.whatIfHint")}
            action={selected.size > 0 && <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>{t("sav.reset")}</Button>}
          />
          <div className="grid gap-2 px-5 pb-5 sm:grid-cols-2">
            {billing.map((x) => (
              <label key={x.id} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 transition-colors", selected.has(x.id) ? "border-accent/40 bg-accent-soft" : "border-border hover:border-border-strong")}>
                <input type="checkbox" checked={selected.has(x.id)} onChange={() => toggle(x.id)} className="h-4 w-4 accent-[var(--accent)]" />
                <ProviderLogo sub={x} size={28} />
                <span className={cn("flex-1 truncate text-sm", selected.has(x.id) && "line-through opacity-70")}>{x.name}</span>
                <span className="tabular text-xs text-muted">{f.money(monthlyCost(x))}</span>
              </label>
            ))}
          </div>
        </Card>
        <Card className="p-5" glow={selected.size > 0}>
          <dl className="space-y-4">
            <Sim label={t("sav.newMonthly")} value={f.money(sim.newMonthlyCents)} sub={f.money(sim.currentMonthlyCents)} />
            <Sim label={t("sav.newYearly")} value={f.money(sim.newYearlyCents)} sub={f.money(sim.currentYearlyCents)} />
            <div className="border-t border-border pt-4">
              <Sim label={t("sav.saveMonthly")} value={f.money(sim.savingMonthlyCents)} accent />
            </div>
            <Sim label={t("sav.saveYearly")} value={f.money(sim.savingYearlyCents)} accent />
          </dl>
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-4">
          <Target size={20} className="text-accent" />
          <div className="flex-1">
            <div className="text-sm font-medium">{t("sav.goal")}</div>
            <div className="text-xs text-subtle">{t("sav.goalHint")}</div>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const cents = goalInput.trim() ? parseMoney(goalInput) : null;
              void updateSettings({ savingsGoalMonthlyCents: cents });
            }}
          >
            <Input value={goalInput} onChange={(e) => setGoalInput(e.target.value)} inputMode="decimal" placeholder="50,00" className="tabular w-28" aria-label={t("sav.goal")} />
            <Button type="submit" variant="outline">
              {t("sav.goalSet")}
            </Button>
          </form>
        </div>
        {settings.savingsGoalMonthlyCents != null && (
          <GoalBar goal={settings.savingsGoalMonthlyCents} current={sim.currentMonthlyCents} />
        )}
      </Card>
    </div>
  );
}

function GoalBar({ goal, current }: { goal: number; current: number }) {
  const { t } = useI18n();
  const f = useFormat();
  const over = current > goal;
  return (
    <div className="mt-4">
      <div className="h-2 overflow-hidden rounded-full bg-surface-3">
        <div className={cn("h-full rounded-full transition-[width] duration-700", over ? "bg-danger" : "bg-accent")} style={{ width: `${Math.min(100, goal ? (current / goal) * 100 : 100)}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-xs">
        <span className="tabular text-muted">
          {f.money(current)} / {f.money(goal)}
        </span>
        <span className={over ? "text-danger" : "text-success"}>{over ? t("sav.goalOver", { amount: f.money(current - goal) }) : t("sav.goalUnder", { amount: f.money(goal - current) })}</span>
      </div>
    </div>
  );
}

function Sim({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className={cn("tabular text-xl font-semibold tracking-tight", accent && "text-accent")}>
        {value} {sub && <span className="text-xs font-normal text-subtle line-through">{sub}</span>}
      </dd>
    </div>
  );
}
