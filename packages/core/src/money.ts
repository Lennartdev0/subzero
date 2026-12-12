/** Formats minor units (cents) as currency. Rounds to whole cents only here. */
export function formatMoney(cents: number, currency: string, locale = "de-DE"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(Math.round(cents) / 100);
}

/** Parses "12,99", "12.99", "1.299,00" or "1,299.00" to cents; returns null if not a valid amount. */
export function parseMoney(input: string): number | null {
  let s = input.trim().replace(/[\s€$£]/g, "");
  if (!s) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  const decimalSep = lastComma > lastDot ? "," : ".";
  const thousandSep = decimalSep === "," ? "." : ",";
  // Treat the separator as decimal only when followed by 1-2 digits.
  const decIdx = s.lastIndexOf(decimalSep);
  if (decIdx !== -1 && s.length - decIdx - 1 > 2) {
    s = s.split(decimalSep).join("");
  } else {
    s = s.split(thousandSep).join("").replace(decimalSep, ".");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export function localeFor(language: string): string {
  return language === "en" ? "en-GB" : "de-DE";
}
