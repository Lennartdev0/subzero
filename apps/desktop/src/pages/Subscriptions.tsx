import { CreditCard, LayoutGrid, List, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { CATEGORIES, INTERVAL_PRESETS, STATUSES, monthlyCost, nextCharge, type Subscription } from "@subzero/core";
import { ProviderLogo } from "../components/logos";
import { useSubscriptionForm } from "../components/SubscriptionForm";
import { Badge, Button, Card, EmptyState, Input, Segmented, Select, Skeleton, cn } from "../components/ui";
import { useApp } from "../lib/app-state";
import { CATEGORY_COLORS, useFormat } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { navigate } from "../lib/router";

type Sort = "next" | "price" | "name";
const VIEW_KEY = "subzero.subsView";

export const STATUS_TONE = { active: "success", trial: "accent", paused: "warning", cancelled: "neutral" } as const;

export function Subscriptions() {
  const { t } = useI18n();
  const { subscriptions, today, loading } = useApp();
  const f = useFormat();
  const form = useSubscriptionForm();
  const [view, setView] = useState<"grid" | "list">(() => (localStorage.getItem(VIEW_KEY) as "grid" | "list") ?? "grid");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [interval, setInterval] = useState("");
  const [sort, setSort] = useState<Sort>("next");

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = subscriptions
      .filter((s) => !query || s.name.toLowerCase().includes(query) || (s.planName ?? "").toLowerCase().includes(query))
      .filter((s) => !category || s.category === category)
      .filter((s) => !status || s.status === status)
      .filter((s) => {
        if (!interval) return true;
        if (interval === "custom") return !Object.values(INTERVAL_PRESETS).some((p) => p.unit === s.intervalUnit && p.count === s.intervalCount);
        const p = INTERVAL_PRESETS[interval as keyof typeof INTERVAL_PRESETS];
        return p.unit === s.intervalUnit && p.count === s.intervalCount;
      })
      .map((s) => ({ s, next: nextCharge(s, today), monthly: monthlyCost(s) }));
    return list.sort((a, b) =>
      sort === "name"
        ? a.s.name.localeCompare(b.s.name)
        : sort === "price"
          ? b.monthly - a.monthly
          : (a.next ?? "9999") < (b.next ?? "9999")
            ? -1
            : (a.next ?? "9999") > (b.next ?? "9999")
              ? 1
              : a.s.name.localeCompare(b.s.name),
    );
  }, [subscriptions, q, category, status, interval, sort, today]);

  const changeView = (v: "grid" | "list") => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{t("subs.title")}</h2>
          <p className="text-sm text-subtle">{t("subs.count", { n: subscriptions.length })}</p>
        </div>
        <Segmented
          value={view}
          onChange={changeView}
          options={[
            { value: "grid", label: <><LayoutGrid size={14} /> {t("subs.grid")}</> },
            { value: "list", label: <><List size={14} /> {t("subs.list")}</> },
          ]}
        />
      </div>

      <Card className="flex flex-wrap gap-2 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("subs.searchPlaceholder")} className="pl-9" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto min-w-[150px] flex-1 sm:flex-none" aria-label={t("subs.filterCategory")}>
          <option value="">{t("subs.filterCategory")}: {t("common.all")}</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`category.${c}`)}
            </option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto min-w-[130px] flex-1 sm:flex-none" aria-label={t("subs.filterStatus")}>
          <option value="">{t("subs.filterStatus")}: {t("common.all")}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </Select>
        <Select value={interval} onChange={(e) => setInterval(e.target.value)} className="w-auto min-w-[140px] flex-1 sm:flex-none" aria-label={t("subs.filterInterval")}>
          <option value="">{t("subs.filterInterval")}: {t("common.all")}</option>
          {(["weekly", "monthly", "quarterly", "halfyearly", "yearly", "custom"] as const).map((i) => (
            <option key={i} value={i}>
              {t(`interval.${i}`)}
            </option>
          ))}
        </Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="w-auto min-w-[160px] flex-1 sm:flex-none" aria-label={t("subs.sort")}>
          <option value="next">{t("subs.sortNext")}</option>
          <option value="price">{t("subs.sortPrice")}</option>
          <option value="name">{t("subs.sortName")}</option>
        </Select>
      </Card>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-[150px] rounded-2xl" />
          ))}
        </div>
      ) : !subscriptions.length ? (
        <Card>
          <EmptyState icon={<CreditCard size={22} />} title={t("dash.emptyTitle")} body={t("dash.emptyBody")} action={<Button variant="primary" onClick={() => form.open()}><Plus size={16} /> {t("common.add")}</Button>} />
        </Card>
      ) : !rows.length ? (
        <Card className="py-12 text-center text-sm text-subtle">{t("subs.noResults")}</Card>
      ) : view === "grid" ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ s, next }, i) => (
            <SubCard key={s.id} s={s} next={next} delay={Math.min(i, 10) * 25} />
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="hidden border-b border-border text-left text-xs text-subtle sm:table-header-group">
              <tr>
                <th className="px-4 py-3 font-medium">{t("form.name")}</th>
                <th className="px-4 py-3 font-medium">{t("form.category")}</th>
                <th className="px-4 py-3 font-medium">{t("subs.next")}</th>
                <th className="px-4 py-3 font-medium">{t("form.status")}</th>
                <th className="px-4 py-3 text-right font-medium">{t("form.price")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ s, next }) => (
                <tr key={s.id} onClick={() => navigate({ page: "subscription", id: s.id })} className="cursor-pointer border-b border-border last:border-0 hover:bg-surface-2/60">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <ProviderLogo sub={s} size={32} />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{s.name}</div>
                        <div className="truncate text-xs text-subtle">{s.planName ?? f.interval(s)}</div>
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-muted sm:table-cell">{t(`category.${s.category}`)}</td>
                  <td className="hidden px-4 py-3 text-muted sm:table-cell">{next ? f.date(next) : t("subs.noNext")}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    <Badge tone={STATUS_TONE[s.status]}>{t(`status.${s.status}`)}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="tabular font-medium">{f.money(s.amountCents, s.currency)}</div>
                    <div className="text-xs text-subtle">{f.interval(s)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function SubCard({ s, next, delay }: { s: Subscription; next: string | null; delay: number }) {
  const { t } = useI18n();
  const f = useFormat();
  return (
    <button
      onClick={() => navigate({ page: "subscription", id: s.id })}
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        "animate-fade-up group relative cursor-pointer overflow-hidden rounded-2xl border border-border bg-surface/80 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[0_12px_40px_-20px_color-mix(in_srgb,var(--accent)_35%,transparent)]",
        (s.status === "paused" || s.status === "cancelled") && "opacity-70",
      )}
    >
      <div className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${CATEGORY_COLORS[s.category]}80, transparent)` }} />
      <div className="flex items-start gap-3">
        <ProviderLogo sub={s} size={42} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{s.name}</div>
          <div className="truncate text-xs text-subtle">{s.planName ?? t(`category.${s.category}`)}</div>
        </div>
        <Badge tone={STATUS_TONE[s.status]}>{t(`status.${s.status}`)}</Badge>
      </div>
      <div className="mt-5 flex items-end justify-between">
        <div>
          <div className="tabular text-xl font-semibold tracking-tight">{f.money(s.amountCents, s.currency)}</div>
          <div className="text-xs text-subtle">{f.interval(s)}</div>
        </div>
        <div className="text-right text-xs">
          <div className="text-subtle">{t("subs.next")}</div>
          <div className="text-muted">{next ? `${f.date(next, { day: "2-digit", month: "short" })} · ${f.relative(next)}` : "—"}</div>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-1.5 text-[11px] text-subtle">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY_COLORS[s.category] }} />
        {t(`category.${s.category}`)}
      </div>
    </button>
  );
}
