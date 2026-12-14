// Filters (nexus_ui.md §5): chips, the chip row, level buttons, the filter popover and value lists.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import clsx from "clsx";
import { ChevronDown, X } from "lucide-react";
import { FIELD, FIELDS, valueLabel } from "../data/fields";
import type { Filter, Level } from "../data/model";
import { isActive, valueList } from "../data/query";
import { activeCount, filtersAbove, levelFilters, useNx, useNxApi, type Search } from "../store";
import { Calendar, FilterLines, SearchCircle } from "./icons";
import { Button, Checkbox, Fx, Glyph, Switch } from "./primitives";
import { Popover } from "./popover";

// ---------- Chip ----------
export type ChipMode = "full" | "compact";

function chipValue(f: Filter, mode: ChipMode): string {
  switch (f.kind) {
    case "values":
      if (!f.values.length) return "";
      if (mode === "compact") return `(${f.values.length})`;
      if (f.values.length <= 2) return f.values.map((v) => valueLabel(f.fieldId, v)).join(", ");
      return `${f.values.slice(0, 2).map((v) => valueLabel(f.fieldId, v)).join(", ")} +${f.values.length - 2}`;
    case "range":
      return f.value === null ? "" : `${f.op}${f.value}`;
    case "date":
      return f.from === null && f.to === null ? "" : `${f.from ?? "…"} – ${f.to ?? "…"}`;
    case "expr":
      return "";
  }
}

export function FilterChip(props: {
  filter: Filter;
  level: Level;
  ownerId: string;
  mode?: ChipMode;
  wide?: boolean;
  editable?: boolean;
  /** Measuring copy: no popover, not focusable. */
  ghost?: boolean;
}) {
  const { filter: f, level, ownerId, wide, ghost } = props;
  const editable = props.editable ?? true;
  const mode = props.mode ?? "full";
  const api = useNxApi();
  const field = FIELD[f.fieldId];
  const empty = !isActive(f);
  const ref = useRef<HTMLButtonElement>(null);
  const sceneOpen = useNx((s) => s.scene.chipFilterId === f.id);
  const [open, setOpen] = useState(false);
  const isOpen = (open || sceneOpen) && !ghost;
  const opens = editable && f.kind === "values";
  const value = chipValue(f, mode);
  const showName = !(f.kind === "date" && !empty);

  return (
    <span class={clsx("relative inline-flex shrink-0", wide && "w-full")}>
      <button
        ref={ref}
        type="button"
        tabIndex={ghost ? -1 : undefined}
        data-chip={ghost ? undefined : f.id}
        onClick={(e) => { e.stopPropagation(); if (opens) setOpen((o) => !o); }}
        class={clsx(
          "inline-flex items-center gap-1.5 text-[12px] text-nx-fg whitespace-nowrap",
          wide ? "h-[33px] w-full pl-3.5" : "h-7 max-w-[230px] pl-2.5",
          editable ? (wide ? "pr-9" : "pr-[28px]") : "pr-2.5",
          empty && f.kind !== "date" && f.kind !== "range" ? "border-[1.5px] border-dashed border-nx-line-strong bg-transparent" : clsx("bg-nx-surface-2", editable && "hover:bg-nx-surface-3"),
          !opens && "cursor-default",
        )}
      >
        {f.kind === "date" && <Calendar size={14} />}
        {f.kind === "expr" && <Fx />}
        {showName && <span class={f.kind === "expr" ? "font-normal" : "font-bold"}>{field.name}</span>}
        {value && <span class="min-w-0 truncate">{value}</span>}
        {empty && f.kind === "values" && <ChevronDown size={14} />}
      </button>
      {editable && (
        <button
          type="button"
          tabIndex={ghost ? -1 : undefined}
          aria-label={`Remove ${field.name} filter`}
          onClick={(e) => { e.stopPropagation(); api.getState().removeFilter(level, ownerId, f.id); }}
          class={clsx("absolute top-1/2 flex size-4 -translate-y-1/2 items-center justify-center text-nx-fg-3 hover:text-nx-fg", wide ? "right-3" : "right-1.5")}
        >
          <X size={12} strokeWidth={2.2} />
        </button>
      )}
      {opens && (
        <Popover open={isOpen} anchor={ref} onClose={() => { setOpen(false); if (sceneOpen) api.getState().setScene({ ...api.getState().scene, chipFilterId: null }); }} class="flex w-[280px] flex-col p-0">
          <ChipValueBody filter={f as Extract<Filter, { kind: "values" }>} level={level} ownerId={ownerId} onDone={() => setOpen(false)} />
        </Popover>
      )}
    </span>
  );
}

function ChipValueBody({ filter, level, ownerId, onDone }: { filter: Extract<Filter, { kind: "values" }>; level: Level; ownerId: string; onDone: () => void }) {
  const api = useNxApi();
  const dash = useNx((s) => s.dash);
  const above = useMemo(() => filtersAbove(api.getState(), level, ownerId), [dash, level, ownerId]);
  const [draft, setDraft] = useState<string[]>(filter.values);
  return (
    <>
      <div class="px-3 pt-2.5 pb-1 text-[14px] font-bold">{FIELD[filter.fieldId].name}</div>
      <ValueList fieldId={filter.fieldId} above={above} selected={draft} onChange={setDraft} maxH={232} />
      <div class="flex justify-end gap-2 border-t border-nx-line px-3 py-2.5">
        <Button variant="outline" size="sm" onClick={onDone}>Cancel</Button>
        <Button variant="ink" size="sm" onClick={() => { api.getState().setValues(level, ownerId, filter.fieldId, draft); onDone(); }}>Submit</Button>
      </div>
    </>
  );
}

// ---------- Chip row with fitting ----------
const GAP = 6;
const PLUS_W = 40;

export function ChipRow({ filters, level, ownerId, editable = true, class: c }: { filters: Filter[]; level: Level; ownerId: string; editable?: boolean; class?: string }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const measRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ mode: ChipMode; shown: number }>({ mode: "full", shown: filters.length });
  const key = filters.map((f) => `${f.id}:${chipValue(f, "full")}`).join("|");

  useLayoutEffect(() => {
    const row = rowRef.current, meas = measRef.current;
    if (!row || !meas) return;
    const run = () => {
      const avail = row.offsetWidth;
      const kids = [...meas.children] as HTMLElement[];
      const full = kids.filter((_, i) => i % 2 === 0).map((k) => k.offsetWidth);
      const comp = kids.filter((_, i) => i % 2 === 1).map((k) => k.offsetWidth);
      const total = (ws: number[]) => ws.reduce((a, b) => a + b, 0) + GAP * Math.max(0, ws.length - 1);
      if (total(full) <= avail) return setFit({ mode: "full", shown: full.length });
      if (total(comp) <= avail) return setFit({ mode: "compact", shown: comp.length });
      let used = PLUS_W, n = 0;
      for (const w of comp) {
        if (used + w + GAP > avail) break;
        used += w + GAP;
        n++;
      }
      setFit({ mode: "compact", shown: n });
    };
    run();
    const ro = new ResizeObserver(run);
    ro.observe(row);
    return () => ro.disconnect();
  }, [key]);

  const hidden = filters.slice(fit.shown);
  return (
    <div ref={rowRef} class={clsx("relative flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden", c)}>
      <div ref={measRef} aria-hidden="true" class="pointer-events-none invisible absolute left-0 top-0 flex gap-1.5">
        {filters.flatMap((f) => [
          <FilterChip key={`${f.id}f`} filter={f} level={level} ownerId={ownerId} editable={editable} ghost />,
          <FilterChip key={`${f.id}c`} filter={f} level={level} ownerId={ownerId} editable={editable} ghost mode="compact" />,
        ])}
      </div>
      {filters.slice(0, fit.shown).map((f) => (
        <FilterChip key={f.id} filter={f} level={level} ownerId={ownerId} editable={editable} mode={fit.mode} />
      ))}
      {hidden.length > 0 && <MoreChip filters={hidden} level={level} ownerId={ownerId} editable={editable} />}
    </div>
  );
}

function MoreChip({ filters, level, ownerId, editable }: { filters: Filter[]; level: Level; ownerId: string; editable: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={ref} type="button" onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }} class="h-7 shrink-0 bg-nx-surface-2 px-2.5 text-[13px] font-bold text-nx-fg hover:bg-nx-surface-3">
        +{filters.length}
      </button>
      <Popover open={open} anchor={ref} onClose={() => setOpen(false)} class="flex max-w-[260px] flex-col items-start gap-1.5 p-2">
        {filters.map((f) => <FilterChip key={f.id} filter={f} level={level} ownerId={ownerId} editable={editable} />)}
      </Popover>
    </>
  );
}

// ---------- Level filter button + filter popover ----------
export function LevelFilterButton({ level, ownerId, align = "start", label, trigger }: { level: Level; ownerId: string; align?: "start" | "center" | "end"; label?: string; trigger?: (open: () => void, ref: any) => ComponentChildren }) {
  const api = useNxApi();
  const dash = useNx((s) => s.dash);
  const scene = useNx((s) => s.scene.search);
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const sceneHere = !!scene && scene.level === level && scene.ownerId === ownerId;
  const isOpen = open || sceneHere;
  const count = useMemo(() => activeCount(levelFilters(api.getState(), level, ownerId)), [dash, level, ownerId]);
  const name = label ?? (level === "dashboard" ? "Dashboard filters" : level === "page" ? "Page filters" : "Filter this chart");
  const close = () => { setOpen(false); if (sceneHere) api.getState().setScene({ ...api.getState().scene, search: null }); };
  return (
    <>
      {trigger ? (
        trigger(() => setOpen((o) => !o), ref)
      ) : (
        <button
          ref={ref}
          type="button"
          aria-label={name}
          data-state={isOpen ? "open" : undefined}
          onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
          class={clsx("relative flex size-8 shrink-0 items-center justify-center text-nx-fg transition-colors hover:bg-nx-surface-2", isOpen && "bg-nx-surface-2")}
          data-level-button={level}
        >
          <FilterLines size={18} />
          {count > 0 && (
            <span class="nx-num absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center bg-nx-ink px-0.5 text-[10px] font-bold leading-none text-nx-ink-fg">{count}</span>
          )}
        </button>
      )}
      <Popover open={isOpen} anchor={ref} onClose={close} align={align} class="w-[560px] p-0" autoFocus>
        <FilterPopoverBody level={level} ownerId={ownerId} scene={sceneHere ? scene : null} onDone={close} />
      </Popover>
    </>
  );
}

function highlight(name: string, q: string) {
  const i = q ? name.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return name;
  return (
    <>
      {name.slice(0, i)}
      <b class="font-bold">{name.slice(i, i + q.length)}</b>
      {name.slice(i + q.length)}
    </>
  );
}

function FilterPopoverBody({ level, ownerId, scene, onDone }: { level: Level; ownerId: string; scene: Search | null; onDone: () => void }) {
  const api = useNxApi();
  const s = api.getState();
  const own = levelFilters(s, level, ownerId);
  const above = useMemo(() => filtersAbove(s, level, ownerId), [level, ownerId]);
  const filterable = FIELDS.filter((f) => f.filter);
  const [query, setQuery] = useState(scene?.query ?? "");
  const [withValues, setWithValues] = useState(true);
  const firstOwn = own[0]?.fieldId;
  const [sel, setSel] = useState<string>(scene?.pickFieldId ?? firstOwn ?? filterable.find((f) => f.kind === "text")!.id);
  const [drafts, setDrafts] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(own.filter((f) => f.kind === "values").map((f) => [f.fieldId, (f as any).values as string[]])),
  );
  // Scripted typing (10a) drives the query and the picked field.
  useEffect(() => { if (scene) { setQuery(scene.query); if (scene.pickFieldId) setSel(scene.pickFieldId); } }, [scene?.query, scene?.pickFieldId]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterable
      .map((f) => {
        if (!q) return { f, byValue: false };
        if (f.name.toLowerCase().includes(q)) return { f, byValue: false };
        if (withValues && f.kind === "text" && valueList(f.id, []).some((v) => v.label.toLowerCase().includes(q))) return { f, byValue: true };
        return null;
      })
      .filter(Boolean) as { f: (typeof filterable)[number]; byValue: boolean }[];
  }, [query, withValues]);

  const selField = FIELD[sel];
  const count = activeCount(own);
  const pending = (id: string) => (drafts[id] ?? []).length;

  return (
    <div class="flex flex-col">
      <div class="flex items-baseline gap-2 px-3 pt-2.5 pb-1">
        <span class="text-[14px] font-bold">Filter</span>
        {count > 0 && <span class="nx-num text-[12px]">({count})</span>}
      </div>
      <div class="flex h-[312px]">
        <div class="flex w-[220px] shrink-0 flex-col border-r border-nx-line">
          <div class="px-3 pt-1">
            <SearchLine value={query} onInput={setQuery} placeholder="Search fields..." />
          </div>
          <div class="nx-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto py-1">
            {matches.length === 0 && <div class="p-3 text-[12px] text-nx-fg-3">Nothing matches "{query}".</div>}
            {matches.map(({ f, byValue }) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSel(f.id)}
                class={clsx("flex h-7 w-full items-center gap-2 border-l-[3px] pl-2.5 pr-3 text-[13px] transition-colors hover:bg-nx-surface-2", sel === f.id ? "border-nx-ink bg-nx-surface-2" : "border-transparent")}
              >
                <Glyph field={f} />
                <span class="min-w-0 truncate">
                  {highlight(f.name, byValue ? "" : query.trim())}
                  {byValue && <b class="font-bold">*</b>}
                </span>
                {pending(f.id) > 0 && (
                  <span class="nx-num ml-auto flex h-4 min-w-4 items-center justify-center bg-nx-ink px-1 text-[10px] font-bold text-nx-ink-fg">{pending(f.id)}</span>
                )}
              </button>
            ))}
          </div>
          <div class="flex h-9 shrink-0 items-center gap-2 border-t border-nx-line px-3 text-[11px]">
            <span>Include field values</span>
            <span class="ml-auto"><Switch on={withValues} onToggle={() => setWithValues((v) => !v)} label="Include field values" /></span>
          </div>
        </div>
        <div class="flex min-w-0 flex-1 flex-col">
          {selField?.kind === "text" && (
            <ValueList key={sel} fieldId={sel} above={above} selected={drafts[sel] ?? []} onChange={(v) => setDrafts((d) => ({ ...d, [sel]: v }))} maxH={236} />
          )}
        </div>
      </div>
      <div class="flex items-center gap-2 border-t border-nx-line px-3 py-2.5">
        <Button variant="link" size="sm-flush" onClick={() => setDrafts((d) => Object.fromEntries(Object.keys(d).map((k) => [k, []])))}>Clear</Button>
        <Button variant="outline" size="sm" class="ml-auto" onClick={onDone}>Cancel</Button>
        <Button variant="ink" size="sm" onClick={() => { api.getState().saveDrafts(level, ownerId, drafts); onDone(); }}>Submit</Button>
      </div>
    </div>
  );
}

// ---------- Search line + value list ----------
export function SearchLine({ value, onInput, placeholder }: { value: string; onInput: (v: string) => void; placeholder: string }) {
  return (
    <label class="flex h-8 items-center gap-2 border-b border-nx-line px-0.5 focus-within:border-nx-line-strong">
      <SearchCircle class="shrink-0 text-nx-fg-3" />
      <input class="min-w-0 flex-1 bg-transparent text-[13px] text-nx-fg" value={value} placeholder={placeholder} onInput={(e) => onInput((e.target as HTMLInputElement).value)} />
    </label>
  );
}

export function ValueList({ fieldId, above, selected, onChange, maxH }: { fieldId: string; above: Filter[]; selected: string[]; onChange: (v: string[]) => void; maxH: number }) {
  const [q, setQ] = useState("");
  const all = useMemo(() => valueList(fieldId, above), [fieldId, above]);
  const shown = all.filter((v) => v.label.toLowerCase().includes(q.trim().toLowerCase()));
  const firstZero = shown.findIndex((v) => v.count === 0);
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="px-3 pt-1">
        <SearchLine value={q} onInput={setQ} placeholder="Search values..." />
      </div>
      <div class="nx-scroll overflow-y-auto py-1" style={{ maxHeight: maxH }}>
        {shown.length === 0 && <div class="p-3 text-[12px] text-nx-fg-3">No values match "{q}".</div>}
        {shown.map((v, i) => (
          <div key={v.value}>
            {i === firstZero && i > 0 && <div class="mx-3 my-1 h-px bg-nx-line" />}
            <div
              role="option"
              aria-selected={selected.includes(v.value)}
              title={v.count === 0 ? "Filtered out by a filter above. You can still select it." : undefined}
              onClick={() => toggle(v.value)}
              class={clsx("flex h-7 cursor-pointer items-center gap-2.5 px-3 text-[13px] transition-colors hover:bg-nx-surface-2", v.count === 0 && "opacity-55")}
            >
              <Checkbox checked={selected.includes(v.value)} onToggle={() => toggle(v.value)} label={v.label} />
              <span class="min-w-0 truncate">{v.label}</span>
              <span class="nx-num ml-auto pl-2 text-[11px]">({v.count})</span>
            </div>
          </div>
        ))}
      </div>
      <div class="mt-auto flex h-8 shrink-0 items-center gap-1 border-t border-nx-line px-3 text-[11px]">
        <span>Select:</span>
        <button type="button" class="font-bold hover:underline" onClick={() => onChange([...new Set([...selected, ...shown.map((v) => v.value)])])}>All</button>
        <span>-</span>
        <button type="button" class="font-bold hover:underline" onClick={() => onChange(selected.filter((v) => !shown.some((s) => s.value === v)))}>None</button>
        <span class="nx-num ml-auto">{selected.length}/{all.length} selected</span>
      </div>
    </div>
  );
}
