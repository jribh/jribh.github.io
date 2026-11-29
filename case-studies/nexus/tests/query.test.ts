import { describe, expect, it } from "vitest";
import { runWidget, valueList, widgetTitle } from "../src/nexus/data/query";
import { formatTick, formatValue } from "../src/nexus/data/format";
import { parse, evalGroup } from "../src/nexus/data/formula";
import type { Filter, Widget } from "../src/nexus/data/model";

const w = (p: Partial<Widget>): Widget => ({ id: "w", chart: "bar", rows: [], split: null, values: [], filters: [], avgLine: false, totalRow: false, ...p });

// The `full` preset's dashboard and page filters (demo.md §7, photos 09a/09b).
const dash: Filter[] = [
  { id: "d1", fieldId: "continent", kind: "values", values: ["Asia"] },
  { id: "d2", fieldId: "business_unit", kind: "values", values: ["Credit", "Rates", "Equities", "Commodities", "FX", "Macro"] },
];
const page: Filter[] = [
  { id: "p1", fieldId: "fund", kind: "values", values: ["Alpha", "Beta"] },
  { id: "p2", fieldId: "province", kind: "values", values: [] },
];

describe("query rules", () => {
  it("builds the hero widget title and values", () => {
    const hero = w({
      rows: ["year"],
      values: [{ fieldId: "profits", agg: "sum" }, { fieldId: "sales", agg: "count" }],
      filters: [
        { id: "a", fieldId: "year", kind: "date", from: "2019-01-01", to: "2026-12-31" },
        { id: "b", fieldId: "fund", kind: "values", values: ["Alpha"] },
        { id: "c", fieldId: "gamma", kind: "range", op: ">", value: 12 },
        { id: "d", fieldId: "top_sales", kind: "expr", enabled: true },
      ],
    });
    expect(widgetTitle(hero)).toBe("Sum (Profits), Count (Sales) compared across Date");
    const r = runWidget(hero, [], []);
    expect(r.rowCount).toBe(355);
    expect(r.categories.map((c) => c.label)).toEqual(["2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"]);
    expect(r.series[1].values).toEqual([17, 34, 35, 37, 46, 47, 65, 74]);
  });

  it("matches the table in photo 09a (Mumbai $1.7m $266k 15.4% ...)", () => {
    const table = w({
      chart: "table",
      rows: ["location"],
      values: [{ fieldId: "revenue", agg: "sum" }, { fieldId: "profits", agg: "sum" }, { fieldId: "my_measure", agg: "sum" }],
      filters: [{ id: "l", fieldId: "location", kind: "values", values: ["Delhi", "Mumbai", "Tokyo"] }],
    });
    expect(widgetTitle(table)).toBe("Sum (Revenue), Sum (Profits), my_measure compared across Location");
    const r = runWidget(table, dash, page);
    const fmt = r.categories.map((c, i) => [c.label, ...r.series.map((s) => formatValue(s.values[i], s.unit, s.value.agg))]);
    expect(fmt).toEqual([
      ["Mumbai", "$1.7m", "$266k", "15.4%"],
      ["Tokyo", "$1.7m", "$263k", "15.4%"],
      ["Delhi", "$1.7m", "$259k", "15.5%"],
    ]);
  });

  it("matches the cascaded Country list in photo 09b", () => {
    const list = valueList("country", [...dash, ...page]);
    expect(list.slice(0, 3)).toEqual([
      { value: "China", label: "China", count: 479 },
      { value: "India", label: "India", count: 474 },
      { value: "Japan", label: "Japan", count: 488 },
    ]);
    expect(list.length).toBe(9);
    expect(list.slice(3).every((i) => i.count === 0)).toBe(true);
  });

  it("matches the Location counts in photo 10a (dashboard level, nothing above)", () => {
    expect(valueList("location", []).slice(0, 8).map((i) => i.count)).toEqual([463, 489, 474, 481, 470, 502, 490, 472]);
  });

  it("gives the scripted answer's group profits", () => {
    const r = runWidget(w({ rows: ["business_unit"], values: [{ fieldId: "profits", agg: "sum" }] }), [], []);
    expect(r.categories.slice(0, 3).map((c, i) => [c.label, formatValue(r.series[0].values[i], "usd_k")])).toEqual([
      ["Macro", "$873k"],
      ["Commodities", "$871k"],
      ["Rates", "$871k"],
    ]);
  });
});

describe("formats and formulas", () => {
  it("formats values", () => {
    expect(formatValue(1196, "count", "count")).toBe("1,196");
    expect(formatValue(1234, "usd_k")).toBe("$1.2m");
    expect(formatValue(41.23, "usd_k")).toBe("$41.2k");
    expect(formatValue(-5.25, "none")).toBe("−5.3");
    expect(formatValue(null, "none")).toBe("-");
  });
  it("formats ticks", () => {
    expect(formatTick(1500, "usd_k")).toBe("$1.5m");
    expect(formatTick(500, "usd_k")).toBe("$500k");
    expect(formatTick(10000, "count")).toBe("10k");
    expect(formatTick(40, "pct")).toBe("40%");
  });
  it("respects precedence and null rules", () => {
    expect(evalGroup(parse("1 + 2 * 3"), [])).toBe(7);
    expect(evalGroup(parse("-2 * 3 > -7 and 1 < 2"), [])).toBe(true);
    expect(evalGroup(parse("1 / 0"), [])).toBe(null);
    expect(evalGroup(parse("count()"), [{}, {}])).toBe(2);
  });
});
