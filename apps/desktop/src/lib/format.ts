import { diffDays, formatMoney, INTERVAL_PRESETS, type Category, type Subscription } from "@subzero/core";
import { useApp } from "./app-state";
import { useI18n } from "./i18n";

export const CATEGORY_COLORS: Record<Category, string> = {
  entertainment: "#22d3ee",
  music: "#34d399",
  software: "#a78bfa",
  cloud: "#60a5fa",
  gaming: "#f472b6",
  productivity: "#fbbf24",
  ai: "#2dd4bf",
  other: "#94a3b8",
};

export function useFormat() {
  const { t, locale } = useI18n();
  const { settings, today } = useApp();
  const currency = settings.currency;
  return {
    currency,
    money: (cents: number, cur = currency) => formatMoney(cents, cur, locale),
    date: (iso: string, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "numeric" }) =>
      new Date(`${iso}T12:00:00`).toLocaleDateString(locale, opts),
    month: (yyyyMm: string, long = false) => new Date(`${yyyyMm}-15T12:00:00`).toLocaleDateString(locale, { month: long ? "long" : "short", year: long ? "numeric" : "2-digit" }),
    dateTime: (iso: string) => new Date(iso).toLocaleString(locale, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
    relative: (iso: string) => {
      const d = diffDays(today, iso);
      return d === 0 ? t("common.today") : d === 1 ? t("common.tomorrow") : t("common.inDays", { n: d });
    },
    interval: (s: Pick<Subscription, "intervalUnit" | "intervalCount">) => {
      const preset = Object.entries(INTERVAL_PRESETS).find(([, p]) => p.unit === s.intervalUnit && p.count === s.intervalCount)?.[0];
      return preset ? t(`interval.${preset}` as "interval.monthly") : t("interval.every", { n: s.intervalCount, unit: t(`unit.${s.intervalUnit}`) });
    },
  };
}

export function greetingKey(): "greeting.morning" | "greeting.day" | "greeting.evening" {
  const h = new Date().getHours();
  return h < 11 ? "greeting.morning" : h < 18 ? "greeting.day" : "greeting.evening";
}
