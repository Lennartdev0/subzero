import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Category } from "@subzero/core";
import { CATEGORY_COLORS, useFormat } from "../lib/format";
import { useI18n } from "../lib/i18n";

const ACCENT = "var(--accent)";
const GRID = "rgba(161,161,170,0.12)";
const AXIS = { fontSize: 11, fill: "#71717a" };

function TooltipBox({ active, payload, label, money, labelFmt }: { active?: boolean; payload?: { value: number; name?: string; payload?: { label?: string } }[]; label?: string; money: (c: number) => string; labelFmt?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border-strong bg-surface px-3 py-2 text-xs shadow-xl">
      <div className="mb-0.5 text-subtle">{labelFmt && label ? labelFmt(label) : (payload[0].payload?.label ?? label)}</div>
      <div className="tabular font-medium text-fg">{money(payload[0].value)}</div>
    </div>
  );
}

/** Half-ring gauge of the monthly total, split by category. */
export function SemiCircleChart({ data, total }: { data: { category: Category; monthlyCents: number }[]; total: number }) {
  const f = useFormat();
  const { t } = useI18n();
  const rows = data.map((d) => ({ ...d, label: t(`category.${d.category}`) }));
  return (
    <div className="relative h-[190px]">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={[{ v: 1 }]} dataKey="v" startAngle={180} endAngle={0} cx="50%" cy="92%" innerRadius={108} outerRadius={128} fill="rgba(161,161,170,0.08)" stroke="none" isAnimationActive={false} />
          <Pie
            data={rows.length ? rows : [{ monthlyCents: 1, category: "other", label: "" }]}
            dataKey="monthlyCents"
            nameKey="label"
            startAngle={180}
            endAngle={0}
            cx="50%"
            cy="92%"
            innerRadius={108}
            outerRadius={128}
            paddingAngle={rows.length > 1 ? 1.5 : 0}
            cornerRadius={4}
            stroke="none"
            animationDuration={900}
          >
            {(rows.length ? rows : [{ category: "other" as Category }]).map((r, i) => (
              <Cell key={i} fill={rows.length ? CATEGORY_COLORS[r.category] : "rgba(161,161,170,0.15)"} />
            ))}
          </Pie>
          {rows.length > 0 && <Tooltip content={<TooltipBox money={f.money} />} />}
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center">
        <div className="tabular text-3xl font-semibold tracking-tight">{f.money(total)}</div>
        <div className="text-xs text-subtle">{t("common.perMonth")}</div>
      </div>
    </div>
  );
}

export function HistoryChart({ data, height = 220 }: { data: { month: string; cents: number }[]; height?: number }) {
  const f = useFormat();
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="hist" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={ACCENT} stopOpacity={0.35} />
              <stop offset="100%" stopColor={ACCENT} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="month" tickFormatter={(m) => f.month(m)} tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={(c) => f.money(c).replace(/[,.]00(?=\D*$)/, "")} tick={AXIS} axisLine={false} tickLine={false} width={64} />
          <Tooltip content={<TooltipBox money={f.money} labelFmt={(m) => f.month(m, true)} />} cursor={{ stroke: "color-mix(in srgb, var(--accent) 40%, transparent)" }} />
          <Area type="monotone" dataKey="cents" stroke={ACCENT} strokeWidth={2} fill="url(#hist)" animationDuration={800} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarsChart({ data, height = 220 }: { data: { month: string; cents: number }[]; height?: number }) {
  const f = useFormat();
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="month" tickFormatter={(m) => f.month(m)} tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={(c) => f.money(c).replace(/[,.]00(?=\D*$)/, "")} tick={AXIS} axisLine={false} tickLine={false} width={64} />
          <Tooltip content={<TooltipBox money={f.money} labelFmt={(m) => f.month(m, true)} />} cursor={{ fill: "rgba(161,161,170,0.06)" }} />
          <Bar dataKey="cents" fill={ACCENT} radius={[6, 6, 0, 0]} maxBarSize={36} animationDuration={700} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryDonut({ data, size = 180 }: { data: { category: Category; monthlyCents: number; count: number }[]; size?: number }) {
  const f = useFormat();
  const { t } = useI18n();
  const total = data.reduce((s, d) => s + d.monthlyCents, 0);
  const rows = data.map((d) => ({ ...d, label: t(`category.${d.category}`) })).sort((a, b) => b.monthlyCents - a.monthlyCents);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div style={{ width: size, height: size }} className="shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows} dataKey="monthlyCents" nameKey="label" innerRadius="68%" outerRadius="100%" paddingAngle={rows.length > 1 ? 2 : 0} cornerRadius={4} stroke="none" animationDuration={800}>
              {rows.map((r) => (
                <Cell key={r.category} fill={CATEGORY_COLORS[r.category]} />
              ))}
            </Pie>
            <Tooltip content={<TooltipBox money={f.money} />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-2">
        {rows.map((r) => (
          <li key={r.category} className="flex items-center gap-2.5 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: CATEGORY_COLORS[r.category] }} />
            <span className="flex-1 truncate text-muted">{r.label}</span>
            <span className="tabular text-xs text-subtle">{total ? Math.round((r.monthlyCents / total) * 100) : 0}%</span>
            <span className="tabular w-20 text-right">{f.money(r.monthlyCents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HorizontalBars({ rows }: { rows: { label: string; cents: number; color?: string; onClick?: () => void }[] }) {
  const f = useFormat();
  const max = Math.max(1, ...rows.map((r) => r.cents));
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={i}>
          <button onClick={r.onClick} disabled={!r.onClick} className="w-full cursor-pointer text-left disabled:cursor-default">
            <div className="mb-1 flex justify-between text-sm">
              <span className="truncate text-muted">{r.label}</span>
              <span className="tabular">{f.money(r.cents)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${(r.cents / max) * 100}%`, background: r.color ?? ACCENT }} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
