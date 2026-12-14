// The shell (nexus_ui.md §3, §7, §9): redesigned layout, the old "before" layout and presentation modes.
import { useMemo, useRef } from "preact/hooks";
import clsx from "clsx";
import { ChevronDown, Columns2, EllipsisVertical, Plus, RotateCcw, RotateCw, X } from "lucide-react";
import { FIELD } from "../data/fields";
import type { Level } from "../data/model";
import { activeCount, findWidget, levelFilters, useNx, useNxApi } from "../store";
import { ChipRow, FilterChip, LevelFilterButton } from "./filters";
import { CHART_LABEL, CHART_ORDER, ChartIcon, Diamond, DownTri, OldLogo, Sparkle } from "./icons";
import { AskAIPanel, ChartStrip, DataPanel, PanelFrame, Rail, SettingsPanel } from "./panels";
import { Button, SectionLabel, Switch } from "./primitives";
import { Canvas } from "./widget";
import { Grip } from "./icons";

export function HostBar({ old }: { old?: boolean }) {
  const chip = "flex h-8 items-center gap-1.5 px-3 text-[13px] font-bold";
  return (
    <div class={clsx("relative flex h-[54px] shrink-0 items-center px-[18px] text-nx-ink-fg", old ? "bg-nx-ink" : "bg-nx-host")} data-layer="host-bar">
      <Diamond size={26} />
      <div class="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 gap-1">
        <span class={clsx(chip, "bg-nx-ink-fg", old ? "text-nx-fg" : "text-nx-host")}>Nexus</span>
        <span class={chip}>Reports <DownTri /></span>
        <span class={chip}>Library</span>
        <span class={chip}>More <DownTri /></span>
      </div>
      <div class="ml-auto flex gap-3">
        <span class="size-[25px] rounded-full border-2 border-nx-ink-fg" />
        <span class="size-[25px] rounded-full border-2 border-nx-ink-fg" />
        <span class="size-[25px] rounded-full bg-nx-ink-fg" />
      </div>
    </div>
  );
}

function FilterArea({ level, ownerId, show }: { level: Level; ownerId: string; show: boolean }) {
  const presenting = useNx((s) => s.presenting);
  const dash = useNx((s) => s.dash);
  const api = useNxApi();
  const filters = useMemo(() => levelFilters(api.getState(), level, ownerId), [dash, level, ownerId]);
  if (!show || presenting === "hidden") return <div class="flex-1" />;
  const shown = presenting === "readonly" ? filters.filter((f) => !(f.kind === "values" && f.values.length === 0)) : filters;
  return (
    <div class="flex min-w-0 flex-1 items-center gap-2">
      {presenting !== "readonly" && <LevelFilterButton level={level} ownerId={ownerId} />}
      {shown.length > 0 && <ChipRow filters={shown} level={level} ownerId={ownerId} editable={presenting !== "readonly"} />}
    </div>
  );
}

function TopBar() {
  const api = useNxApi();
  const s = useNx((s) => s);
  const show = !s.progressive || s.dash.pages.length > 1 || s.dash.filters.length > 0;
  return (
    <div class="flex h-12 shrink-0 items-center gap-4 border-b border-nx-line bg-nx-surface pr-3 pl-[21px]" data-layer="top-bar">
      <div class="flex h-8 shrink-0 items-center gap-2 text-[13px] font-semibold">Default view <DownTri /></div>
      <FilterArea level="dashboard" ownerId="dash" show={show} />
      {s.presenting ? (
        <Button variant="ink" size="sm" onClick={() => api.getState().present(null)}>Exit presenting</Button>
      ) : (
        <div class="flex shrink-0 items-center gap-1">
          <Button size="icon" aria-label="Undo" disabled={!s.edited}><RotateCcw size={16} strokeWidth={2.2} /></Button>
          <Button size="icon" aria-label="Redo" disabled><RotateCw size={16} strokeWidth={2.2} /></Button>
          <Button size="icon" aria-label="More dashboard actions"><EllipsisVertical size={16} strokeWidth={2.2} /></Button>
        </div>
      )}
    </div>
  );
}

function PageRow() {
  const api = useNxApi();
  const page = useNx((s) => s.dash.pages.find((p) => p.id === s.activePageId)!);
  const progressive = useNx((s) => s.progressive);
  const presenting = useNx((s) => s.presenting);
  const show = !progressive || page.widgets.length > 1 || page.filters.length > 0;
  return (
    <div class="flex h-[47px] shrink-0 items-center gap-2 px-[21px]" data-layer="page-row">
      <h2 class="shrink-0 text-[17px] font-bold">{page.title}</h2>
      <FilterArea level="page" ownerId={page.id} show={show} />
      {!presenting && (
        <div class="flex shrink-0 items-center gap-2">
          {page.widgets.length > 1 && <Button size="icon" aria-label="Arrange charts"><Columns2 size={16} strokeWidth={2} /></Button>}
          <Button variant="outline" size="sm" onClick={() => api.getState().addWidget()}><Plus size={14} strokeWidth={2.4} />New chart</Button>
        </div>
      )}
    </div>
  );
}

function PageTabs() {
  const api = useNxApi();
  const pages = useNx((s) => s.dash.pages);
  const active = useNx((s) => s.activePageId);
  const presenting = useNx((s) => s.presenting);
  return (
    <div class="flex h-[43px] shrink-0 items-stretch gap-3 border-t border-nx-line bg-nx-tab-bar pr-3 pl-[21px]" data-layer="page-tabs">
      {pages.map((p) => (
        <div key={p.id} class="nx-tab flex items-center gap-1.5 border-t-[3px]" data-active={p.id === active ? "" : undefined} style={{ borderTopColor: p.id === active ? "#d8132a" : "transparent" }}>
          <button type="button" onClick={() => api.getState().setActivePage(p.id)} class={clsx("text-[13px]", p.id === active ? "font-bold" : "font-medium opacity-80 hover:opacity-100")}>{p.title}</button>
          {!presenting && (
            <span class="nx-tab-x flex size-4 items-center justify-center text-nx-fg-3 hover:text-nx-fg" aria-hidden="true"><X size={12} strokeWidth={2.2} /></span>
          )}
        </div>
      ))}
      {!presenting && (
        <button type="button" aria-label="New page" onClick={() => api.getState().addPage()} class="flex size-6 items-center justify-center self-center transition-colors hover:bg-nx-surface-2">
          <Plus size={16} strokeWidth={2.4} />
        </button>
      )}
    </div>
  );
}

/** The redesigned layout. */
function NewLayout() {
  const settingsOpen = useNx((s) => s.settingsOpen);
  const sel = useNx((s) => s.selectedWidgetId);
  const rail = useNx((s) => s.rail);
  const presenting = useNx((s) => s.presenting);
  return (
    <div class="flex h-full flex-col">
      <HostBar />
      <TopBar />
      <div class="flex min-h-0 flex-1">
        <div class="flex min-w-0 flex-1 flex-col">
          <PageRow />
          <Canvas />
        </div>
        {!presenting && settingsOpen && sel && <SettingsPanel />}
        {!presenting && rail === "data" && <DataPanel />}
        {!presenting && rail === "ai" && <AskAIPanel />}
        {!presenting && <Rail />}
      </div>
      <PageTabs />
    </div>
  );
}

// ---------- Before layout (§7) ----------
function OldTopBar() {
  const api = useNxApi();
  return (
    <div class="flex h-12 shrink-0 items-center gap-4 border-b border-nx-line bg-nx-surface pr-3 pl-4" data-layer="top-bar">
      <div class="flex items-center gap-1.5"><OldLogo /><span class="text-[14px] font-bold tracking-[-0.01em]">Nexus</span></div>
      <div class="flex h-[33px] border-[1.5px] border-nx-line-strong">
        <div class="flex w-[162px] items-center justify-between px-3 text-[13px] font-medium">Default view <DownTri /></div>
        <div class="flex w-[34px] items-center justify-center border-l-[1.5px] border-nx-line-strong text-[13px] font-bold">···</div>
      </div>
      <div class="flex flex-1 justify-center">
        <div class="flex h-[33px] w-full max-w-[380px] items-center gap-2 border-[1.5px] border-nx-line-strong px-2.5">
          <Sparkle size={16} class="shrink-0 text-nx-ink" />
          <input readOnly class="min-w-0 flex-1 text-[12px]" placeholder="Try “Revenue by country as a bar chart”" />
        </div>
      </div>
      <label class="flex items-center gap-2 text-[12px] font-semibold"><Switch on disabled label="Auto update" />Auto update</label>
      <Button variant="outline" size="sm" disabled>Apply changes</Button>
      <Button variant="ink" size="sm" onClick={() => api.getState().addWidget()}><Plus size={14} strokeWidth={2.4} />New Chart</Button>
    </div>
  );
}

function ConfigurePanel() {
  const api = useNxApi();
  const sel = useNx((s) => s.selectedWidgetId);
  const dash = useNx((s) => s.dash);
  const w = useMemo(() => findWidget(api.getState(), sel), [dash, sel]);
  const hint = (t: string) => <div class="border-[1.5px] border-dashed border-nx-line px-2.5 py-1.5 text-[12px] text-nx-fg-3">{t}</div>;
  const pill = (content: any, key: string) => (
    <div key={key} class="flex h-[29px] items-center gap-2 border-l-[3px] border-nx-ink bg-nx-surface-2 pr-1 pl-2 text-[13px]">
      <Grip w={8} h={12} class="text-nx-line" />
      <span class="truncate">{content}</span>
    </div>
  );
  const sec = (label: string, n: number, body: any) => (
    <div class="px-4">
      <div class="flex h-6 items-center"><SectionLabel>{label}</SectionLabel>{n > 0 && <span class="ml-1 text-[11px] font-bold tracking-[0.1em]">({n})</span>}<Plus size={14} strokeWidth={2.2} class="ml-auto" /></div>
      <div class="flex flex-col gap-2 pt-1 pb-2.5">{body}</div>
    </div>
  );
  return (
    <PanelFrame title="Configure" width={205} old>
      {w ? (
        <div class="flex min-h-0 flex-1 flex-col" data-layer="configure-panel">
          <ChartStrip widget={w} />
          <div class="mx-4 flex h-9 gap-3.5 border-b border-nx-line text-[13px]">
            <span class="-mb-px flex items-center border-b-[3px] border-nx-ink font-semibold">Visualize</span>
            <span class="flex items-center font-medium">Format</span>
            <span class="flex items-center font-medium">Analyze</span>
          </div>
          <div class="nx-scroll min-h-0 flex-1 overflow-y-auto pt-3">
            {sec("Row groups", w.rows.length, w.rows.length ? w.rows.map((r) => pill(FIELD[r].name, r)) : hint("Enter groupables"))}
            {sec("Column groups", w.split ? 1 : 0, w.split ? pill(FIELD[w.split].name, "s") : hint("Enter groupables"))}
            {sec("Values", w.values.length, w.values.length ? w.values.map((v, i) => pill(<><b class="font-bold">{FIELD[v.fieldId].name}</b> · {v.agg === "count" ? "Count" : "Sum"}</>, `${i}`)) : hint("Enter aggregatables"))}
          </div>
        </div>
      ) : (
        <div class="p-4 text-[12px] text-nx-fg-3">Select a chart to configure it.</div>
      )}
    </PanelFrame>
  );
}

function FilterGroup({ level, ownerId, label, none }: { level: Level; ownerId: string; label: string; none?: boolean }) {
  const api = useNxApi();
  const dash = useNx((s) => s.dash);
  const filters = useMemo(() => (none ? [] : levelFilters(api.getState(), level, ownerId)), [dash, level, ownerId, none]);
  const n = activeCount(filters);
  return (
    <div class="border-b border-nx-line px-4 pt-2.5 pb-3">
      <div class="pb-2"><SectionLabel>{label}</SectionLabel>{n > 0 && <span class="ml-1 text-[11px] font-bold">({n})</span>}</div>
      {none ? (
        <div class="text-[12px] text-nx-fg-3">Select a chart to see its filters.</div>
      ) : (
        <>
          <LevelFilterButton level={level} ownerId={ownerId} trigger={(open, ref) => (
            <button ref={ref} type="button" onClick={(e) => { e.stopPropagation(); open(); }} class="flex h-8 w-full items-center border-[1.5px] border-nx-line-strong px-2.5 text-left text-[12px] text-nx-fg-3 transition-colors hover:bg-nx-surface-2">
              Select Filters<ChevronDown size={14} class="ml-auto text-nx-fg" />
            </button>
          )} />
          {filters.length > 0 && <div class="mt-2 flex flex-col gap-1.5">{filters.map((f) => <FilterChip key={f.id} filter={f} level={level} ownerId={ownerId} wide />)}</div>}
        </>
      )}
    </div>
  );
}

function FilterPanel() {
  const sel = useNx((s) => s.selectedWidgetId);
  const pageId = useNx((s) => s.activePageId);
  return (
    <PanelFrame title="Filter" width={205} old>
      <div class="nx-scroll min-h-0 flex-1 overflow-y-auto" data-layer="filter-panel">
        <FilterGroup level="dashboard" ownerId="dash" label="Dashboard filters" />
        <FilterGroup level="page" ownerId={pageId} label="Page filters" />
        <FilterGroup level="widget" ownerId={sel ?? ""} label="Chart filters" none={!sel} />
      </div>
    </PanelFrame>
  );
}

function BeforeLayout() {
  return (
    <div class="flex h-full flex-col">
      <HostBar old />
      <OldTopBar />
      <div class="flex min-h-0 flex-1">
        <DataPanel old />
        <ConfigurePanel />
        <FilterPanel />
        <div class="flex min-w-0 flex-1 flex-col"><Canvas /></div>
      </div>
      <PageTabs />
    </div>
  );
}

export function NexusApp() {
  const layout = useNx((s) => s.layout);
  return layout === "before" ? <BeforeLayout /> : <NewLayout />;
}

export { CHART_LABEL, CHART_ORDER, ChartIcon };
