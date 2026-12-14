// From records to chart values (data.md §4).
import { DOMAIN, FIELD, ROWS, TIME_FIELDS, valueLabel, type Unit } from "./fields";
import { compiled, evalGroup, evalRow } from "./formula";
import type { Agg, Filter, ValueRef, Widget } from "./model";

const AGG_NAME: Record<Agg, string> = { sum: "Sum", avg: "Average", min: "Min", max: "Max", count: "Count" };

/** "Sum of Profits"; expressions keep their own name. */
export function valueLabelOf(v: ValueRef) {
  const f = FIELD[v.fieldId];
  return f.kind === "expr" ? f.name : `${AGG_NAME[v.agg]} of ${f.name}`;
}

/** Is a filter active (does it constrain anything)? */
export function isActive(f: Filter): boolean {
  switch (f.kind) {
    case "values": return f.values.length > 0;
    case "range": return f.value !== null;
    case "date": return f.from !== null || f.to !== null;
    case "expr": return f.enabled;
  }
}

export function passes(row: any, f: Filter): boolean {
  if (!isActive(f)) return true;
  switch (f.kind) {
    case "values": return f.values.includes(row[f.fieldId]);
    case "range": return f.op === ">" ? row[f.fieldId] > f.value! : row[f.fieldId] < f.value!;
    case "date": return (f.from === null || row.day >= f.from) && (f.to === null || row.day <= f.to);
    case "expr": return Boolean(evalRow(compiled(FIELD[f.fieldId].formula!), row));
  }
}

export function applyFilters(rows: readonly any[], filters: Filter[]) {
  const act = filters.filter(isActive);
  return act.length ? rows.filter((r) => act.every((f) => passes(r, f))) : (rows as any[]);
}

export function aggregate(rows: any[], v: ValueRef): number | null {
  const f = FIELD[v.fieldId];
  if (f.kind === "expr") return evalGroup(compiled(f.formula!), rows) as number | null;
  if (v.agg === "count") return rows.length;
  if (!rows.length) return null;
  let s = 0, lo = Infinity, hi = -Infinity;
  for (const r of rows) {
    const x = r[v.fieldId];
    s += x;
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  return v.agg === "sum" ? s : v.agg === "avg" ? s / rows.length : v.agg === "min" ? lo : hi;
}

export const unitOf = (v: ValueRef): Unit | undefined => (v.agg === "count" && FIELD[v.fieldId].kind !== "expr" ? "count" : FIELD[v.fieldId].unit);

export type Series = { key: string; label: string; value: ValueRef; unit: Unit | undefined; values: (number | null)[]; styleIndex: number };
export type Result = {
  categories: { key: string; label: string; parts: string[] }[];
  series: Series[];
  /** Total row: every shown record aggregated again, per value. */
  total: (number | null)[];
  timeAxis: boolean;
  rowCount: number;
  empty: boolean;
};

const order = (fieldId: string) => {
  const d = DOMAIN[fieldId];
  return d ? (a: string, b: string) => d.indexOf(a) - d.indexOf(b) : (a: string, b: string) => a.localeCompare(b);
};

/** Widget query: dashboard, page, then widget filters; group; aggregate; label; sort. */
export function runWidget(w: Widget, dashFilters: Filter[], pageFilters: Filter[], opts: { sort?: "value-desc" | "label"; top?: number } = {}): Result {
  const rows = applyFilters(applyFilters(applyFilters(ROWS as any[], dashFilters), pageFilters), w.filters);
  const timeAxis = w.rows.length > 0 && TIME_FIELDS.has(w.rows[0]);
  const groups = new Map<string, { parts: string[]; rows: any[] }>();
  if (w.rows.length === 0) {
    groups.set("", { parts: [], rows });
  } else {
    for (const r of rows) {
      const parts = w.rows.map((id) => String(r[id]));
      const key = parts.join("\u0001");
      (groups.get(key) ?? groups.set(key, { parts, rows: [] }).get(key)!).rows.push(r);
    }
  }
  let cats = [...groups.entries()].map(([key, g]) => ({ key, parts: g.parts, rows: g.rows, label: g.parts.map((p, i) => valueLabel(w.rows[i], p)).join(" · ") }));

  const series: Series[] = [];
  if (w.split && w.values.length) {
    const v = w.values[0];
    const splitVals = [...new Set(rows.map((r) => String(r[w.split!])))].sort(order(w.split));
    for (const sv of splitVals) {
      series.push({
        key: sv,
        label: splitVals.length > 1 && w.values.length > 1 ? `${sv} · ${valueLabelOf(v)}` : sv,
        value: v,
        unit: unitOf(v),
        values: cats.map((c) => aggregate(c.rows.filter((r) => String(r[w.split!]) === sv), v)),
        styleIndex: 0,
      });
    }
  } else {
    w.values.forEach((v, i) => series.push({ key: `${v.fieldId}:${v.agg}`, label: valueLabelOf(v), value: v, unit: unitOf(v), values: cats.map((c) => aggregate(c.rows, v)), styleIndex: i }));
  }

  // Sort categories.
  const idx = cats.map((_, i) => i);
  const sort = opts.sort ?? "value-desc";
  if (timeAxis || sort === "label") {
    const cmps = w.rows.map(order);
    idx.sort((a, b) => {
      for (let k = 0; k < cmps.length; k++) {
        const c = cmps[k](cats[a].parts[k], cats[b].parts[k]);
        if (c) return c;
      }
      return 0;
    });
  } else if (series.length) {
    const s0 = series[0].values;
    idx.sort((a, b) => (s0[a] === null ? 1 : s0[b] === null ? -1 : (s0[b] as number) - (s0[a] as number)));
  }
  let keep = idx;
  if (opts.top) keep = timeAxis ? idx.slice(-opts.top) : idx.slice(0, opts.top);
  cats = keep.map((i) => cats[i]);
  for (const s of series) s.values = keep.map((i) => s.values[i]);

  return {
    categories: cats.map(({ key, label, parts }) => ({ key, label, parts })),
    series,
    total: w.values.map((v) => aggregate(rows, v)),
    timeAxis,
    rowCount: rows.length,
    empty: rows.length === 0,
  };
}

/** "Sum of Profits, Count of Sales compared across Date" (copy deck, labels built from data). */
export function widgetTitle(w: Widget): string {
  const vals = w.values.map(valueLabelOf).join(", ");
  const dims = [...w.rows, ...(w.split ? [w.split] : [])].map((id) => FIELD[id].name).join(", ");
  if (vals && dims) return `${vals} compared across ${dims}`;
  return vals || dims;
}

/**
 * Cascaded value list: counts records after the filters at the levels above.
 * Values with a count first (value order), then zeros (value order).
 */
export function valueList(fieldId: string, above: Filter[]) {
  const rows = applyFilters(ROWS as any[], above);
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(String(r[fieldId]), (counts.get(String(r[fieldId])) ?? 0) + 1);
  const all = DOMAIN[fieldId] ?? [...new Set((ROWS as any[]).map((r) => String(r[fieldId])))].sort((a, b) => a.localeCompare(b));
  const items = all.map((v) => ({ value: v, label: valueLabel(fieldId, v), count: counts.get(v) ?? 0 }));
  return [...items.filter((i) => i.count > 0), ...items.filter((i) => i.count === 0)];
}
