// Panels (nexus_ui.md §6): Data, field card, Chart settings, Ask AI, rail.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import clsx from "clsx";
import { ArrowUp, ChartColumnBig, ChevronLeft, Paintbrush, Plus, X } from "lucide-react";
import { DOMAIN, FIELD, FIELDS, numberRange, type Field } from "../data/fields";
import type { Widget } from "../data/model";
import { formatValue } from "../data/format";
import { valueLabelOf } from "../data/query";
import { findWidget, useNx, useNxApi } from "../store";
import { ChipRow, FilterChip, LevelFilterButton, SearchLine } from "./filters";
import { Caret, CHART_LABEL, CHART_ORDER, ChartIcon, DataIcon, Folder, Grip, Sparkle } from "./icons";
import { Button, Checkbox, SectionLabel, Switch, Tab } from "./primitives";
import { Popover } from "./popover";

export function PanelFrame({ title, actions, onClose, width = 240, old, children }: { title: string; actions?: ComponentChildren; onClose?: () => void; width?: number; old?: boolean; children: ComponentChildren }) {
  return (
    <section class={clsx("flex h-full shrink-0 flex-col bg-nx-surface", old ? "border-r border-nx-line" : "border-l border-nx-line")} style={{ width }}>
      <header class={clsx("flex shrink-0 items-center gap-0.5 pr-2 pl-4", old ? "h-11" : "h-12")}>
        <h3 class={clsx("min-w-0 flex-1 truncate font-bold", old ? "text-[14px]" : "text-[16px]")}>{title}</h3>
        {actions}
        {old ? (
          <ChevronLeft size={16} class="text-nx-fg" />
        ) : (
          <Button size="icon" aria-label="Close panel" onClick={onClose}><X size={16} strokeWidth={2.2} /></Button>
        )}
      </header>
      {children}
    </section>
  );
}

// ---------- Data panel ----------
const usesField = (w: Widget | null, id: string) =>
  !!w && (w.rows.includes(id) || w.split === id || w.values.some((v) => v.fieldId === id) || (FIELD[id].expr === "filter" && w.filters.some((f) => f.fieldId === id)));

export function DataPanel({ old }: { old?: boolean }) {
  const api = useNxApi();
  const sel = useNx((s) => s.selectedWidgetId);
  const dash = useNx((s) => s.dash);
  const openFolders = useNx((s) => s.openFolders);
  const tip = useNx((s) => s.scene.fieldTipId);
  const w = useMemo(() => findWidget(api.getState(), sel), [dash, sel]);
  const [q, setQ] = useState("");
  const match = (f: Field) => !q || f.name.toLowerCase().includes(q.trim().toLowerCase());
  const top = FIELDS.filter((f) => !f.folder && match(f));
  const org = FIELDS.filter((f) => f.folder === "org" && match(f));
  const orgOpen = !!q || openFolders.includes("Organization");
  const allOrg = FIELDS.filter((f) => f.folder === "org").every((f) => usesField(w, f.id));
  const toggle = (id: string) => api.getState().toggleField(id);

  return (
    <PanelFrame title="Data" width={old ? 205 : 240} old={old} onClose={() => api.getState().closeRail()}
      actions={!old && <Button size="icon" aria-label="New expression"><Plus size={16} strokeWidth={2.2} /></Button>}>
      <div class="px-4 pb-2"><SearchLine value={q} onInput={setQ} placeholder="Search fields..." /></div>
      <div class="nx-scroll min-h-0 flex-1 overflow-y-auto pr-1 pb-3" data-layer="data-panel">
        {top.map((f) => <FieldRow key={f.id} field={f} checked={usesField(w, f.id)} disabled={!w} onToggle={() => toggle(f.id)} tip={tip === f.id} old={old} />)}
        {(org.length > 0 || !q) && (
          <div class="flex h-[25px] items-center gap-1.5 pr-2 transition-colors hover:bg-nx-surface-2">
            <button type="button" class="flex h-full w-[15px] items-center justify-end" aria-label="Organization" onClick={() => api.getState().toggleFolder("Organization")}>
              <Caret open={orgOpen} />
            </button>
            <Checkbox checked={!!w && allOrg} disabled={!w} label="Organization" onToggle={() => org.forEach((f) => (allOrg || !usesField(w, f.id)) && toggle(f.id))} />
            <span class="ml-1 flex w-6 justify-center"><Folder /></span>
            <button type="button" class="pl-1 text-[13px]" onClick={() => api.getState().toggleFolder("Organization")}>Organization</button>
          </div>
        )}
        {orgOpen && org.map((f) => <FieldRow key={f.id} field={f} indent checked={usesField(w, f.id)} disabled={!w} onToggle={() => toggle(f.id)} tip={tip === f.id} old={old} />)}
      </div>
      {!w && <div class="border-t border-nx-line px-4 py-2 text-[11px] text-nx-fg-3">Select a chart to add fields to it.</div>}
    </PanelFrame>
  );
}

function FieldRow({ field, checked, disabled, onToggle, indent, tip, old }: { field: Field; checked: boolean; disabled: boolean; onToggle: () => void; indent?: boolean; tip: boolean; old?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} class="flex h-[25px] cursor-pointer items-center gap-1.5 pr-2 text-[13px] transition-colors hover:bg-nx-surface-2" style={{ paddingLeft: indent ? 54 : 21 }} onClick={() => !disabled && onToggle()} data-field={field.id}>
      <Checkbox checked={checked} disabled={disabled} onToggle={onToggle} label={field.name} />
      <span class="ml-1 flex w-6 justify-center">
        <GlyphOnly field={field} />
      </span>
      <span class="min-w-0 truncate pl-1">{field.name}</span>
      <Popover open={tip} anchor={ref as any} onClose={() => {}} side={old ? "right" : "left"} gap={10} z={60} autoFocus={false} class="pointer-events-none flex max-w-[300px] flex-col gap-1.5 p-3 text-[12px]">
        <FieldCard field={field} />
      </Popover>
    </div>
  );
}

import { Glyph } from "./primitives";
const GlyphOnly = ({ field }: { field: Field }) => <Glyph field={field} />;

function FieldCard({ field: f }: { field: Field }) {
  const tags = [f.group && "Group by", f.measure && "Measure", f.filter && "Filter"].filter(Boolean) as string[];
  let sample: ComponentChildren = null;
  if (f.kind === "text") {
    const vals = DOMAIN[f.id] ? [...DOMAIN[f.id]].sort((a, b) => a.localeCompare(b)) : [];
    const first = vals.slice(0, 6).join(", ");
    sample = (
      <div class="bg-nx-surface-2 px-2 py-1.5 text-[11px]">
        <b class="font-bold">Contains </b>
        {first}
        {vals.length > 6 && <span class="opacity-70"> and {vals.length - 6} more</span>}
      </div>
    );
  } else if (f.kind === "number") {
    const [lo, hi] = numberRange(f.id);
    sample = (
      <div class="flex gap-3 bg-nx-surface-2 px-2 py-1.5 text-[11px]">
        <span><b class="font-bold">Min </b>{formatValue(lo, f.unit)}</span>
        <span><b class="font-bold">Max </b>{formatValue(hi, f.unit)}</span>
      </div>
    );
  }
  return (
    <>
      <div class="text-[14px] font-bold">{f.name}</div>
      <div class="flex flex-wrap gap-1">
        {tags.map((t) => <span key={t} class="border-[1.5px] border-nx-line-strong px-1.5 py-px text-[10px] font-bold uppercase tracking-[0.08em]">{t}</span>)}
      </div>
      {!f.filter && <div class="text-[11px] italic text-nx-fg-3">This field can't be used as a filter.</div>}
      <div class="text-[12px] leading-snug">{f.description}</div>
      {sample}
    </>
  );
}

// ---------- Chart settings ----------
export function ChartStrip({ widget }: { widget: Widget }) {
  const api = useNxApi();
  return (
    <div class="px-4 pb-3">
      <div class="flex h-[35px] border-[1.5px] border-nx-line-strong">
        {CHART_ORDER.map((t, i) => (
          <button
            key={t}
            type="button"
            aria-label={CHART_LABEL[t]}
            aria-pressed={widget.chart === t}
            onClick={() => t !== "donut" && api.getState().setChart(widget.id, t)}
            class={clsx(
              "flex flex-1 items-center justify-center",
              i < 5 && "border-r-[1.5px] border-nx-line-strong",
              widget.chart === t ? "bg-nx-ink text-nx-ink-fg" : "text-nx-fg transition-colors hover:bg-nx-surface-2",
              t === "donut" && "cursor-default",
            )}
          >
            <ChartIcon type={t} size={20} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Section({ label, count, action, children }: { label: string; count?: number; action?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="px-4">
      <div class="sticky top-0 z-[1] flex h-6 items-center bg-nx-surface">
        <SectionLabel>{label}</SectionLabel>
        {!!count && <span class="ml-1 text-[11px] font-bold tracking-[0.1em]">({count})</span>}
        <span class="ml-auto">{action}</span>
      </div>
      {children && <div class="flex flex-col gap-2 pt-1 pb-2.5">{children}</div>}
    </div>
  );
}

const AddBtn = ({ label, onClick }: { label: string; onClick?: (e: Event) => void }) => (
  <Button size="icon-sm" aria-label={label} onClick={onClick}><Plus size={14} strokeWidth={2.2} /></Button>
);

function Pill({ children, onRemove }: { children: ComponentChildren; onRemove: () => void }) {
  return (
    <div class="nx-pill flex h-[29px] items-center gap-2 border-l-[3px] border-nx-ink bg-nx-surface-2 pr-1 pl-2 text-[13px] transition-colors hover:bg-nx-surface-3">
      <Grip w={8} h={12} class="shrink-0 text-nx-line" />
      <span class="min-w-0 truncate">{children}</span>
      <button type="button" aria-label="Remove" onClick={onRemove} class="nx-pill-x ml-auto flex size-5 shrink-0 items-center justify-center text-nx-fg-3 hover:text-nx-fg">
        <X size={12} strokeWidth={2.2} />
      </button>
    </div>
  );
}

const AGG_SHORT: Record<string, string> = { sum: "Sum", avg: "Avg", min: "Min", max: "Max", count: "Count" };

export function SettingsPanel() {
  const api = useNxApi();
  const sel = useNx((s) => s.selectedWidgetId);
  const dash = useNx((s) => s.dash);
  const variant = useNx((s) => s.settingsVariant);
  const w = useMemo(() => findWidget(api.getState(), sel), [dash, sel]);
  if (!w) return null;
  const final = variant === "final";
  const st = api.getState();
  return (
    <div class="flex h-full w-[292px] shrink-0 flex-col pt-[18px] pr-[19px] pb-4 pl-1" data-layer="settings-panel">
      <div class="flex min-h-0 flex-1 flex-col border-[1.5px] border-nx-line-strong bg-nx-surface" style={{ boxShadow: "8px 8px 0 0 #e7b7b4" }}>
        <header class="flex h-12 shrink-0 items-center pr-2 pl-4">
          <h3 class="flex-1 text-[16px] font-bold">{final ? "Chart settings" : "Configure"}</h3>
          <Button size="icon" aria-label="Close panel" onClick={() => st.closeSettings()}><X size={16} strokeWidth={2.2} /></Button>
        </header>
        <ChartStrip widget={w} />
        <div class="mx-4 grid grid-cols-2 border-b border-nx-line" role="tablist">
          <Tab stacked active><ChartColumnBig size={18} strokeWidth={1.8} />Build</Tab>
          <Tab stacked><Paintbrush size={18} strokeWidth={1.8} />Format</Tab>
        </div>
        <div class="nx-scroll min-h-0 flex-1 overflow-y-auto pt-3 pb-4">
          <Section label="Rows" count={w.rows.length} action={<AddBtn label="Add a row" />}>
            {w.rows.length > 0 && w.rows.map((r, i) => <Pill key={r} onRemove={() => st.removeDim(w.id, "row", i)}>{FIELD[r].name}</Pill>)}
          </Section>
          <Section label="Columns" count={w.split ? 1 : 0} action={!w.split && <AddBtn label="Add a column" />}>
            {w.split && <Pill onRemove={() => st.removeDim(w.id, "split", 0)}>{FIELD[w.split].name}</Pill>}
          </Section>
          <Section label="Values" count={w.values.length} action={<AddBtn label="Add a value" />}>
            {w.values.length > 0 && w.values.map((v, i) => (
              <Pill key={`${v.fieldId}${i}`} onRemove={() => st.removeDim(w.id, "value", i)}>
                <b class="font-bold">{FIELD[v.fieldId].name}</b>
                <span class="px-0.5 hover:underline">· {FIELD[v.fieldId].kind === "expr" ? "Expression" : AGG_SHORT[v.agg]}</span>
              </Pill>
            ))}
          </Section>
          {final && (
            <Section
              label="Filters"
              count={w.filters.length}
              action={<LevelFilterButton level="widget" ownerId={w.id} align="end" trigger={(open, ref) => <Button size="icon-sm" ref={ref} aria-label="Add a chart filter" onClick={(e: Event) => { e.stopPropagation(); open(); }}><Plus size={14} strokeWidth={2.2} /></Button>} />}
            >
              {w.filters.length > 0 && w.filters.map((f) => <FilterChip key={f.id} filter={f} level="widget" ownerId={w.id} wide />)}
            </Section>
          )}
          <div class="flex flex-col px-4 pt-1">
            <div class="flex h-6 items-center"><SectionLabel>Analyze</SectionLabel></div>
            <div class="flex min-h-9 items-center gap-3 text-[13px]">
              <span class="flex-1">Average line</span>
              <Switch on={w.avgLine} disabled={w.chart === "table"} label="Average line" onToggle={() => st.setAnalyze(w.id, "avgLine", !w.avgLine)} />
            </div>
            <div class="flex min-h-9 items-center gap-3 text-[13px]">
              <span class="flex-1">Total row</span>
              <Switch on={w.totalRow} disabled={w.chart !== "table"} label="Total row" onToggle={() => st.setAnalyze(w.id, "totalRow", !w.totalRow)} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Ask AI ----------
const BUILD = ["Revenue by country as a bar chart", "A dashboard of profits in Asia", "Sales by year and continent"];
const UNDERSTAND = ["Which group has the highest profits?", "Are there unusual quarters in profits?", "Summarize this chart"];

export function AskAIPanel() {
  const api = useNxApi();
  const chat = useNx((s) => s.chat);
  const thinking = useNx((s) => s.thinking);
  const sel = useNx((s) => s.selectedWidgetId);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { if (body.current) body.current.scrollTop = body.current.scrollHeight; }, [chat.length, thinking]);
  const hasMsgs = chat.length > 0 || thinking;
  return (
    <PanelFrame title="Ask AI" onClose={() => api.getState().closeRail()}
      actions={hasMsgs && <Button size="icon" aria-label="New chat" onClick={() => api.getState().clearChat()}><Plus size={16} strokeWidth={2.2} /></Button>}>
      <div ref={body} class={clsx("nx-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4", hasMsgs ? "pt-1 pb-4" : "py-4")} data-layer="ai-panel">
        {!hasMsgs ? (
          <div class="my-auto flex flex-col gap-4">
            <p class="text-[12px]">Ask for a chart, a whole dashboard, or an answer about the data.</p>
            {[["Build", BUILD], ["Understand", UNDERSTAND]].map(([label, items]) => (
              <div key={label as string} class="flex flex-col gap-1.5">
                <SectionLabel>{label}</SectionLabel>
                {(items as string[]).map((t) => (
                  <button key={t} type="button" class="border-[1.5px] border-nx-line-strong px-2.5 py-1.5 text-left text-[12px] text-nx-fg transition-colors hover:bg-nx-surface-2">{t}</button>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <>
            {chat.map((m, i) =>
              m.role === "user" ? (
                <div key={i} class="ml-8 self-end bg-nx-surface-2 px-3 py-2 text-[13px] text-nx-fg">{m.text}</div>
              ) : (
                <div key={i} class="flex gap-2">
                  <Sparkle size={16} class="mt-0.5 shrink-0 text-nx-ink" />
                  <p class="text-[13px] leading-snug text-nx-fg">{m.text}</p>
                </div>
              ),
            )}
            {thinking && (
              <div class="flex gap-2" aria-label="Thinking">
                <Sparkle size={16} class="mt-0.5 shrink-0 text-nx-ink" />
                <div class="flex gap-1 py-1.5">
                  {[0, 160, 320].map((d) => <span key={d} class="nx-pulse size-1.5 bg-nx-ink" style={{ animationDelay: `${d}ms` }} />)}
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <div class="p-4">
        <div class="flex items-end gap-2 border-[1.5px] border-nx-line-strong bg-nx-surface px-2.5 py-2 focus-within:bg-nx-surface-2">
          <textarea rows={2} readOnly class="max-h-28 min-h-9 flex-1 resize-none bg-transparent text-[13px] leading-snug" placeholder={sel ? "Ask about this chart, or build anything" : "Ask or build anything"} />
          <Button variant="ink" size="icon-sm" aria-label="Send" disabled><ArrowUp size={14} /></Button>
        </div>
        <p class="mt-2 text-center text-[10px] text-nx-fg-3">AI can make mistakes. Check important numbers.</p>
      </div>
    </PanelFrame>
  );
}

// ---------- Rail ----------
export function Rail() {
  const api = useNxApi();
  const rail = useNx((s) => s.rail);
  const item = (key: "data" | "ai", label: string, icon: ComponentChildren) => (
    <button type="button" onClick={() => api.getState().setRailTab(key)} class="group flex w-full flex-col items-center gap-1.5 py-1">
      <span class={clsx("flex h-[37px] w-[38px] items-center justify-center text-nx-ink", rail === key ? "bg-nx-surface-2" : "group-hover:bg-nx-surface-2")}>{icon}</span>
      <span class="text-[11px] font-bold">{label}</span>
    </button>
  );
  return (
    <nav class="flex h-full w-[61px] shrink-0 flex-col items-center gap-3 border-l border-nx-line bg-nx-surface pt-3" data-layer="rail">
      {item("data", "Data", <DataIcon size={24} />)}
      {item("ai", "Ask AI", <Sparkle size={24} />)}
    </nav>
  );
}

export { ChipRow, valueLabelOf };
