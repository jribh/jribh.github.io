// Number formats (data.md §5). en-US grouping; minus sign U+2212; missing values "-".
import type { Unit } from "./fields";

const MINUS = "−";
const grp = (v: number, d: number) => Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const sign = (v: number) => (v < 0 ? MINUS : "");

export function formatValue(v: number | null | undefined, unit: Unit | undefined, agg?: string, decimals?: number): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "-";
  const s = sign(v);
  const a = Math.abs(v);
  if (agg === "count") return s + grp(Math.round(a), 0);
  if (decimals !== undefined) {
    if (unit === "usd_k") return `${s}$${grp(a, decimals)}k`;
    if (unit === "pct") return `${s}${grp(a, decimals)}%`;
    return s + grp(a, decimals);
  }
  switch (unit) {
    case "usd_k":
      if (a >= 1000) return `${s}$${grp(a / 1000, 1)}m`;
      if (a >= 100) return `${s}$${grp(a, 0)}k`;
      return `${s}$${grp(a, 1)}k`;
    case "pct":
      return `${s}${grp(a, 1)}%`;
    case "count":
      return s + grp(a, 0);
    default:
      return s + (Number.isInteger(a) || a >= 100 ? grp(a, 0) : grp(a, 1));
  }
}

const trim = (n: number) => (Number.isInteger(Math.round(n * 10) / 10) && Math.abs(n - Math.round(n)) < 1e-9 ? String(Math.round(n)) : (Math.round(n * 10) / 10).toFixed(1));

/** Axis ticks: $1.5m / $500k for usd_k, 40% for pct, 1.2k for 1,000 or more. */
export function formatTick(v: number, unit: Unit | undefined): string {
  const s = sign(v);
  const a = Math.abs(v);
  if (unit === "usd_k") return a >= 1000 ? `${s}$${trim(a / 1000)}m` : `${s}$${trim(a)}k`;
  if (unit === "pct") return `${s}${trim(a)}%`;
  if (a >= 1000) return `${s}${trim(a / 1000)}k`;
  return s + trim(a);
}
