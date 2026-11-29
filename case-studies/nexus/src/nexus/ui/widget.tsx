// Canvas and widget card (nexus_ui.md §4).
import { useMemo } from "preact/hooks";
import clsx from "clsx";
import { ChevronDown, EllipsisVertical, Maximize2, SlidersHorizontal } from "lucide-react";
import type { Widget } from "../data/model";
import { runWidget, widgetTitle } from "../data/query";
import { Chart } from "../charts/Chart";
import { pageOfWidget, useNx, useNxApi } from "../store";
import { ChipRow, LevelFilterButton } from "./filters";
import { ChartIcon, EmptyPictogram, Grip, Sparkle } from "./icons";
import { Button } from "./primitives";

export function WidgetCard({ widget: w, embedded }: { widget: Widget; embedded?: boolean }) {
  const api = useNxApi();
  const dash = useNx((s) => s.dash);
  const layout = useNx((s) => s.layout);
  const presenting = useNx((s) => s.presenting);
  const selected = useNx((s) => s.selectedWidgetId === w.id);
  const sceneHover = useNx((s) => s.scene.hoverWidgetId === w.id);
  const isNew = layout === "new";
  const empty = w.rows.length + w.values.length === 0;
  const page = useMemo(() => pageOfWidget(api.getState(), w.id), [dash, w.id]);
  const result = useMemo(() => (empty ? null : runWidget(w, dash.filters, page.filters)), [w, dash.filters, page.filters, empty]);
  const title = empty ? "" : widgetTitle(w);
  const select = (e: Event) => {
    e.stopPropagation();
    if (!presenting) api.getState().selectWidget(w.id);
  };
  const chips = isNew && presenting !== "hidden" ? w.filters.filter((f) => !(presenting === "readonly" && f.kind === "values" && f.values.length === 0)) : [];
  const toolbar = isNew && (presenting === null || presenting === "editable");

  return (
    <article
      class={clsx(
        "nx-widget relative flex min-h-0 min-w-0 flex-col border-2 bg-nx-surface transition-colors",
        selected && !presenting && !embedded ? "border-nx-line-strong" : "border-nx-line hover:border-nx-line-strong",
        sceneHover && "border-nx-line-strong",
      )}
      data-hover={sceneHover ? "" : undefined}
      data-layer="widget"
      data-widget={w.id}
    >
      {toolbar && <HoverToolbar widget={w} filterOnly={presenting === "editable"} />}
      <header class="flex items-start gap-1.5 pt-3 pr-2 pb-2 pl-3">
        {!presenting && <Grip class="mt-[3px] shrink-0 cursor-grab text-nx-line" />}
        <button type="button" onClick={select} class="min-w-0 flex-1 text-left">
          <div class={clsx("truncate text-[14px] font-medium leading-snug", title ? "text-nx-fg" : "text-nx-fg-3")}>{title || (empty ? "New chart" : "Untitled chart")}</div>
        </button>
        <div class="nx-hover-only flex shrink-0 items-center" data-open={sceneHover ? "" : undefined}>
          {!empty && <Button size="icon-sm" aria-label="Ask AI about this widget"><Sparkle size={14} /></Button>}
          {!isNew && <Button size="icon-sm" aria-label="Maximize"><Maximize2 size={14} strokeWidth={2} /></Button>}
          <Button size="icon-sm" aria-label="More widget actions"><EllipsisVertical size={14} strokeWidth={2} /></Button>
        </div>
      </header>
      {chips.length > 0 && (
        <div class="flex px-4 pb-3">
          <ChipRow filters={chips} level="widget" ownerId={w.id} editable={presenting !== "readonly"} />
        </div>
      )}
      <div class="min-h-0 flex-1 px-4 pb-3" onClick={select}>
        {empty ? <EmptyWidget /> : <Chart widget={w} result={result!} />}
      </div>
    </article>
  );
}

function EmptyWidget() {
  const api = useNxApi();
  return (
    <div class="flex h-full flex-col items-center justify-center gap-3 text-center">
      <EmptyPictogram />
      <div class="text-[14px] text-nx-fg">
        Select fields from the{" "}
        <button type="button" class="font-semibold underline decoration-[1.5px] underline-offset-2" onClick={(e) => { e.stopPropagation(); api.getState().setRailTab("data"); }}>
          data panel
        </button>
      </div>
    </div>
  );
}

const Divider = () => <span class="h-7 w-[1.5px] shrink-0 bg-nx-line-strong" />;

function HoverToolbar({ widget: w, filterOnly }: { widget: Widget; filterOnly: boolean }) {
  const api = useNxApi();
  return (
    <div class="nx-hover-only absolute top-0 left-1/2 z-[2] flex -translate-x-1/2 -translate-y-1/2 items-center border-[1.5px] border-nx-line-strong bg-nx-surface shadow-nx-pop">
      {!filterOnly && (
        <>
          <Button size="sm-tight" aria-label="Chart type">
            <ChartIcon type={w.chart} size={16} />
            <ChevronDown size={12} />
          </Button>
          <Divider />
          <Button size="icon" aria-label="Widget settings" onClick={(e: Event) => { e.stopPropagation(); api.getState().openSettings(w.id); }}>
            <SlidersHorizontal size={16} />
          </Button>
          <Divider />
        </>
      )}
      <LevelFilterButton
        level="widget"
        ownerId={w.id}
        align="center"
        trigger={(open, ref) => (
          <Button size="icon" aria-label="Filter this widget" ref={ref} onClick={(e: Event) => { e.stopPropagation(); open(); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18"><path d="M3 6h18M6.5 12h11M10 18h4" /></svg>
          </Button>
        )}
      />
    </div>
  );
}

/** Canvas grid: 1 widget fills; 2+ in a 2-column grid of two rows per view (nexus_ui §4). */
export function Canvas() {
  const api = useNxApi();
  const page = useNx((s) => s.dash.pages.find((p) => p.id === s.activePageId)!);
  const layout = useNx((s) => s.layout);
  const ws = page.widgets;
  const deselect = () => api.getState().selectWidget(null);
  if (ws.length === 1) {
    return (
      <div class={clsx("flex min-h-0 flex-1 px-[21px] pb-4", layout === "before" ? "pt-4" : "pt-0")} data-layer="canvas" onClick={deselect}>
        <div class="flex min-w-0 flex-1">
          <div class="flex min-w-0 flex-1 [&>article]:flex-1"><WidgetCard widget={ws[0]} /></div>
        </div>
      </div>
    );
  }
  return (
    <div class="nx-scroll min-h-0 flex-1 overflow-auto px-[21px] pt-[18px] pb-4 [container-type:size]" data-layer="canvas" onClick={deselect}>
      <div
        class="grid gap-x-4 gap-y-[22px] [grid-template-columns:1fr] @min-[560px]:[grid-template-columns:1fr_1fr]"
        style={{ gridAutoRows: "minmax(240px, max(240px, calc((100cqh - 56px) / 2)))" }}
      >
        {ws.map((w) => <WidgetCard key={w.id} widget={w} />)}
      </div>
    </div>
  );
}
