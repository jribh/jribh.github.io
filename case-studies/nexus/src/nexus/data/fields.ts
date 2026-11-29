// Fields, in Data panel order (data.md §3).
import { ROWS, YEARS, LOCATIONS, UNITS } from "./generator.js";

export type Unit = "usd_k" | "count" | "pct" | "none";
export type FieldKind = "date" | "text" | "number" | "expr";
export type Field = {
  id: string;
  name: string;
  kind: FieldKind;
  unit?: Unit;
  description: string;
  /** Can be grouped (rows / split). */
  group: boolean;
  /** Can be aggregated (values). */
  measure: boolean;
  /** Can be used as a filter. */
  filter: boolean;
  formula?: string;
  /** Expression flavour. */
  expr?: "measure" | "filter";
  folder?: "org";
};

export type Row = (typeof ROWS)[number] & Record<string, any>;
export { ROWS };

const text = (id: string, name: string, description: string, folder?: "org"): Field => ({ id, name, kind: "text", description, group: true, measure: false, filter: true, folder });
const num = (id: string, name: string, unit: Unit, description: string): Field => ({ id, name, kind: "number", unit, description, group: false, measure: true, filter: true });

export const FIELDS: Field[] = [
  { id: "year", name: "Date", kind: "date", description: "The date of the sale. Data runs from January 2019 to December 2026; charts group it by year.", group: true, measure: false, filter: true },
  text("continent", "Continent", "The continent where the sale was booked."),
  text("country", "Country", "The country where the sale was booked."),
  text("province", "Province", "The state or province of the booking office."),
  num("profits", "Profits", "usd_k", "Profit on the sale, in thousands of US dollars."),
  num("revenue", "Revenue", "usd_k", "Revenue from the sale, in thousands of US dollars."),
  num("sales", "Sales", "count", "Units sold. Count it to get the number of sales."),
  num("delta", "Delta", "none", "A sample metric, from 0 to 100."),
  num("omega", "Omega", "none", "A sample metric, from 50 to 100."),
  num("gamma", "Gamma", "none", "A sample metric, from 0 to 30."),
  { id: "overall_sales", name: "Overall Sales", kind: "expr", expr: "measure", unit: "count", description: "All units sold in view.", formula: "sum([Sales])", group: false, measure: true, filter: false },
  { id: "my_measure", name: "my_measure", kind: "expr", expr: "measure", unit: "pct", description: "Profit margin: profits as a share of revenue.", formula: "sum([Profits]) / sum([Revenue]) * 100", group: false, measure: true, filter: false },
  { id: "top_sales", name: "top_sales", kind: "expr", expr: "filter", unit: "none", description: "Sales of more than 40 units.", formula: "[Sales] > 40", group: false, measure: false, filter: true },
  text("location", "Location", "The city of the booking office.", "org"),
  text("business_unit", "Group", "The group that made the sale.", "org"),
  text("fund", "Fund", "The fund the group reports to.", "org"),
  text("customer", "Customer", "The company that bought.", "org"),
];

export const FIELD: Record<string, Field> = Object.fromEntries(FIELDS.map((f) => [f.id, f]));
export const fieldByName = (name: string) => FIELDS.find((f) => f.name.toLowerCase() === name.toLowerCase() || f.id === name.toLowerCase());

const uniq = (k: string) => [...new Set(ROWS.map((r: any) => r[k] as string))].sort((a, b) => a.localeCompare(b));

/** Value order (DOMAIN), used in lists, legends and time axes. */
export const DOMAIN: Record<string, string[]> = {
  year: YEARS,
  continent: ["Asia", "America", "Europe", "Oceania"],
  location: LOCATIONS.map((l: any) => l.location),
  business_unit: UNITS.map((u: any) => u.unit),
  fund: ["Alpha", "Beta", "Kappa", "Sigma"],
  country: uniq("country"),
  province: uniq("province"),
  quarter: uniq("quarter"),
  month: uniq("month"),
  day: uniq("day"),
  customer: uniq("customer"),
};

export const TIME_FIELDS = new Set(["year", "quarter", "month", "day"]);

/** Month labels read "Jan 2019"; every other value as it is. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function valueLabel(fieldId: string, v: string) {
  if (fieldId === "month") return `${MONTHS[Number(v.slice(5)) - 1]} ${v.slice(0, 4)}`;
  return v;
}

/** Min/max for number fields (field card). */
export function numberRange(id: string): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const r of ROWS as any[]) {
    if (r[id] < lo) lo = r[id];
    if (r[id] > hi) hi = r[id];
  }
  return [lo, hi];
}
