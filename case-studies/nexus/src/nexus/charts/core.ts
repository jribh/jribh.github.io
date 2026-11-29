// Chart drawing rules shared by all charts (nexus_ui.md §11).
import { formatTick, formatValue } from "../data/format";
import type { Result, Series } from "../data/query";
import { DOMAIN } from "../data/fields";

export const INK = "#d8132a";
export const TINT = "#e9c9c2";
export const CANVAS = "#ece6db";
export const GRID = "#e8bbb7";

export function niceTicks(min: number, max: number, count = 4) {
  let lo = min, hi = max;
  if (lo === hi) { hi = lo === 0 ? 1 : lo + Math.abs(lo) * 0.5; lo = lo === 0 ? 0 : lo - Math.abs(lo) * 0.5; }
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const err = raw / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const start = Math.floor(lo / step) * step, end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number((Math.round(v / step) * step).toPrecision(12)));
  return ticks;
}
export const tickCount = (length: number, spacing: number) => Math.max(2, Math.min(5, Math.floor(length / spacing)));

let ctx: CanvasRenderingContext2D | null = null;
/** Text measured on a canvas in Archivo at the given size. */
export function textWidth(s: string, size: number, weight = 400) {
  if (typeof document === "undefined") return s.length * size * 0.55;
  ctx ??= document.createElement("canvas").getContext("2d");
  ctx!.font = `${weight} ${size}px 'Archivo Variable', Archivo, sans-serif`;
  return ctx!.measureText(s).width;
}

/** Series style 0-3: solid, tint + outline, hatch + outline, canvas + outline. */
export type Style = 0 | 1 | 2 | 3;
export const DASH = ["", "6 4", "1.5 3.5", "9 3 2 3"];
export function fillOf(style: Style, hatchId: string) {
  return style === 0 ? INK : style === 1 ? TINT : style === 2 ? `url(#${hatchId})` : CANVAS;
}
export const outlined = (s: Style) => s !== 0;

export type Plotted = { label: string; values: (number | null)[]; style: Style; unit: Series["unit"]; agg: string };

/**
 * Assign styles (nexus_ui §11): without a split the first 4 values get styles 1-4; with a split one series per
 * split value (kept positions if 4 or fewer values in the domain, else rank by size); more than 4 → 3 + "Other (n)".
 */
export function plotted(r: Result, chart: string, split: string | null): Plotted[] {
  let ss = r.series;
  if (!split) {
    if (chart !== "bar" && chart !== "table" && ss.length) ss = ss.filter((s) => s.unit === ss[0].unit);
    return ss.slice(0, 4).map((s, i) => ({ label: s.label, values: s.values, style: i as Style, unit: s.unit, agg: s.value.agg }));
  }
  const dom = DOMAIN[split] ?? ss.map((s) => s.key);
  const size = (s: Series) => s.values.reduce<number>((a, v) => a + Math.abs(v ?? 0), 0);
  if (dom.length <= 4) return ss.map((s) => ({ label: s.label, values: s.values, style: dom.indexOf(s.key) as Style, unit: s.unit, agg: s.value.agg }));
  const ranked = [...ss].sort((a, b) => size(b) - size(a));
  if (ranked.length <= 4) return ranked.map((s, i) => ({ label: s.label, values: s.values, style: i as Style, unit: s.unit, agg: s.value.agg }));
  const top = ranked.slice(0, 3);
  const rest = ranked.slice(3);
  const other = r.categories.map((_, i) => rest.reduce<number | null>((a, s) => (s.values[i] === null ? a : (a ?? 0) + (s.values[i] as number)), null));
  return [
    ...top.map((s, i) => ({ label: s.label, values: s.values, style: i as Style, unit: s.unit, agg: s.value.agg })),
    { label: `Other (${rest.length})`, values: other, style: 3 as Style, unit: rest[0].unit, agg: rest[0].value.agg },
  ];
}

export const fmtV = (p: Plotted, v: number | null) => formatValue(v, p.unit, p.agg);
export const fmtT = (p: Plotted, v: number) => formatTick(v, p.agg === "count" ? "count" : p.unit);
