// Other views (nexus_ui.md §8): ChatHub, the shortcuts dialog and the chip spec.
import type { ComponentChildren } from "preact";
import { ArrowUp, ArrowUpRight, MessageSquare, Plus, Search, SquareFunction, X } from "lucide-react";
import { useNx } from "../store";
import { ChipRow } from "./filters";
import { Diamond, Sparkle } from "./icons";
import { Kbd, SectionLabel } from "./primitives";
import { WidgetCard } from "./widget";

export function ChatHub() {
  const widget = useNx((s) => s.dash.pages[0].widgets[0]);
  return (
    <div class="flex h-full flex-col">
      <div class="flex h-[54px] shrink-0 items-center bg-nx-host px-[18px] text-nx-ink-fg">
        <Diamond size={26} />
        <span class="ml-3 text-[17px] font-bold tracking-[-0.01em]">ChatHub</span>
        <span class="ml-3 text-[12px] opacity-80">The firm's AI chatbot</span>
        <div class="ml-auto flex gap-3">
          <span class="size-[25px] rounded-full border-2 border-nx-ink-fg" />
          <span class="size-[25px] rounded-full bg-nx-ink-fg" />
        </div>
      </div>
      <div class="flex min-h-0 flex-1">
        <aside class="flex w-[212px] shrink-0 flex-col gap-5 border-r border-nx-line bg-nx-surface px-3 pt-4">
          <div class="flex h-9 items-center gap-2 border-[1.5px] border-nx-line-strong px-3 text-[13px] font-bold"><Plus size={14} strokeWidth={2.4} />New chat</div>
          <div class="flex flex-col gap-1">
            <div class="px-1 pb-2 text-[10px] font-bold uppercase tracking-[0.1em]">Today</div>
            {["Profits by year, Fund Alpha", "Revenue by country", "Summary of Page 1"].map((t, i) => (
              <div key={t} class={`flex h-8 items-center gap-2 px-2 text-[12px] ${i === 0 ? "bg-nx-surface-2 font-semibold" : ""}`}>
                <MessageSquare size={14} class="shrink-0" />
                <span class="truncate">{t}</span>
              </div>
            ))}
          </div>
        </aside>
        <main class="flex min-w-0 flex-1 flex-col">
          <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-10 pt-6">
            <div class="max-w-[420px] self-end bg-nx-surface-2 px-3.5 py-2.5 text-[14px]">Show me profits and sales by year for Fund Alpha</div>
            <div class="flex min-h-0 flex-1 gap-3">
              <span class="flex size-7 shrink-0 items-center justify-center bg-nx-ink text-nx-ink-fg"><Sparkle size={16} /></span>
              <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
                <p class="text-[14px] leading-snug">
                  Here are profits and sales by year for Fund Alpha, from the <b class="font-bold">Sales dashboard</b> in Nexus. Change the filters right here.
                </p>
                <div class="flex min-h-0 flex-1 [&>article]:flex-1"><WidgetCard widget={widget} embedded /></div>
                <div class="flex gap-2 pb-1">
                  <span class="flex h-8 items-center gap-1.5 border-[1.5px] border-nx-line-strong px-2.5 text-[12px] font-semibold"><SquareFunction size={16} />How it's calculated</span>
                  <span class="flex h-8 items-center gap-1.5 bg-nx-ink px-2.5 text-[12px] font-bold text-nx-ink-fg">Open in Nexus<ArrowUpRight size={14} strokeWidth={2.4} /></span>
                </div>
              </div>
            </div>
          </div>
          <div class="px-10 pt-3 pb-5">
            <div class="flex items-center gap-2 border-[1.5px] border-nx-line-strong bg-nx-surface px-3 py-2.5">
              <span class="flex-1 text-[13px] text-nx-fg-3">Ask ChatHub anything</span>
              <span class="flex size-7 items-center justify-center bg-nx-ink text-nx-ink-fg"><ArrowUp size={16} /></span>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

const keys = (...combos: string[][]) => combos;
const GROUPS: [string, [string, string[][]][]][] = [
  ["Panels", [["Show or hide all panels", keys(["Ctrl", "Alt", "\\"])], ["Widget settings", keys(["Ctrl", "Alt", "S"])], ["Data", keys(["Ctrl", "Alt", "D"])], ["Ask AI", keys(["Ctrl", "Alt", "A"])]]],
  ["Editing", [["Undo", keys(["Ctrl", "Z"])], ["Redo", keys(["Ctrl", "Y"], ["Ctrl", "Shift", "Z"])], ["New chart", keys(["Alt", "N"])], ["Delete the selected widget", keys(["Del"])]]],
  ["Moving around", [["Next widget", keys(["Alt", "→"])], ["Previous widget", keys(["Alt", "←"])], ["Filter the selected widget", keys(["F"])], ["Back from a maximized widget", keys(["Esc"])]]],
  ["Presenting", [["Present, filters read-only", keys(["Ctrl", "Alt", "P"])], ["Stop presenting", keys(["Esc"])], ["This list", keys(["?"])]]],
];

export function Shortcuts() {
  return (
    <div class="flex h-full items-center justify-center">
      <div class="relative w-[680px] border-[1.5px] border-nx-line-strong bg-nx-surface p-5 shadow-nx-pop">
        <div class="text-[16px] font-bold">Keyboard shortcuts</div>
        <div class="mt-0.5 text-[12px]">Everything you can do with the mouse, you can do from the keyboard.</div>
        <span class="absolute top-3 right-3 flex size-7 items-center justify-center"><X size={16} /></span>
        <div class="mt-4 flex h-8 items-center gap-2 border-[1.5px] border-nx-line-strong px-2.5">
          <Search size={14} />
          <input readOnly class="flex-1 text-[13px]" placeholder="Search shortcuts" />
        </div>
        <div class="mt-4 grid grid-cols-2 gap-x-8 gap-y-5">
          {GROUPS.map(([g, rows]) => (
            <div key={g}>
              <div class="mb-1.5"><SectionLabel>{g}</SectionLabel></div>
              {rows.map(([label, combos], i) => (
                <div key={label} class={`flex min-h-8 items-center gap-3 text-[12px] ${i < rows.length - 1 ? "border-b border-nx-grid" : ""}`}>
                  <span class="flex-1">{label}</span>
                  <span class="flex items-center gap-1">
                    {combos.map((c, j) => (
                      <span key={j} class="flex items-center gap-1">
                        {j > 0 && <span class="px-1 text-nx-fg-3">/</span>}
                        <span class="flex gap-0.5">{c.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
                      </span>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Example({ caption, width, children }: { caption: string; width: number; children: ComponentChildren }) {
  return (
    <div class="flex flex-col gap-2">
      <div class="text-[13px] text-nx-fg">{caption}</div>
      <div class="flex h-11 items-center border-[1.5px] border-dashed border-nx-line px-2" style={{ width }}>{children}</div>
    </div>
  );
}

export function ChipSpec() {
  const filters = useNx((s) => s.dash.pages[0].widgets[0].filters);
  return (
    <div class="flex h-full flex-col justify-center gap-6 px-9">
      <SectionLabel>Filter chips · responsive behavior</SectionLabel>
      <Example caption="When space is available, up to 2 values show" width={540}><ChipRow filters={filters} level="widget" ownerId="spec" /></Example>
      <Example caption="When space is less, values show as (n)" width={400}><ChipRow filters={filters} level="widget" ownerId="spec" /></Example>
      <Example caption="Chips that still don't fit fold into +n" width={240}><ChipRow filters={filters} level="widget" ownerId="spec" /></Example>
    </div>
  );
}
