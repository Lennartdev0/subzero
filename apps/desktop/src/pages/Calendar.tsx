import { CalendarDays, ChevronLeft, ChevronRight, List, Rows3 } from "lucide-react";
import { useMemo, useState } from "react";
import { addDays, addMonths, endOfMonth, startOfMonth, startOfWeek, upcomingCharges, type UpcomingCharge } from "@subzero/core";
import { ProviderLogo } from "../components/logos";
import { Button, Card, Segmented, cn } from "../components/ui";
import { useApp } from "../lib/app-state";
import { CATEGORY_COLORS, useFormat } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { navigate } from "../lib/router";

type View = "month" | "week" | "list";

export function Calendar() {
  const { t } = useI18n();
  const { subscriptions, priceHistory, payments, today, settings } = useApp();
  const f = useFormat();
  const [view, setView] = useState<View>("month");
  const [cursor, setCursor] = useState(today);

  const range = useMemo(() => {
    if (view === "week") {
      const from = startOfWeek(cursor);
      return { from, to: addDays(from, 6) };
    }
    if (view === "list") return { from: startOfMonth(cursor), to: endOfMonth(addMonths(cursor, 2)) };
    return { from: startOfMonth(cursor), to: endOfMonth(cursor) };
  }, [view, cursor]);

  // Past days show booked payments, today and later show the forecast.
  const charges = useMemo<UpcomingCharge[]>(() => {
    const future = range.to >= today ? upcomingCharges(subscriptions, range.from > today ? range.from : today, range.to, priceHistory) : [];
    const byId = new Map(subscriptions.map((s) => [s.id, s]));
    const past = payments
      .filter((p) => p.dueDate >= range.from && p.dueDate <= range.to && p.dueDate < today && byId.has(p.subscriptionId))
      .map((p) => ({ subscription: byId.get(p.subscriptionId)!, date: p.dueDate, amountCents: p.amountCents }));
    return [...past, ...future].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }, [subscriptions, payments, priceHistory, range, today]);

  const total = charges.filter((c) => c.subscription.currency === settings.currency).reduce((s, c) => s + c.amountCents, 0);
  const step = (dir: number) => setCursor((c) => (view === "week" ? addDays(c, 7 * dir) : addMonths(c, dir)));
  const title =
    view === "week"
      ? `${f.date(range.from, { day: "numeric", month: "short" })} – ${f.date(range.to, { day: "numeric", month: "short", year: "numeric" })}`
      : view === "list"
        ? `${f.month(range.from.slice(0, 7), true)} – ${f.month(range.to.slice(0, 7), true)}`
        : f.month(cursor.slice(0, 7), true);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button size="icon" variant="outline" onClick={() => step(-1)} aria-label="Previous">
            <ChevronLeft size={16} />
          </Button>
          <Button size="icon" variant="outline" onClick={() => step(1)} aria-label="Next">
            <ChevronRight size={16} />
          </Button>
          <h2 className="ml-1 text-xl font-semibold tracking-tight capitalize">{title}</h2>
          {cursor !== today && (
            <Button size="sm" variant="ghost" onClick={() => setCursor(today)}>
              {t("common.today")}
            </Button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-[11px] text-subtle">{view === "week" ? t("cal.weekTotal") : view === "month" ? t("cal.monthTotal") : t("cal.total")}</div>
            <div className="tabular font-semibold">{f.money(total)}</div>
          </div>
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: "month", label: <><CalendarDays size={14} /> {t("cal.month")}</> },
              { value: "week", label: <><Rows3 size={14} /> {t("cal.week")}</> },
              { value: "list", label: <><List size={14} /> {t("cal.list")}</> },
            ]}
          />
        </div>
      </div>

      {view === "month" && <MonthGrid cursor={cursor} charges={charges} today={today} />}
      {view === "week" && <WeekView from={range.from} charges={charges} today={today} />}
      {view === "list" && <ListView charges={charges} today={today} />}
    </div>
  );
}

function Chip({ c, compact }: { c: UpcomingCharge; compact?: boolean }) {
  const f = useFormat();
  return (
    <button
      onClick={() => navigate({ page: "subscription", id: c.subscription.id })}
      title={`${c.subscription.name} · ${f.money(c.amountCents, c.subscription.currency)}`}
      className="flex w-full cursor-pointer items-center gap-1.5 rounded-md border-l-2 bg-surface-3/60 px-1.5 py-1 text-left text-[11px] hover:bg-surface-3"
      style={{ borderColor: CATEGORY_COLORS[c.subscription.category] }}
    >
      <ProviderLogo sub={c.subscription} size={16} />
      {!compact && <span className="min-w-0 flex-1 truncate">{c.subscription.name}</span>}
      <span className="tabular ml-auto shrink-0 text-muted">{f.money(c.amountCents, c.subscription.currency).replace(/\s/g, " ")}</span>
    </button>
  );
}

function MonthGrid({ cursor, charges, today }: { cursor: string; charges: UpcomingCharge[]; today: string }) {
  const { t } = useI18n();
  const first = startOfMonth(cursor);
  const gridStart = startOfWeek(first);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const weeks = days.slice(35).every((d) => d.slice(0, 7) !== first.slice(0, 7)) ? days.slice(0, 35) : days;
  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-border text-center text-[11px] text-subtle">
        {t("cal.weekdays").split(",").map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {weeks.map((d) => {
          const inMonth = d.slice(0, 7) === first.slice(0, 7);
          const due = charges.filter((c) => c.date === d);
          return (
            <div key={d} className={cn("min-h-[64px] border-r border-b border-border p-1 sm:min-h-[104px] sm:p-1.5 [&:nth-child(7n)]:border-r-0", !inMonth && "bg-surface-2/30 opacity-50")}>
              <div className={cn("mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs", d === today ? "bg-accent font-semibold text-accent-fg" : "text-muted")}>{Number(d.slice(8))}</div>
              <div className="hidden space-y-1 sm:block">
                {due.slice(0, 3).map((c) => (
                  <Chip key={c.subscription.id} c={c} />
                ))}
                {due.length > 3 && <div className="px-1 text-[10px] text-subtle">+{due.length - 3}</div>}
              </div>
              <div className="flex flex-wrap gap-0.5 sm:hidden">
                {due.map((c) => (
                  <span key={c.subscription.id} className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY_COLORS[c.subscription.category] }} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function WeekView({ from, charges, today }: { from: string; charges: UpcomingCharge[]; today: string }) {
  const f = useFormat();
  const { t } = useI18n();
  return (
    <div className="grid gap-2 sm:grid-cols-7">
      {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => {
        const due = charges.filter((c) => c.date === d);
        return (
          <Card key={d} className={cn("min-h-[120px] p-3 sm:min-h-[260px]", d === today && "border-accent/40")}>
            <div className="mb-3 flex items-baseline justify-between">
              <span className="text-xs text-subtle capitalize">{f.date(d, { weekday: "short" })}</span>
              <span className={cn("text-lg font-semibold", d === today && "text-accent")}>{Number(d.slice(8))}</span>
            </div>
            <div className="space-y-1.5">
              {due.length === 0 && <span className="text-xs text-subtle/60">—</span>}
              {due.map((c) => (
                <Chip key={c.subscription.id} c={c} />
              ))}
            </div>
            {due.length > 0 && <div className="tabular mt-3 border-t border-border pt-2 text-right text-xs text-muted">{f.money(due.reduce((s, c) => s + c.amountCents, 0))}</div>}
            {due.length === 0 && d === today && <div className="mt-2 text-xs text-subtle">{t("common.today")}</div>}
          </Card>
        );
      })}
    </div>
  );
}

function ListView({ charges, today }: { charges: UpcomingCharge[]; today: string }) {
  const f = useFormat();
  const { t } = useI18n();
  const months = [...new Set(charges.map((c) => c.date.slice(0, 7)))];
  if (!charges.length) return <Card className="py-12 text-center text-sm text-subtle">{t("cal.empty")}</Card>;
  return (
    <div className="space-y-4">
      {months.map((m) => {
        const items = charges.filter((c) => c.date.startsWith(m));
        return (
          <Card key={m}>
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <span className="text-sm font-medium capitalize">{f.month(m, true)}</span>
              <span className="tabular text-sm text-muted">{f.money(items.filter((c) => c.subscription.currency === f.currency).reduce((s, c) => s + c.amountCents, 0))}</span>
            </div>
            <ul className="p-2">
              {items.map((c) => (
                <li key={`${c.subscription.id}-${c.date}`}>
                  <button onClick={() => navigate({ page: "subscription", id: c.subscription.id })} className={cn("flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-surface-2", c.date < today && "opacity-60")}>
                    <div className="w-14 shrink-0 text-center">
                      <div className="text-lg leading-none font-semibold">{Number(c.date.slice(8))}</div>
                      <div className="text-[10px] text-subtle uppercase">{f.date(c.date, { weekday: "short" })}</div>
                    </div>
                    <ProviderLogo sub={c.subscription} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">{c.subscription.name}</div>
                      <div className="text-xs text-subtle">{t(`category.${c.subscription.category}`)}</div>
                    </div>
                    <span className="tabular text-sm">{f.money(c.amountCents, c.subscription.currency)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
