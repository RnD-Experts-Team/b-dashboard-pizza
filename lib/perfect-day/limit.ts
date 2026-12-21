/* ────────────────────────────────────────────────────────────────────────── */
/*  "Yesterday's number missed its limit" (pos_limit): how a metric's number  */
/*  and its limit read, the same in setup and on the store's task. Pure.      */
/*  Contract: perfect-day-notes/YESTERDAY-LIMITS-CONTRACT.md.                 */
/* ────────────────────────────────────────────────────────────────────────── */

export type LimitUnit = "money" | "percent" | "count";
export type LimitComparisonKind = "above" | "below" | "either_way";

const PERCENT_DIGITS = 1;
const MONEY_DIGITS = 2;

const toNumber = (value: number | string | null | undefined): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** "-$12.40", "4.5%", "7": a metric's number in its unit. */
export function formatMetricValue(value: number | string | null | undefined, unit: LimitUnit, locale: string): string {
  const n = toNumber(value);
  if (n === null) return "—";
  const formats: Record<LimitUnit, () => string> = {
    money: () => new Intl.NumberFormat(locale, { style: "currency", currency: "USD", minimumFractionDigits: MONEY_DIGITS, maximumFractionDigits: MONEY_DIGITS }).format(n),
    percent: () => `${new Intl.NumberFormat(locale, { maximumFractionDigits: PERCENT_DIGITS }).format(n)}%`,
    count: () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n),
  };
  return formats[unit]();
}

/** The limit as it reads: "±$5.00" when either way counts, else the plain number ("$40.00", "85%"). */
export function formatLimit(limit: number | string | null | undefined, unit: LimitUnit, comparison: LimitComparisonKind, locale: string): string {
  const n = toNumber(limit);
  if (n === null) return "—";
  const plain = formatMetricValue(comparison === "either_way" ? Math.abs(n) : n, unit, locale);
  return comparison === "either_way" ? `±${plain}` : plain;
}

/** Whether a number misses the limit: the same rule the engine uses (the engine has the last word). */
export function missesLimit(value: number | string | null | undefined, limit: number | string | null | undefined, comparison: LimitComparisonKind): boolean {
  const v = toNumber(value);
  const l = toNumber(limit);
  if (v === null || l === null) return false;
  const rules: Record<LimitComparisonKind, () => boolean> = {
    above: () => v > l,
    below: () => v < l,
    either_way: () => Math.abs(v) > Math.abs(l),
  };
  return rules[comparison]();
}

/** The symbol a unit's input shows: "$" before, "%" after, nothing for a count. */
export const UNIT_AFFIX: Record<LimitUnit, { before: string; after: string }> = {
  money: { before: "$", after: "" },
  percent: { before: "", after: "%" },
  count: { before: "", after: "" },
};
