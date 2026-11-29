import { describe, it, expect } from "vitest";
import { ROWS } from "../src/nexus/data/generator.js";

const r2 = (v: number) => Math.round(v * 100) / 100;
const sum = (rows: any[], k: string) => r2(rows.reduce((a, r) => a + r[k], 0));
const byKey = (rows: any[], key: string, f: (rs: any[]) => number) => {
  const m = new Map<string, any[]>();
  for (const r of rows) (m.get(r[key]) ?? m.set(r[key], []).get(r[key])!).push(r);
  return Object.fromEntries([...m].map(([k, rs]) => [k, f(rs)]));
};

describe("data.md §6 checks", () => {
  it("has 6,216 records with the stated first and last rows", () => {
    expect(ROWS.length).toBe(6216);
    expect(ROWS[0]).toMatchObject({ day: "2019-01-01", location: "Delhi", business_unit: "Equities", fund: "Beta", customer: "Siemens", profits: 1.34, revenue: 7.23, sales: 39, delta: 79.1, omega: 76.6, gamma: 18.7 });
    expect(ROWS.at(-1)).toMatchObject({ day: "2026-12-07", location: "Auckland", business_unit: "Ventures", fund: "Sigma", customer: "Tata", profits: 0.99, revenue: 7.1, sales: 56 });
  });
  it("matches the totals", () => {
    expect(sum(ROWS, "profits")).toBe(6899.63);
    expect(sum(ROWS, "revenue")).toBe(44927.36);
    expect(sum(ROWS, "sales")).toBe(217429);
  });
  it("matches records and profits per year", () => {
    expect(Object.values(byKey(ROWS, "year", (rs) => rs.length))).toEqual([348, 547, 596, 688, 784, 927, 1130, 1196]);
    expect(Object.values(byKey(ROWS, "year", (rs) => sum(rs, "profits")))).toEqual([491.93, 655.27, 444.64, 874.51, 989.4, 1127.63, 1072.34, 1243.91]);
  });
  it("matches profits per group", () => {
    expect(byKey(ROWS, "business_unit", (rs) => sum(rs, "profits"))).toEqual({ Macro: 873.23, Commodities: 870.86, Rates: 870.8, Equities: 869.54, Ventures: 863.56, FX: 857.98, Credit: 855.93, Systematic: 837.73 });
  });
  it("reproduces the hero chart (image preset filters)", () => {
    const kept = ROWS.filter((r: any) => r.day >= "2019-01-01" && r.day <= "2026-12-31" && r.fund === "Alpha" && r.gamma > 12 && r.sales > 40);
    expect(kept.length).toBe(355);
    expect(Object.values(byKey(kept, "year", (rs) => sum(rs, "profits")))).toEqual([23.13, 41.22, 26.53, 46.99, 60.85, 58.77, 61.83, 76.45]);
    expect(Object.values(byKey(kept, "year", (rs) => rs.length))).toEqual([17, 34, 35, 37, 46, 47, 65, 74]);
  });
});
