// The dashboard model the store holds.
export type Agg = "sum" | "avg" | "min" | "max" | "count";
export type ChartType = "table" | "bar" | "line" | "dot" | "area" | "donut";
export type Level = "dashboard" | "page" | "widget";

export type Filter =
  | { id: string; fieldId: string; kind: "values"; values: string[] }
  | { id: string; fieldId: string; kind: "range"; op: ">" | "<"; value: number | null }
  | { id: string; fieldId: string; kind: "date"; from: string | null; to: string | null }
  | { id: string; fieldId: string; kind: "expr"; enabled: boolean };

export type ValueRef = { fieldId: string; agg: Agg };

export type Widget = {
  id: string;
  chart: ChartType;
  rows: string[];
  split: string | null;
  values: ValueRef[];
  filters: Filter[];
  avgLine: boolean;
  totalRow: boolean;
};

export type Page = { id: string; title: string; widgets: Widget[]; filters: Filter[]; layout: "grid" | "stack" | "feature" };

export type Dashboard = { title: string; pages: Page[]; filters: Filter[] };
