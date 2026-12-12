// All billing dates are calendar dates ("YYYY-MM-DD") without a time of day.
// Arithmetic runs on UTC day numbers, so time zones and DST can never shift a date.

export type ISODate = string;

const DAY_MS = 86_400_000;

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function parseISODate(value: ISODate): { y: number; m: number; d: number } {
  if (!isISODate(value)) throw new Error(`Invalid date: ${value}`);
  const [y, m, d] = value.split("-").map(Number);
  return { y, m, d };
}

export function formatISODate(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

export function toDayNumber(date: ISODate): number {
  const { y, m, d } = parseISODate(date);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromDayNumber(n: number): ISODate {
  const dt = new Date(n * DAY_MS);
  return formatISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromDayNumber(toDayNumber(date) + days);
}

export function diffDays(from: ISODate, to: ISODate): number {
  return toDayNumber(to) - toDayNumber(from);
}

/** Adds months, clamping to the month's last day (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(date: ISODate, months: number, preferredDay?: number): ISODate {
  const { y, m, d } = parseISODate(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return formatISODate(ny, nm, Math.min(preferredDay ?? d, daysInMonth(ny, nm)));
}

/** Today's calendar date in the given IANA time zone (default: the runtime's zone). */
export function todayISO(timeZone?: string, now: Date = new Date()): ISODate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function startOfMonth(date: ISODate): ISODate {
  return date.slice(0, 8) + "01";
}

export function endOfMonth(date: ISODate): ISODate {
  const { y, m } = parseISODate(date);
  return formatISODate(y, m, daysInMonth(y, m));
}

/** Monday-based week start. */
export function startOfWeek(date: ISODate): ISODate {
  const n = toDayNumber(date);
  const weekday = (new Date(n * DAY_MS).getUTCDay() + 6) % 7; // 0 = Monday
  return fromDayNumber(n - weekday);
}

export function monthKey(date: ISODate): string {
  return date.slice(0, 7);
}
