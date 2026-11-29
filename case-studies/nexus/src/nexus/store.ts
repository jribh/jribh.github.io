// One Zustand store per picture (demo.md §1, §7): made from a preset, adjusted once, then driven by actions.
import { createStore, type StoreApi } from "zustand/vanilla";
import { useStore } from "zustand";
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { FIELD } from "./data/fields";
import type { ChartType, Dashboard, Filter, Level, Page, Widget } from "./data/model";
import { isActive } from "./data/query";

export type Preset = "image" | "new" | "full";
export type PresentMode = "readonly" | "hidden" | "editable";
export type Search = { level: Level; ownerId: string; query: string; pickFieldId?: string | null };
export type Scene = { hoverWidgetId?: string | null; chipFilterId?: string | null; search?: Search | null; fieldTipId?: string | null };
export type Msg = { role: "user" | "ai"; text: string };

export type NxState = {
  dash: Dashboard;
  activePageId: string;
  selectedWidgetId: string | null;
  settingsOpen: boolean;
  rail: "data" | "ai" | null;
  layout: "new" | "before";
  settingsVariant: "final" | "pre-testing";
  presenting: PresentMode | null;
  /** Filter buttons appear only when needed (the `new` preset). */
  progressive: boolean;
  chat: Msg[];
  thinking: boolean;
  scene: Scene;
  edited: boolean;
  openFolders: string[];
  seq: number;
};

export type NxActions = {
  reset(p: Preset): void;
  setLayout(l: "new" | "before"): void;
  setSettingsVariant(v: "final" | "pre-testing"): void;
  openSettings(widgetId: string): void;
  closeSettings(): void;
  closeRail(): void;
  setRailTab(t: "data" | "ai"): void;
  selectWidget(id: string | null): void;
  toggleField(fieldId: string): void;
  toggleFolder(name: string): void;
  addWidget(): void;
  addPage(): void;
  setActivePage(id: string): void;
  present(m: PresentMode | null): void;
  askAI(q: string): void;
  clearChat(): void;
  setScene(s: Scene): void;
  setChart(widgetId: string, c: ChartType): void;
  removeDim(widgetId: string, kind: "row" | "split" | "value", index: number): void;
  setAnalyze(widgetId: string, key: "avgLine" | "totalRow", on: boolean): void;
  removeFilter(level: Level, ownerId: string, filterId: string): void;
  setValues(level: Level, ownerId: string, fieldId: string, values: string[]): void;
  saveDrafts(level: Level, ownerId: string, drafts: Record<string, string[]>): void;
};

export type Nx = NxState & NxActions;

// ---------- Presets ----------
const emptyWidget = (id: string): Widget => ({ id, chart: "table", rows: [], split: null, values: [], filters: [], avgLine: false, totalRow: false });

const GROUPS6 = ["Credit", "Rates", "Equities", "Commodities", "FX", "Macro"];

function heroWidget(id = "w1"): Widget {
  return {
    id,
    chart: "bar",
    rows: ["year"],
    split: null,
    values: [{ fieldId: "profits", agg: "sum" }, { fieldId: "sales", agg: "count" }],
    filters: [
      { id: `${id}f1`, fieldId: "year", kind: "date", from: "2019-01-01", to: "2026-12-31" },
      { id: `${id}f2`, fieldId: "fund", kind: "values", values: ["Alpha"] },
      { id: `${id}f3`, fieldId: "gamma", kind: "range", op: ">", value: 12 },
      { id: `${id}f4`, fieldId: "top_sales", kind: "expr", enabled: true },
    ],
    avgLine: false,
    totalRow: false,
  };
}
export const chatHubWidget = () => heroWidget("cw");

const base = (): Omit<NxState, "dash" | "activePageId"> => ({
  selectedWidgetId: null,
  settingsOpen: false,
  rail: null,
  layout: "new",
  settingsVariant: "final",
  presenting: null,
  progressive: false,
  chat: [],
  thinking: false,
  scene: {},
  edited: false,
  openFolders: [],
  seq: 100,
});

export function presetState(p: Preset): NxState {
  if (p === "image") {
    return {
      ...base(),
      dash: { title: "Sales dashboard", filters: [], pages: [{ id: "p1", title: "Page 1", layout: "grid", filters: [], widgets: [heroWidget()] }] },
      activePageId: "p1",
      selectedWidgetId: "w1",
      settingsOpen: true,
      rail: "data",
    };
  }
  if (p === "new") {
    return {
      ...base(),
      dash: { title: "Untitled dashboard", filters: [], pages: [{ id: "p1", title: "Page 1", layout: "grid", filters: [], widgets: [emptyWidget("w1")] }] },
      activePageId: "p1",
      selectedWidgetId: "w1",
      rail: "data",
      progressive: true,
    };
  }
  const page1: Page = {
    id: "p1",
    title: "Page 1",
    layout: "grid",
    filters: [
      { id: "pf1", fieldId: "fund", kind: "values", values: ["Alpha", "Beta"] },
      { id: "pf2", fieldId: "province", kind: "values", values: [] },
    ],
    widgets: [
      {
        id: "w1", chart: "bar", rows: ["year"], split: null,
        values: [{ fieldId: "profits", agg: "sum" }, { fieldId: "sales", agg: "count" }],
        filters: [
          { id: "w1f1", fieldId: "gamma", kind: "range", op: ">", value: 12 },
          { id: "w1f2", fieldId: "top_sales", kind: "expr", enabled: true },
        ],
        avgLine: false, totalRow: false,
      },
      {
        id: "w2", chart: "bar", rows: ["country"], split: null, values: [{ fieldId: "revenue", agg: "sum" }],
        filters: [{ id: "w2f1", fieldId: "country", kind: "values", values: ["India", "Japan"] }],
        avgLine: false, totalRow: false,
      },
      { id: "w3", chart: "line", rows: ["year"], split: null, values: [{ fieldId: "sales", agg: "sum" }], filters: [], avgLine: false, totalRow: false },
      {
        id: "w4", chart: "table", rows: ["location"], split: null,
        values: [{ fieldId: "revenue", agg: "sum" }, { fieldId: "profits", agg: "sum" }, { fieldId: "my_measure", agg: "sum" }],
        filters: [
          { id: "w4f1", fieldId: "location", kind: "values", values: ["Delhi", "Mumbai", "Tokyo"] },
          { id: "w4f2", fieldId: "customer", kind: "values", values: [] },
        ],
        avgLine: false, totalRow: false,
      },
    ],
  };
  const page2: Page = {
    id: "p2", title: "Page 2", layout: "grid", filters: [],
    widgets: [
      { id: "w5", chart: "bar", rows: ["business_unit"], split: null, values: [{ fieldId: "profits", agg: "sum" }], filters: [], avgLine: false, totalRow: false },
      { id: "w6", chart: "bar", rows: ["continent"], split: null, values: [{ fieldId: "revenue", agg: "sum" }], filters: [], avgLine: false, totalRow: false },
    ],
  };
  return {
    ...base(),
    dash: {
      title: "Sales dashboard",
      filters: [
        { id: "df1", fieldId: "continent", kind: "values", values: ["Asia"] },
        { id: "df2", fieldId: "business_unit", kind: "values", values: GROUPS6 },
      ],
      pages: [page1, page2],
    },
    activePageId: "p1",
  };
}

// ---------- Helpers ----------
export const activePage = (s: NxState) => s.dash.pages.find((p) => p.id === s.activePageId)!;
export const findWidget = (s: NxState, id: string | null) => {
  if (!id) return null;
  for (const p of s.dash.pages) for (const w of p.widgets) if (w.id === id) return w;
  return null;
};
export const pageOfWidget = (s: NxState, id: string) => s.dash.pages.find((p) => p.widgets.some((w) => w.id === id))!;

/** Filters that own a level: the dashboard, a page or a widget. */
export function levelFilters(s: NxState, level: Level, ownerId: string): Filter[] {
  if (level === "dashboard") return s.dash.filters;
  if (level === "page") return s.dash.pages.find((p) => p.id === ownerId)?.filters ?? [];
  return findWidget(s, ownerId)?.filters ?? [];
}
/** Filters at the levels above (for cascaded counts). */
export function filtersAbove(s: NxState, level: Level, ownerId: string): Filter[] {
  if (level === "dashboard") return [];
  if (level === "page") return s.dash.filters;
  return [...s.dash.filters, ...pageOfWidget(s, ownerId).filters];
}
export const activeCount = (fs: Filter[]) => fs.filter(isActive).length;

function mapWidget(s: NxState, id: string, f: (w: Widget) => Widget): Dashboard {
  return { ...s.dash, pages: s.dash.pages.map((p) => ({ ...p, widgets: p.widgets.map((w) => (w.id === id ? f(w) : w)) })) };
}
function mapLevel(s: NxState, level: Level, ownerId: string, f: (fs: Filter[]) => Filter[]): Dashboard {
  if (level === "dashboard") return { ...s.dash, filters: f(s.dash.filters) };
  if (level === "page") return { ...s.dash, pages: s.dash.pages.map((p) => (p.id === ownerId ? { ...p, filters: f(p.filters) } : p)) };
  return mapWidget(s, ownerId, (w) => ({ ...w, filters: f(w.filters) }));
}

/** The scripted AI answer (demo.md §6). Fixed text. */
export const AI_ANSWER: Record<string, string> = {
  "Which group has the highest profits?": "Macro has the highest Sum (Profits) of any group: $873k. Next are Commodities ($871k) and Rates ($871k).",
};

// ---------- Store ----------
export type NxStore = StoreApi<Nx>;

export function makeStore(preset: Preset): NxStore {
  let aiTimer: ReturnType<typeof setTimeout> | undefined;
  return createStore<Nx>()((set, get) => ({
    ...presetState(preset),
    reset: (p) => { clearTimeout(aiTimer); set(presetState(p)); },
    setLayout: (layout) => set({ layout }),
    setSettingsVariant: (settingsVariant) => set({ settingsVariant }),
    openSettings: (id) => set({ selectedWidgetId: id, settingsOpen: true }),
    closeSettings: () => set({ settingsOpen: false }),
    closeRail: () => set({ rail: null }),
    setRailTab: (rail) => set({ rail }),
    selectWidget: (id) => set({ selectedWidgetId: id }),
    toggleFolder: (name) => set((s) => ({ openFolders: s.openFolders.includes(name) ? s.openFolders.filter((n) => n !== name) : [...s.openFolders, name] })),
    toggleField: (fieldId) => {
      const s = get();
      const w = findWidget(s, s.selectedWidgetId);
      if (!w) return;
      const f = FIELD[fieldId];
      const used = w.rows.includes(fieldId) || w.split === fieldId || w.values.some((v) => v.fieldId === fieldId) || w.filters.some((x) => x.fieldId === fieldId && f.expr === "filter");
      set({
        edited: true,
        dash: mapWidget(s, w.id, (w) => {
          if (used) {
            return {
              ...w,
              rows: w.rows.filter((r) => r !== fieldId),
              split: w.split === fieldId ? null : w.split,
              values: w.values.filter((v) => v.fieldId !== fieldId),
              filters: f.expr === "filter" ? w.filters.filter((x) => x.fieldId !== fieldId) : w.filters,
            };
          }
          // An empty widget shows Table (08-phase1); its first fields turn it into a bar chart (08-phase2).
          if (w.rows.length + w.values.length === 0 && w.chart === "table") w = { ...w, chart: "bar" };
          if (f.group) return { ...w, rows: [...w.rows, fieldId] };
          if (f.expr === "filter") return { ...w, filters: [...w.filters, { id: `f${s.seq}`, fieldId, kind: "expr", enabled: true }] };
          return { ...w, values: [...w.values, { fieldId, agg: fieldId === "sales" ? "count" : "sum" }] };
        }),
        seq: s.seq + 1,
      });
    },
    addWidget: () => {
      const s = get();
      const id = `w${s.seq}`;
      set({
        edited: true,
        seq: s.seq + 1,
        selectedWidgetId: id,
        dash: { ...s.dash, pages: s.dash.pages.map((p) => (p.id === s.activePageId ? { ...p, widgets: [...p.widgets, emptyWidget(id)] } : p)) },
      });
    },
    addPage: () => {
      const s = get();
      const pid = `p${s.seq}`;
      const wid = `w${s.seq + 1}`;
      set({
        edited: true,
        seq: s.seq + 2,
        activePageId: pid,
        selectedWidgetId: wid,
        dash: { ...s.dash, pages: [...s.dash.pages, { id: pid, title: `Page ${s.dash.pages.length + 1}`, layout: "grid", filters: [], widgets: [emptyWidget(wid)] }] },
      });
    },
    setActivePage: (id) => set((s) => (s.activePageId === id ? {} : { activePageId: id, selectedWidgetId: null, settingsOpen: false })),
    present: (m) => set(m ? { presenting: m, settingsOpen: false } : { presenting: null }),
    askAI: (q) => {
      clearTimeout(aiTimer);
      set((s) => ({ rail: "ai", thinking: true, chat: [...s.chat, { role: "user", text: q }] }));
      aiTimer = setTimeout(() => {
        set((s) => ({ thinking: false, chat: [...s.chat, { role: "ai", text: AI_ANSWER[q] ?? "" }] }));
      }, 700);
    },
    clearChat: () => { clearTimeout(aiTimer); set({ chat: [], thinking: false }); },
    setScene: (scene) => set({ scene }),
    setChart: (id, chart) => set((s) => ({ edited: true, dash: mapWidget(s, id, (w) => ({ ...w, chart })) })),
    removeDim: (id, kind, i) =>
      set((s) => ({
        edited: true,
        dash: mapWidget(s, id, (w) =>
          kind === "row" ? { ...w, rows: w.rows.filter((_, j) => j !== i) } : kind === "split" ? { ...w, split: null } : { ...w, values: w.values.filter((_, j) => j !== i) },
        ),
      })),
    setAnalyze: (id, key, on) => set((s) => ({ edited: true, dash: mapWidget(s, id, (w) => ({ ...w, [key]: on })) })),
    removeFilter: (level, owner, fid) => set((s) => ({ edited: true, dash: mapLevel(s, level, owner, (fs) => fs.filter((f) => f.id !== fid)) })),
    setValues: (level, owner, fieldId, values) =>
      set((s) => ({ edited: true, dash: mapLevel(s, level, owner, (fs) => fs.map((f) => (f.fieldId === fieldId && f.kind === "values" ? { ...f, values } : f))) })),
    saveDrafts: (level, owner, drafts) =>
      set((s) => {
        let seq = s.seq;
        const dash = mapLevel(s, level, owner, (fs) => {
          let out = fs.map((f) => (f.kind === "values" && f.fieldId in drafts ? { ...f, values: drafts[f.fieldId] } : f));
          for (const [fieldId, values] of Object.entries(drafts)) {
            if (!out.some((f) => f.fieldId === fieldId) && values.length) out = [...out, { id: `f${seq++}`, fieldId, kind: "values", values }];
          }
          return out;
        });
        return { edited: true, dash, seq };
      }),
  }));
}

export const StoreCtx = createContext<NxStore | null>(null);
export function useNx<T>(sel: (s: Nx) => T): T {
  return useStore(useContext(StoreCtx)!, sel);
}
export const useNxApi = () => useContext(StoreCtx)!;
